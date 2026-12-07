#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { RaePortfolioStack } from '../lib/rae-portfolio-stack';
import { parseSshAllowedCidrs } from '../lib/ssh-allowed-cidrs';
import * as dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

const app = new cdk.App();

// Get environment configuration
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION || 'us-east-1',
};

// Environment-specific configuration
const devCertificateArn = process.env.DEV_CERTIFICATE_ARN;
const prodCertificateArn = process.env.PROD_CERTIFICATE_ARN;

// Addresses allowed to reach SSH on the WordPress instances. Kept in .env so
// they stay out of the repo; unset means SSH is closed on the next deploy.
const sshAllowedCidrs = parseSshAllowedCidrs(process.env.SSH_ALLOWED_CIDRS);

// Development environment stack
new RaePortfolioStack(app, 'RaePortfolioDev', {
  env,
  envName: 'dev',
  domainName: process.env.DEV_DOMAIN || 'rae-dev.com',
  certificateArn: devCertificateArn,
  sshAllowedCidrs,
  // Dev migrated off the deprecated Bitnami blueprint on 2026-10-24
  // (snapshot rae-portfolio-wp-dev-pre-ls10-migration-20261024): no
  // wordpressBlueprintId pin means the default `wordpress_ls_1_0`, same as
  // prod. See documentation/production_deployment_plan.md, Phase 1b.
});

// Production environment stack.
//
// PROD_MANAGE_APEX_DNS=false lets the stack deploy while the apex and www
// records are still owned by the previous host (Vercel) — everything else
// (api., media., the distributions) comes up, and the apex/www ALIAS records
// are added on a later deploy once those manual records have been removed.
// See documentation/production_deployment_plan.md, Phase 1 and Phase 4.
new RaePortfolioStack(app, 'RaePortfolioProd', {
  env,
  envName: 'prod',
  domainName: process.env.PROD_DOMAIN || 'rae-dev.com',
  certificateArn: prodCertificateArn,
  sshAllowedCidrs,
  manageApexDns: process.env.PROD_MANAGE_APEX_DNS !== 'false',
});
// Touched to exercise the infrastructure diff workflow (first real run).
