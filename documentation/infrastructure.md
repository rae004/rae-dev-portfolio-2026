# Infrastructure

What runs in AWS and how a request reaches it. Written from the code as it was
on 2026-12-07. If this file and the code disagree, the code is right and this
file needs fixing.

Procedures (setting up a server, rotating a secret, a deploy by hand) are in
[`AWS_DEPLOYMENT_GUIDE.md`](AWS_DEPLOYMENT_GUIDE.md). What each distribution
caches and for how long is in [`caching.md`](caching.md). How a change reaches AWS
is in [`release_flow.md`](release_flow.md).

## What it is

One CDK app in `infrastructure/` (TypeScript, CDK v2). One stack class,
`RaePortfolioStack` in `lib/rae-portfolio-stack.ts`, is created twice by
`bin/infrastructure.ts`. Both stacks are deployed, in `us-east-1`.

| Stack | Site | API (WordPress) | Media |
|---|---|---|---|
| `RaePortfolioDev` | `dev.rae-dev.com` | `api-dev.rae-dev.com` | `media-dev.rae-dev.com` |
| `RaePortfolioProd` | `rae-dev.com`, `www.rae-dev.com` | `api.rae-dev.com` | `media.rae-dev.com` |

Both use one certificate that covers `rae-dev.com` and `*.rae-dev.com`.

## How a request travels

```mermaid
flowchart LR
  B[Browser]
  B -->|site| F[CloudFront: frontend] --> S3[S3: built app]
  B -->|API, wp-admin| W[CloudFront: WordPress] -->|HTTP + secret header| L[Lightsail: WordPress]
  B -->|images| M[CloudFront: media] --> MB[S3: uploads]
  B -->|contact form| A[API Gateway] --> C[Lambda] --> SES[SES: mail]
  C -->|check the reCAPTCHA token| W
  L -->|copies uploads| MB
```

## The three sites in each stack

### Frontend: S3 behind CloudFront

- A private bucket, `rae-portfolio-<env>-<account>`, readable only by its
  distribution. Prod's bucket is kept if the stack is deleted.
- A CloudFront Function sends every known page URL to `/index.html` (200).
  Anything else that is not a real file gets the app with status 404. The page
  list is `APP_ROUTE_PATTERNS` in `lib/app-routes.ts`.
- CloudFront adds the security headers (HSTS, `nosniff`, no framing,
  Content-Security-Policy, Permissions-Policy).
- The files are put there by the release, not by CDK.

### WordPress: Lightsail behind CloudFront

- One Lightsail instance per stack: the `wordpress_ls_1_0` image (Debian,
  Apache, MariaDB), size `micro_3_0`, with a static IP.

  | | Instance | Address |
  |---|---|---|
  | dev | `rae-portfolio-wp-dev-ls10` | 44.216.72.226 |
  | prod | `rae-portfolio-wp-prod-ls10` | 100.52.156.202 |

- CloudFront ends HTTPS and reaches the instance over HTTP at
  `<static-ip>.nip.io`.
