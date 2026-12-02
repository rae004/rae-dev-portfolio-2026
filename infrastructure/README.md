# infrastructure

AWS CDK v2 (TypeScript) app for the Rae Dev portfolio. Defines two stacks — `RaePortfolioDev` and `RaePortfolioProd` — both produced by the single `RaePortfolioStack` construct in `lib/rae-portfolio-stack.ts`. Only the dev stack is currently deployed.

For the full deployment workflow (including the manual WordPress URL/HTTPS reconciliation steps), see `../documentation/AWS_DEPLOYMENT_GUIDE.md` and `./DEPLOYMENT.md`.

## What the stack creates

- **S3** website bucket (`rae-portfolio-<env>-<account>`), private, OAC-locked
- **CloudFront** distribution for the SPA, aliased to `<env>.<domain>` (e.g. `dev.rae-dev.com`)
- **Lightsail** WordPress instance + static IP, with a `StaticIpAttachment` custom resource backed by a Lambda that ensures the IP stays attached
- **CloudFront** distribution for WordPress, aliased to `api-<env>.<domain>` (e.g. `api-dev.rae-dev.com`), with a custom CORS response-headers policy
- **Lambda** `WordPressConfigFunction` custom resource for post-deploy URL/HTTPS configuration on the Lightsail instance
- **Route 53** A-aliases for both CloudFront distributions in the existing hosted zone

## Configuration

`bin/infrastructure.ts` reads from `.env` (via `dotenv`). Copy `.env.example` and fill in:

```
DEV_CERTIFICATE_ARN=arn:aws:acm:us-east-1:<account>:certificate/<id>   # us-east-1, wildcard for the domain
DEV_DOMAIN=rae-dev.com
PROD_CERTIFICATE_ARN=...
PROD_DOMAIN=rae-dev.com
# Set to false only during the Vercel → AWS cutover window (see
# documentation/production_deployment_plan.md); omit otherwise.
# PROD_MANAGE_APEX_DNS=false
# Addresses allowed to SSH to the WordPress instances (comma-separated IPv4
# addresses or CIDRs). Empty closes SSH on the next deploy.
SSH_ALLOWED_CIDRS=<your-ip>
CDK_DEFAULT_ACCOUNT=<account>
CDK_DEFAULT_REGION=us-east-1
```

Each stack also reads the SSM parameter `/rae-portfolio/<env>/origin-verify-secret`
at deploy time. Create it once with `wordpress/scripts/origin-secret.sh <env>`
before the first deploy, or the deploy fails. See "Instance firewall and origin
lock" in `documentation/AWS_DEPLOYMENT_GUIDE.md`.

The certificate must live in `us-east-1` (CloudFront requirement).

## Commands

The package uses PNPM, not npm. The `cdk` script uses the default AWS profile (log in with `aws sso login`); pass `--profile <name>` to use another.

```bash
pnpm install
pnpm build           # tsc
pnpm cdk:synth RaePortfolioDev
pnpm cdk:diff  RaePortfolioDev
pnpm cdk:deploy RaePortfolioDev
pnpm cdk:destroy RaePortfolioDev   # S3 bucket retained when envName === 'prod'
pnpm test            # jest (currently no project tests)
```

## Stack outputs (dev)

After `cdk deploy RaePortfolioDev` the stack exposes:

- `WebsiteBucketName`, `FrontendDistributionId`, `FrontendDistributionDomainName`, `WebsiteURL`
- `WordPressInstanceName`, `WordPressPublicIP`, `WordPressAdminURL`, `WordPressHealthCheckURL`
- `WordPressDistributionId`, `WordPressDistributionDomainName`, `WordPressAPIURL`

## Lambda code

`lambda/` contains the handlers used by the custom resources:

- `lightsail-automation/` — attaches/detaches the static IP idempotently
- `wordpress-config/` — drives the post-deploy WordPress URL/HTTPS configuration on the running Lightsail instance

Both are bundled with the stack and have minimal runtime dependencies.
