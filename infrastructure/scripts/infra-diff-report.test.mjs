// Run with: node --test scripts/infra-diff-report.test.mjs   (wired into the CDK assertion tests job)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeDiff,
  buildSummary,
  diffHasChanges,
  isReleasingTitle,
  extractDiff,
  findLeaks,
  hasOnlyIgnoredChanges,
  isOtherPartitionMappingChange,
  maskValues,
  redactTemplate,
  residualAddresses,
  restoreTemplate,
  validateConfig,
  verdict,
} from './infra-diff-report.mjs';

const RAW = '203.0.113.7, 198.51.100.0/24';

const NOISE = [
  'Bundling asset X/Code/Stage...',
  '  ...building/index.js  2.5kb',
  '',
  'Stack RaePortfolioDev',
].join('\n');

const NO_DIFF = `${NOISE}\nThere were no differences\n\n\n✨  Number of stacks with differences: 0\n`;

const WITH_DIFF = `${NOISE}
Resources
[-] AWS::SNS::Topic OldTopicA1B2C3 destroy
[~] AWS::Lambda::Function Fn FnABC
 └─ [~] Timeout
     ├─ [-] 905
     └─ [+] 900
[~] AWS::Lightsail::Instance WordPressInstance WordPressInstance replace
 └─ [~] InstanceName (requires replacement)
     ├─ [-] old
     └─ [+] new
[+] AWS::IAM::Role Added Added123


✨  Number of stacks with differences: 1
`;

test('extractDiff keeps only the diff', () => {
  const diff = extractDiff(WITH_DIFF);
  assert.ok(diff.startsWith('Stack RaePortfolioDev'));
  assert.ok(!diff.includes('Bundling'));
  assert.ok(!diff.includes('Number of stacks'));
});

