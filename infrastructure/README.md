# infrastructure

AWS CDK v2 (TypeScript) app. One stack class, `RaePortfolioStack` in `lib/rae-portfolio-stack.ts`, is created twice: `RaePortfolioDev` and `RaePortfolioProd`. Both are deployed.

- What the stacks contain: [`../documentation/infrastructure.md`](../documentation/infrastructure.md).
- Procedures: [`../documentation/AWS_DEPLOYMENT_GUIDE.md`](../documentation/AWS_DEPLOYMENT_GUIDE.md).
- How a change is deployed: [`../documentation/release_flow.md`](../documentation/release_flow.md).

## Configuration

`bin/infrastructure.ts` reads `.env` (not committed). Copy `.env.example` and fill it in:

```
DEV_CERTIFICATE_ARN=arn:aws:acm:us-east-1:<account>:certificate/<id>
DEV_DOMAIN=rae-dev.com
PROD_CERTIFICATE_ARN=arn:aws:acm:us-east-1:<account>:certificate/<id>
PROD_DOMAIN=rae-dev.com
SSH_ALLOWED_CIDRS=<your-ip>          # comma-separated; empty closes SSH on the next deploy
CDK_DEFAULT_ACCOUNT=<account>
CDK_DEFAULT_REGION=us-east-1
```

Each stack also reads the SSM parameter `/rae-portfolio/<env>/origin-verify-secret` at deploy time. It is created once with `wordpress/scripts/origin-secret.sh <env>`.

**Check `.env` before any `cdk diff` or `cdk deploy`.** A missing value makes the diff propose removing DNS records and CloudFront names, or closing SSH.

## Commands

Use pnpm, not npm. `cdk` uses the default AWS profile; log in with `aws sso login`.

```bash
pnpm install
pnpm test                          # Jest assertions on the synthesized templates
pnpm cdk:synth RaePortfolioDev
pnpm cdk:diff  RaePortfolioDev
pnpm cdk:deploy RaePortfolioDev    # normally run by the release, not by hand
```

Synthesize into the default `cdk.out`: another output folder changes every Lambda's asset hash.

## Layout

| Path | Holds |
|---|---|
| `bin/infrastructure.ts` | Creates the two stacks from `.env` |
| `lib/rae-portfolio-stack.ts` | Every resource |
| `lib/app-routes.ts` | The list of page URLs CloudFront answers with the app |
| `lambda/contact-form/` | Sends contact form mail through SES |
| `lambda/lightsail-automation/` | Attaches the static IP during a deploy |
| `lambda/wordpress-config/` | Waits for a new instance to become healthy |
| `scripts/` | Read `cdk diff` output and change sets for CI |
| `test/` | Jest tests |

The Lambdas are bundled from their `index.ts` at synth time. Their `package.json` files are there for Dependabot and type-checking only.
