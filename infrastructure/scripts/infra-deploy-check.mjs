#!/usr/bin/env node
// Decides what .github/workflows/infra-deploy-stack.yml does with a
// CloudFormation change set: execute it, skip it (nothing to do) or block it
// (it removes or replaces a resource, which must be run by hand). Plain node,
// no dependencies, unit tested in infra-deploy-check.test.mjs.
//
// Usage: infra-deploy-check.mjs <change-set.json|none> <StackName>
//   The JSON is `aws cloudformation describe-change-set` reduced to
//   { Status, StatusReason, Changes: [{ Action, LogicalResourceId,
//   ResourceType, Replacement }] }. Property values are never requested, so
//   nothing here can hold a secret. `none` means CDK created no change set.
// Prints the Markdown job summary and, when GITHUB_OUTPUT is set, writes
// `result=execute|none|blocked`.

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// CDK rewrites this bookkeeping resource on every deploy and CloudFormation
// reports it as a conditional replacement. It holds nothing.
const IGNORED_TYPES = new Set(['AWS::CDK::Metadata']);

// A "Conditional" replacement here is harmless: the permission is stateless
// and is reported that way whenever the function it points at changes.
const REPLACEABLE_TYPES = new Set(['AWS::Lambda::Permission']);

export const blockReason = change => {
  if (IGNORED_TYPES.has(change.ResourceType)) return null;
  if (change.Action === 'Remove') return 'removes the resource';
  if (change.Action === 'Modify') {
    if (change.Replacement === 'True') return 'replaces the resource';
    if (change.Replacement === 'Conditional') {
      return REPLACEABLE_TYPES.has(change.ResourceType) ? null : 'may replace the resource';
    }
    return null;
  }
  if (change.Action === 'Add') return null;
  return `unexpected action "${change.Action}"`;
};

export const decide = changeSet => {
  if (changeSet === null) return { result: 'none', changes: [], blocked: [] };
  const changes = changeSet.Changes ?? [];
  if (changeSet.Status === 'FAILED') {
    const reason = changeSet.StatusReason ?? '';
    if (changes.length === 0 && /didn.t contain changes|No updates are to be performed/i.test(reason)) {
      return { result: 'none', changes: [], blocked: [] };
    }
    throw new Error(`the change set failed: ${reason || 'no reason given'}`);
  }
  if (changeSet.Status !== 'CREATE_COMPLETE') {
    throw new Error(`unexpected change set status "${changeSet.Status}"`);
  }
  const real = changes.filter(change => !IGNORED_TYPES.has(change.ResourceType));
  if (real.length === 0) return { result: 'none', changes, blocked: [] };
  const blocked = changes
    .map(change => ({ change, reason: blockReason(change) }))
    .filter(entry => entry.reason !== null);
  return { result: blocked.length > 0 ? 'blocked' : 'execute', changes, blocked };
};

const cell = value => String(value ?? '').replace(/[|\n\r`]/g, ' ');

export const buildSummary = (stack, { result, changes, blocked }) => {
  const lines = [`## Infrastructure deploy: ${cell(stack)}`, ''];
  if (result === 'none') {
    lines.push('No changes. Nothing was deployed.');
    return `${lines.join('\n')}\n`;
  }
  if (result === 'blocked') {
    lines.push(
      '**Blocked: nothing was deployed.** This change removes or replaces a resource, which CI never does.',
      '',
      ...blocked.map(({ change, reason }) => `- \`${cell(change.LogicalResourceId)}\` (${cell(change.ResourceType)}): ${reason}`),
      '',
      'Review it and run it by hand: documentation/AWS_DEPLOYMENT_GUIDE.md, "Infrastructure deploys from main".',
      '',
    );
  } else {
    lines.push(`Deploying ${changes.length} change${changes.length === 1 ? '' : 's'}.`, '');
  }
  lines.push('| Action | Resource | Type | Replacement |', '| --- | --- | --- | --- |');
  for (const change of changes) {
    lines.push(
      `| ${cell(change.Action)} | ${cell(change.LogicalResourceId)} | ${cell(change.ResourceType)} | ${cell(change.Replacement ?? '')} |`,
    );
  }
  return `${lines.join('\n')}\n`;
};

const main = argv => {
  const [file, stack] = argv;
  if (!file || !stack) {
    console.error('usage: infra-deploy-check.mjs <change-set.json|none> <StackName>');
    return 2;
  }
  const changeSet = file === 'none' ? null : JSON.parse(fs.readFileSync(file, 'utf8'));
  const decision = decide(changeSet);
  process.stdout.write(buildSummary(stack, decision));
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `result=${decision.result}\n`);
  }
  return 0;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
