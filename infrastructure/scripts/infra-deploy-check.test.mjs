import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockReason, buildSummary, decide } from './infra-deploy-check.mjs';

const change = (Action, ResourceType, Replacement, LogicalResourceId = 'Thing') => ({
  Action,
  ResourceType,
  Replacement,
  LogicalResourceId,
});
const complete = Changes => ({ Status: 'CREATE_COMPLETE', Changes });
const metadata = change('Modify', 'AWS::CDK::Metadata', 'Conditional', 'CDKMetadata');

test('no change set means nothing to do', () => {
  assert.equal(decide(null).result, 'none');
});

test('a change set that failed because it is empty means nothing to do', () => {
  const reason = "The submitted information didn't contain changes. Submit different information to create a change set.";
  assert.equal(decide({ Status: 'FAILED', StatusReason: reason, Changes: [] }).result, 'none');
  assert.equal(decide({ Status: 'FAILED', StatusReason: 'No updates are to be performed.' }).result, 'none');
});

test('a change set that failed for another reason is an error', () => {
  assert.throws(() => decide({ Status: 'FAILED', StatusReason: 'Template format error', Changes: [] }), /Template format error/);
  assert.throws(() => decide({ Status: 'CREATE_IN_PROGRESS', Changes: [] }), /unexpected change set status/);
});

test('only the CDK metadata resource changing means nothing to do', () => {
  assert.equal(decide(complete([metadata])).result, 'none');
});

test('additions and in-place modifications are executed', () => {
  const decision = decide(
    complete([metadata, change('Add', 'AWS::IAM::Role'), change('Modify', 'AWS::Lambda::Function', 'False')]),
  );
  assert.equal(decision.result, 'execute');
  assert.deepEqual(decision.blocked, []);
});

test('a removal, a replacement or a possible replacement blocks the deploy', () => {
  for (const bad of [
    change('Remove', 'AWS::S3::Bucket'),
    change('Modify', 'AWS::Lightsail::Instance', 'True'),
    change('Modify', 'AWS::CloudFront::Distribution', 'Conditional'),
    change('Import', 'AWS::S3::Bucket'),
    change('Dynamic', 'AWS::S3::Bucket'),
  ]) {
    const decision = decide(complete([change('Add', 'AWS::IAM::Role'), bad]));
    assert.equal(decision.result, 'blocked', JSON.stringify(bad));
    assert.equal(decision.blocked.length, 1);
  }
});

test('the metadata resource never blocks, even as a removal', () => {
  assert.equal(blockReason(metadata), null);
  assert.equal(blockReason(change('Remove', 'AWS::CDK::Metadata')), null);
});

test('the summary names the blocked resources and cannot be broken by odd names', () => {
  const decision = decide(complete([change('Remove', 'AWS::S3::Bucket', undefined, 'Bad|Name`x')]));
  const summary = buildSummary('RaePortfolioDev', decision);
  assert.match(summary, /Blocked: nothing was deployed/);
  assert.match(summary, /Bad Name x/);
  assert.doesNotMatch(summary, /Bad\|Name/);
  assert.match(buildSummary('RaePortfolioDev', decide(null)), /No changes/);
  assert.match(buildSummary('S', decide(complete([change('Add', 'AWS::IAM::Role')]))), /Deploying 1 change\./);
});

test('a possible replacement of a Lambda permission is allowed, a certain one is not', () => {
  assert.equal(blockReason(change('Modify', 'AWS::Lambda::Permission', 'Conditional')), null);
  assert.equal(blockReason(change('Modify', 'AWS::Lambda::Permission', 'True')), 'replaces the resource');
  assert.equal(blockReason(change('Remove', 'AWS::Lambda::Permission')), 'removes the resource');
  assert.equal(
    blockReason(change('Modify', 'AWS::CloudFormation::CustomResource', 'Conditional')),
    'may replace the resource',
  );
});
