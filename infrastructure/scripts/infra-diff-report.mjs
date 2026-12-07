#!/usr/bin/env node
// Helpers for .github/workflows/infra-diff.yml. Plain node, no dependencies,
// so the logic that decides what a public job summary may contain is unit
// tested (infra-diff-report.test.mjs) instead of living in inline shell.
//
// Commands (all read SSH_ALLOWED_CIDRS from the environment where needed and
// never print its value):
//   masks                       print `::add-mask::` lines for every entry
//   validate                    fail when required configuration is missing
//   redact <in> <out>           replace the SSH addresses in a template
//   restore <in> <out>          undo `redact`
//   report <Label:file>...      print the Markdown job summary; fail when the
//                               text still holds an SSH address
//   changed <file>              print true/false: does the diff show a change
//   title-check <file>...       fail when a diff shows a change and PR_TITLE
//                               would not cut a release

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const REQUIRED_CONFIG = [
  ['CDK_DEFAULT_ACCOUNT', 'repository variable', 'the stacks would target the wrong account'],
  ['CDK_DEFAULT_REGION', 'repository variable', 'the stacks would target the wrong region'],
  ['DEV_DOMAIN', 'repository variable', 'the diff would propose destroying the DNS records and CloudFront aliases'],
  ['PROD_DOMAIN', 'repository variable', 'the diff would propose destroying the DNS records and CloudFront aliases'],
  ['DEV_CERTIFICATE_ARN', 'repository variable', 'the diff would propose removing the HTTPS aliases from CloudFront'],
  ['PROD_CERTIFICATE_ARN', 'repository variable', 'the diff would propose removing the HTTPS aliases from CloudFront'],
  ['SSH_ALLOWED_CIDRS', 'repository secret', 'the diff would propose CLOSING SSH on both instances'],
];

// Names of the variables above, for tests and the workflow check.
export const validateConfig = env =>
  REQUIRED_CONFIG.filter(([name]) => !(env[name] ?? '').trim()).map(
    ([name, kind, effect]) => ({ name, kind, effect }),
  );

// The entries as written (trimmed), the CIDR forms the template renders (a
// bare address gets /32, as in lib/ssh-allowed-cidrs.ts) and the bare
// addresses. Entries that do not parse are still returned in `entries`, so
// they can be masked before CDK quotes them in an error message.
export const parseEntries = raw => {
  const entries = (raw ?? '')
    .split(',')
    .map(entry => entry.trim())
    .filter(entry => entry.length > 0);
  const cidrs = entries.map(entry => (entry.includes('/') ? entry : `${entry}/32`));
  const addresses = entries.map(entry => entry.split('/')[0]);
  return { entries, cidrs, addresses };
};

export const maskValues = raw => {
  const { entries, cidrs, addresses } = parseEntries(raw);
  return [...new Set([...entries, ...cidrs, ...addresses])].filter(value => value.length > 0);
};

export const findLeaks = (text, raw) => maskValues(raw).filter(value => text.includes(value));

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cidrToken = index => `RAE_SSH_CIDR_${index}_`;
const addressToken = index => `RAE_SSH_ADDR_${index}_`;