- The distribution treats paths differently:

  | Path | Behaviour |
  |---|---|
  | `/` (the frontend's API calls, `/?rest_route=...`) | Anonymous, compressed, cached 3 minutes. No cookies reach WordPress. CloudFront sets CORS |
  | `/wp-content/*`, `/wp-includes/*`, wp-admin's CSS, JS and images | Cached as static files |
  | Everything else (wp-admin, the login page, `/wp-json/`) | Never cached; everything is passed through |

### Media: S3 behind CloudFront

A private bucket, `rae-portfolio-media-<env>-<account>`, that WordPress copies
uploads into, served through its own distribution.

## What protects the WordPress instance

| Control | How |
|---|---|
| Only CloudFront may talk to it | CloudFront adds an `X-Origin-Verify` secret to each request. Apache refuses a request without it. The secret is the SSM parameter `/rae-portfolio/<env>/origin-verify-secret` |
| SSH | Port 22 is open only to the addresses in `SSH_ALLOWED_CIDRS`. If that is unset at a deploy, SSH is closed |
| Port 443 | Closed. Port 80 is open, because Lightsail's firewall cannot be limited to CloudFront |
| Apache hardening | No directory listings, `xmlrpc.php` refused, no version in headers |

The Apache rules are not in CDK. `wordpress/scripts/configure-instance-remote.sh`
writes them, and the release applies it.

## Other pieces in each stack

| Piece | What it is for |
|---|---|
| Contact form | An HTTP API and a Lambda. The Lambda checks the reCAPTCHA token with WordPress, then sends mail through SES from `no-reply@rae-dev.com` to the addresses in the SSM parameter `/rae-portfolio/<env>/contact/recipients` |
| Static IP Lambda | Attaches the static IP to the instance during a deploy |
| WordPress setup Lambdas | Wait for a new instance to answer its health check, so a broken instance fails the deploy |
| SSM document `rae-portfolio-deploy-theme-<env>` | Installs a theme build on the instance. Holds `deploy-theme.sh` |
| SSM document `rae-portfolio-configure-instance-<env>` | Applies the server settings. Holds `configure-instance-remote.sh` |
| Bucket `rae-portfolio-theme-artifacts-<env>-<account>` | Theme builds waiting to be installed |
| Route 53 records | The site, API and media names; `www` on prod |

Because the two SSM documents hold copies of the scripts, **a change to either
script reaches the servers only after a `cdk deploy`.**

## Who may do what

There are no AWS keys in GitHub. A workflow job takes a role through GitHub's
OIDC provider, and each role trusts exactly one GitHub Environment.

```mermaid
flowchart LR
  subgraph GH[GitHub Environments]
    E1[dev / prod]
    E2[infra-diff]
    E3[infra-dev / infra-prod]
  end
  subgraph IAM[IAM roles]
    R1[deploy role]
    R2[infra-diff role]
    R3[infra-deploy role]
  end
  E1 --> R1
  E2 --> R2
  E3 --> R3
  R1 -->|upload, invalidate| FE[Frontend bucket and distribution]
  R1 -->|upload a theme build| TA[Theme artifacts bucket]
  R1 -->|send the two documents| SSM[SSM] --> L[Lightsail instance]
  R2 -->|read the deployed templates| CF[CloudFormation]
  R3 -->|cdk deploy of its own stack| CF
  L -->|uploader key| MB[Media bucket]
  L -->|purger key| WD[WordPress distribution]
```

| Role | Trusted Environment |
|---|---|
| `github-deploy-dev`, `rae-portfolio-github-deploy-prod` | `dev`, `prod` |
| `rae-portfolio-github-infra-diff` | `infra-diff` |
| `rae-portfolio-github-infra-deploy-dev`, `-prod` | `infra-dev`, `infra-prod` (limited to the `main` branch) |

The OIDC provider and the three `infra` roles are created by the dev stack.

A Lightsail instance has no AWS identity of its own, so WordPress uses the keys
of two IAM users, kept in that server's `wp-config.php`:
`rae-portfolio-media-uploader-<env>` (read and write the media bucket) and
`rae-portfolio-cache-purger-<env>` (create an invalidation on that stack's
WordPress distribution, nothing else). For SSM the instance has the role
`rae-portfolio-wp-ssm-<env>`.

## Configuration

`bin/infrastructure.ts` reads `infrastructure/.env` (not committed; see
`.env.example`). CI reads the same values from repository variables.

| Variable | Meaning |
|---|---|
| `DEV_DOMAIN`, `PROD_DOMAIN` | Both `rae-dev.com`. The stack adds `dev.`, `api.` and so on |
| `DEV_CERTIFICATE_ARN`, `PROD_CERTIFICATE_ARN` | The certificate, in `us-east-1` |
| `SSH_ALLOWED_CIDRS` | Addresses allowed to SSH, comma-separated |
| `CDK_DEFAULT_ACCOUNT`, `CDK_DEFAULT_REGION` | The AWS account and `us-east-1` |

A missing or wrong value makes `cdk diff` propose removing DNS records and
CloudFront names, so check the file before any `cdk diff` or `cdk deploy`.

## Three things that replace or empty a resource

- **Changing the instance's user-data replaces the instance.** A test pins its
  hash. Server settings go in `configure-instance-remote.sh` instead.
- **A change set that removes or replaces a resource is never run by CI.** The
  job fails and the deploy is done by hand.
- **Synthesize into the default `cdk.out`.** Another folder changes every
  Lambda's asset hash.

## Tests

- `pnpm test` in `infrastructure/`: Jest tests that assert on the
  synthesized templates (`test/infrastructure.test.ts`) and on the app route
  list (`test/app-routes.test.ts`).
- `node --test scripts/*.test.mjs`: the scripts that read `cdk diff` output and
  change sets for CI.

Both run in CI on every pull request, along with `cdk synth` of the dev stack.