test('extractDiff fails when there is no diff output', () => {
  assert.throws(() => extractDiff('Error: synth failed\n'), /no "Stack/);
});

test('no differences', () => {
  const result = analyzeDiff(extractDiff(NO_DIFF));
  assert.equal(result.noDifferences, true);
  assert.equal(result.destructive.length, 0);
  assert.equal(verdict(result), 'no differences');
});

test('counts resource changes and flags removals and replacements', () => {
  const result = analyzeDiff(extractDiff(WITH_DIFF));
  assert.equal(result.resourceChanges, 4);
  assert.equal(verdict(result), '4 resources change');
  assert.deepEqual(result.destructive.map(line => line.trim()), [
    '[-] AWS::SNS::Topic OldTopicA1B2C3 destroy',
    '[~] AWS::Lightsail::Instance WordPressInstance WordPressInstance replace',
    '└─ [~] InstanceName (requires replacement)',
  ]);
});

test('a property removal or an addition is not destructive', () => {
  const diff = [
    'Stack S',
    'Resources',
    '[~] AWS::Lambda::Function Fn FnABC',
    ' └─ [~] Timeout',
    '     ├─ [-] 905',
    '     └─ [+] 900',
    '[+] AWS::IAM::Role New New1',
  ].join('\n');
  assert.equal(analyzeDiff(diff).destructive.length, 0);
});

test('may be replaced is flagged', () => {
  assert.equal(analyzeDiff('Stack S\n └─ [~] Name (may be replaced)').destructive.length, 1);
});

test('summary warns about destructive changes and collapses the diff', () => {
  const md = buildSummary([
    { label: 'RaePortfolioDev', diff: extractDiff(WITH_DIFF) },
    { label: 'RaePortfolioProd', diff: extractDiff(NO_DIFF) },
  ]);
  assert.match(md, /This change deletes or replaces resources\. CI will refuse to deploy it; it must be reviewed and run by hand\./);
  assert.match(md, /### RaePortfolioDev: 4 resources change/);
  assert.match(md, /### RaePortfolioProd: no differences/);
  assert.match(md, /<details><summary>Show the diff<\/summary>/);
});

test('summary has no warning when nothing is destructive', () => {
  const md = buildSummary([{ label: 'RaePortfolioDev', diff: extractDiff(NO_DIFF) }]);
  assert.ok(!md.includes('deletes or replaces'));
});

test('masks cover the entries, the /32 forms and the addresses', () => {
  assert.deepEqual(maskValues(RAW).sort(), ['198.51.100.0', '198.51.100.0/24', '203.0.113.7', '203.0.113.7/32'].sort());
  assert.deepEqual(maskValues(' , '), []);
});

test('masks include an entry that does not parse', () => {
  assert.ok(maskValues('not-an-ip').includes('not-an-ip'));
});

test('findLeaks reports without needing the value in the result text', () => {
  assert.equal(findLeaks('ok', RAW).length, 0);
  assert.equal(findLeaks('rule from 203.0.113.7/32', RAW).length, 2);
});

const TEMPLATE = JSON.stringify({
  cidrs: ['203.0.113.7/32', '198.51.100.0/24'],
  note: 'host 203.0.113.7 and 203.0.113.70 and 0.0.0.0/0',
});

test('redact then restore round-trips and hides the addresses', () => {
  const redacted = redactTemplate(TEMPLATE, RAW);
  assert.ok(!redacted.includes('203.0.113.7/32') && !redacted.includes('198.51.100.0'));
  assert.ok(redacted.includes('203.0.113.70'), 'a longer address that merely starts the same is untouched');
  assert.equal(findLeaks(redactTemplate(TEMPLATE.replace('203.0.113.70', 'x'), RAW), RAW).length, 0);
  assert.equal(restoreTemplate(redacted, RAW), TEMPLATE);
});

test('residualAddresses ignores well-known values and finds unlisted ones', () => {
  const redacted = redactTemplate(TEMPLATE, RAW);
  assert.deepEqual(residualAddresses(redacted), ['203.0.113.70']);
  assert.deepEqual(residualAddresses('0.0.0.0/0 127.0.0.1/32 169.254.169.254 RAE_SSH_CIDR_0_'), []);
});

test('validateConfig names everything that is missing', () => {
  const full = {
    CDK_DEFAULT_ACCOUNT: 'a',
    CDK_DEFAULT_REGION: 'r',
    DEV_DOMAIN: 'd',
    PROD_DOMAIN: 'd',
    DEV_CERTIFICATE_ARN: 'c',
    PROD_CERTIFICATE_ARN: 'c',
    SSH_ALLOWED_CIDRS: RAW,
  };
  assert.deepEqual(validateConfig(full), []);
  const missing = validateConfig({ ...full, SSH_ALLOWED_CIDRS: ' ', DEV_DOMAIN: '' });
  assert.deepEqual(missing.map(item => item.name), ['DEV_DOMAIN', 'SSH_ALLOWED_CIDRS']);
  assert.match(missing[1].effect, /CLOSING SSH/);
});

test('diffHasChanges tells a changed stack from an unchanged one', () => {
  assert.equal(diffHasChanges('noise\nStack RaePortfolioProd\nThere were no differences\n'), false);
  assert.equal(diffHasChanges('Stack RaePortfolioDev\nResources\n[+] AWS::IAM::Role Thing ThingA1\n'), true);
  assert.equal(diffHasChanges('Stack RaePortfolioDev\nOutputs\n[+] Output X X: {}\n'), true);
  assert.throws(() => diffHasChanges('synthesis failed'), /no "Stack <name>" line/);
});

// The `cdk diff` output of both stacks after the CDK upgrade of 2026-12-21
// (issue #519), as CI saw it.
const ZONES = '{"aws":{"zoneId":"Z2FDTNDATAQYW2"},"aws-cn":{"zoneId":"Z3RFFRIM2A3IF5"}}';
const ZONES_EUSC =
  '{"aws":{"zoneId":"Z2FDTNDATAQYW2"},"aws-cn":{"zoneId":"Z3RFFRIM2A3IF5"},"aws-eusc":{"zoneId":"Z02010231DDS20FNRTLEC"}}';
const mappingLine = (before, after) =>
  `[~] Mapping AWSCloudFrontPartitionHostedZoneIdMap AWSCloudFrontPartitionHostedZoneIdMap: ${before} to ${after}`;
const EUSC_LINE = mappingLine(ZONES, ZONES_EUSC);
const EUSC_DIFF = `${NOISE}
Mappings
${EUSC_LINE}

Omitted 5 changes because they are likely mangled non-ASCII characters. Use --strict to print them.


✨  Number of stacks with differences: 1
`;

test('a lookup-table row for another partition is not a change', () => {
  assert.equal(isOtherPartitionMappingChange(EUSC_LINE), true);
  assert.equal(diffHasChanges(EUSC_DIFF), false);
  const result = analyzeDiff(extractDiff(EUSC_DIFF));
  assert.equal(result.noDifferences, false);
  assert.equal(result.onlyIgnored, true);
  assert.match(verdict(result), /^nothing to deploy/);
  // a row removed, or changed, for another partition
  assert.equal(isOtherPartitionMappingChange(mappingLine(ZONES_EUSC, ZONES)), true);
  assert.equal(isOtherPartitionMappingChange(mappingLine(ZONES, ZONES.replace('Z3RFFRIM2A3IF5', 'ZNEW'))), true);
});

test('a lookup-table change that could reach the stacks is still a change', () => {
  const awsRowChanged = mappingLine(ZONES, ZONES_EUSC.replace('Z2FDTNDATAQYW2', 'ZCHANGED'));
  const regionTable =
    '[~] Mapping RegionMap RegionMap: {"us-east-1":{"ami":"a"}} to {"us-east-1":{"ami":"a"},"aws-eusc":{"ami":"b"}}';
  const regionRowChanged =
    '[~] Mapping RegionMap RegionMap: {"aws":{"x":1},"us-east-1":{"ami":"a"}} to {"aws":{"x":1},"us-east-1":{"ami":"b"}}';
  const lines = [
    awsRowChanged,
    regionTable, // not keyed by partition: no `aws` row
    regionRowChanged,
    mappingLine(ZONES, ZONES), // nothing changed: not a line to ignore
    mappingLine(ZONES, 'not json'),
    `[+] Mapping New New: ${ZONES_EUSC}`,
    `[-] Mapping Old Old: ${ZONES}`,
  ];
  for (const line of lines) {
    assert.equal(isOtherPartitionMappingChange(line), false, line);
  }
  assert.equal(diffHasChanges(`Stack S\nMappings\n${awsRowChanged}\n`), true);
  assert.equal(diffHasChanges(`Stack S\nMappings\n[+] Mapping New New: ${ZONES_EUSC}\n`), true);
});

test('an ignored row next to a real change does not hide the change', () => {
  const withResource = `Stack S\nMappings\n${EUSC_LINE}\n\nResources\n[~] AWS::Lambda::Function Fn FnABC\n └─ [~] Timeout\n`;
  const withOutput = `Stack S\nMappings\n${EUSC_LINE}\n\nOutputs\n[+] Output X X: {}\n`;
  const withUnknown = `Stack S\nMappings\n${EUSC_LINE}\nSomething new from a later CDK\n`;
  for (const text of [withResource, withOutput, withUnknown]) {
    assert.equal(hasOnlyIgnoredChanges(extractDiff(text)), false, text);
    assert.equal(diffHasChanges(text), true, text);
  }
  assert.equal(analyzeDiff(extractDiff(withResource)).resourceChanges, 1);
  // no ignored row at all: the helper must not call an empty diff "ignored"
  assert.equal(hasOnlyIgnoredChanges('Stack S\nMappings\n'), false);
});

test('summary says when there is nothing to deploy', () => {
  const md = buildSummary([{ label: 'RaePortfolioDev', diff: extractDiff(EUSC_DIFF) }]);
  assert.match(md, /### RaePortfolioDev: nothing to deploy/);
  assert.ok(md.includes('aws-eusc'), 'the diff is still shown');
});

test('isReleasingTitle matches the titles that cut a release', () => {
  for (const title of ['fix: a thing', 'feat: a thing', 'perf(api): a thing', 'feat!: a thing', 'chore!: drop it', 'ci(x)!: y']) {
    assert.equal(isReleasingTitle(title), true, title);
  }
  for (const title of ['ci: a thing', 'chore(deps): bump', 'docs: x', 'fix:', 'fixed: x', 'Fix: x', '', undefined]) {
    assert.equal(isReleasingTitle(title), false, String(title));
  }
});