// Swap the SSH addresses of a template for tokens so the template can be
// handed over in an artifact (artifacts of a public repository can be
// downloaded by anyone). CIDR forms go first so a bare address that is a
// prefix of another address is not split.
export const redactTemplate = (text, raw) => {
  const { cidrs, addresses } = parseEntries(raw);
  let out = text;
  [...cidrs.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .forEach(([index, cidr]) => {
      out = out.split(cidr).join(cidrToken(index));
    });
  [...addresses.entries()].forEach(([index, address]) => {
    const pattern = new RegExp(`(?<![\\d.])${escapeRegExp(address)}(?![\\d.]|/\\d)`, 'g');
    out = out.replace(pattern, addressToken(index));
  });
  return out;
};

export const restoreTemplate = (text, raw) => {
  const { cidrs, addresses } = parseEntries(raw);
  let out = text;
  cidrs.forEach((cidr, index) => {
    out = out.split(cidrToken(index)).join(cidr);
  });
  addresses.forEach((address, index) => {
    out = out.split(addressToken(index)).join(address);
  });
  return out;
};

// IPv4 literals that are not one of the well-known public or local values a
// template legitimately holds. After `redact` none may remain: it would be an
// address (for example an old allow-list entry) the secret no longer lists.
export const residualAddresses = text =>
  (text.match(/(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?(?![\d.])/g) ?? []).filter(
    value => !/^(0\.0\.0\.0\/0|127\.|169\.254\.169\.254)/.test(value) && !/^RAE_/.test(value),
  );

// Lines of a diff that delete or replace a resource.
const DESTRUCTIVE_PATTERNS = [
  /^\s*[│├└─ ]*\[-\] (?:AWS|Custom)::/, // a resource that goes away
  /requires replacement/,
  /may be replaced/,
  /\bdestroy\b/,
  /^\[~\] .*\breplace\s*$/, // resource header of a replacement
  /\borphan\b/,
];

// `cdk diff` writes progress and bundling noise around the diff itself. Keep
// from the "Stack <name>" line to the closing summary.
export const extractDiff = text => {
  const lines = text.split('\n');
  const start = lines.findIndex(line => /^Stack \S+/.test(line));
  if (start === -1) {
    throw new Error('no "Stack <name>" line in the cdk diff output');
  }
  const end = lines.findIndex((line, index) => index > start && /^✨/.test(line));
  return lines
    .slice(start, end === -1 ? undefined : end)
    .join('\n')
    .trim();
};

export const analyzeDiff = diff => {
  const lines = diff.split('\n');
  const noDifferences = /There were no differences/.test(diff);
  const resourceChanges = lines.filter(line => /^\[[-+~]\] (?:AWS|Custom)::/.test(line)).length;
  const destructive = lines.filter(line => DESTRUCTIVE_PATTERNS.some(re => re.test(line)));
  return { noDifferences, resourceChanges, destructive };
};

export const verdict = ({ noDifferences, resourceChanges }) => {
  if (noDifferences) return 'no differences';
  if (resourceChanges === 0) return 'changes outside resources (outputs, parameters or IAM statements)';
  return `${resourceChanges} resource${resourceChanges === 1 ? '' : 's'} change`;
};

const MAX_DIFF_CHARS = 200_000;

const fenceFor = text => {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(run => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
};

// stacks: [{ label, diff }] where diff is already extracted
export const buildSummary = stacks => {
  const analyzed = stacks.map(stack => ({ ...stack, ...analyzeDiff(stack.diff) }));
  const out = ['## Infrastructure diff', ''];
  const flagged = analyzed.filter(stack => stack.destructive.length > 0);
  if (flagged.length > 0) {
    out.push(
      '### :warning: This change deletes or replaces resources',
      '',
      'This change deletes or replaces resources. CI will refuse to deploy it; it must be reviewed and run by hand.',
      '',
    );
    flagged.forEach(stack => {
      const body = stack.destructive.map(line => line.trimEnd()).join('\n');
      const fence = fenceFor(body);
      out.push(`**${stack.label}**`, '', `${fence}text`, body, fence, '');
    });
  }
  analyzed.forEach(stack => {
    out.push(`### ${stack.label}: ${verdict(stack)}`, '');
    if (!stack.noDifferences) {
      const shown =
        stack.diff.length > MAX_DIFF_CHARS
          ? `${stack.diff.slice(0, MAX_DIFF_CHARS)}\n... (truncated, ${stack.diff.length} characters in all)`
          : stack.diff;
      const fence = fenceFor(shown);
      out.push('<details><summary>Show the diff</summary>', '', `${fence}text`, shown, fence, '', '</details>', '');
    }
  });
  out.push(
    '_Compared with the deployed template only: no change set, so not every replacement can be predicted, and changes made by hand in AWS are not shown._',
    '',
  );
  return out.join('\n');
};

// True when a `cdk diff` output shows the stack differs from what is deployed.
export const diffHasChanges = text => !analyzeDiff(extractDiff(text)).noDifferences;

// Titles the release workflow cuts a release for (feat, fix, perf, or any
// breaking change). Only a release deploys infrastructure.
export const isReleasingTitle = title =>
  /^(feat|fix|perf)(\([^)]+\))?!?: \S/.test(title ?? '') || /^[a-z]+(\([^)]+\))?!: \S/.test(title ?? '');

const readEnvSecret = () => process.env.SSH_ALLOWED_CIDRS ?? '';

const main = argv => {
  const [command, ...args] = argv;
  switch (command) {
    case 'masks':
      maskValues(readEnvSecret()).forEach(value => console.log(`::add-mask::${value}`));
      return 0;
    case 'validate': {
      const missing = validateConfig(process.env);
      missing.forEach(({ name, kind, effect }) =>
        console.log(`::error title=Missing ${name}::Set the ${kind} ${name}. Without it ${effect}.`),
      );
      return missing.length > 0 ? 1 : 0;
    }
    case 'redact':
    case 'restore': {
      const [input, output] = args;
      const text = fs.readFileSync(input, 'utf8');
      const result = command === 'redact' ? redactTemplate(text, readEnvSecret()) : restoreTemplate(text, readEnvSecret());
      if (command === 'redact') {
        const residual = residualAddresses(result);
        if (residual.length > 0) {
          console.log(
            `::error::${input}: ${residual.length} IPv4 address(es) remain after redaction that SSH_ALLOWED_CIDRS does not list (for example an old allow-list entry). Not uploading it. Deploy the stack or fix the secret.`,
          );
          return 1;
        }
        if (findLeaks(result, readEnvSecret()).length > 0) {
          console.log(`::error::${input}: an SSH address survived redaction. Not uploading it.`);
          return 1;
        }
      }
      fs.writeFileSync(output, result);
      return 0;
    }
    case 'report': {
      const stacks = args.map(arg => {
        const index = arg.indexOf(':');
        const label = arg.slice(0, index);
        const file = arg.slice(index + 1);
        return { label, diff: extractDiff(fs.readFileSync(file, 'utf8')) };
      });
      const summary = buildSummary(stacks);
      if (findLeaks(summary, readEnvSecret()).length > 0) {
        console.error('::error::The diff still contains an SSH address; not writing the summary.');
        return 1;
      }
      process.stdout.write(summary);
      return 0;
    }
    // Prints `true` or `false`: does this stack's diff show a change?
    case 'changed': {
      console.log(String(diffHasChanges(fs.readFileSync(args[0], 'utf8'))));
      return 0;
    }
    // Fails when a diff shows a change and PR_TITLE would not cut a release.
    case 'title-check': {
      const changed = args.some(file => diffHasChanges(fs.readFileSync(file, 'utf8')));
      if (changed && !isReleasingTitle(process.env.PR_TITLE)) {
        console.log(
          '::error title=Infrastructure changes need a releasing title::This pull request changes the deployed infrastructure, which is only deployed by a release. Use a fix:, feat: or perf: title.',
        );
        return 1;
      }
      console.log(changed ? 'Infrastructure changes, and the title cuts a release.' : 'No infrastructure changes.');
      return 0;
    }
    default:
      console.error('usage: infra-diff-report.mjs masks|validate|redact|restore|report|changed|title-check ...');
      return 2;
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2));
}
