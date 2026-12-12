# Release flow

What happens between opening a pull request and the change being live on prod.
Written from the workflow files in `.github/workflows/` as they were on
2026-12-07. If this page and a workflow file disagree, the workflow file is right
and this page needs fixing.

## The short version

1. A pull request is checked, and a real change is put on **dev** so it can be tried.
2. Merging (always a squash merge) puts one commit on `main`.
3. The **PR title** decides whether that commit is a release:

   | Title starts with | Result |
   |---|---|
   | `feat:` | new minor version (v0.**X**.0) |
   | `fix:` or `perf:` | new patch version (v0.28.**X**) |
   | anything else (`chore:`, `ci:`, `docs:`, `test:` ...) | no release |

4. A release deploys to **dev** by itself, then to **prod** after you approve.

A commit that is not a release is not lost: the next release is built from
`main`, so it carries every commit merged since the previous one.

## On a pull request

| Workflow | What it does |
|---|---|
| `ci.yml` | Lint, build, tests, accessibility scan, PHP checks, CDK synth and tests. |
| `pr-title.yml` | Fails if the title is not a valid type (`feat:`, `fix:`, `chore:` ...). |
| `codeql.yml` | Code scanning. |
| `infra-diff.yml` | For a PR that touches `infrastructure/**`: shows what would change in AWS. |
| `preview.yml` | Puts the PR on dev as a release candidate (frontend and/or theme, whichever it touches). |

`preview.yml` skips draft PRs and Dependabot PRs. Dev is shared: the newest
push across all open PRs is what dev shows.

## On merge: the release run

`release.yml` runs on every push to `main`. It has ten jobs. The first decides
whether there is a release; if there is none, the other nine are skipped and the
run finishes in a few seconds.

```mermaid
flowchart LR
  release[release<br/>cut the tag] --> plan[infra-plan<br/>did infrastructure change?]
  plan --> idev[infra-dev]
  idev --> fdev[deploy-frontend-dev]
  idev --> tdev[deploy-theme-dev]
  idev --> cdev[configure-instance-dev]
  fdev --> iprod[infra-prod<br/>APPROVAL: infra-prod]
  tdev --> iprod
  cdev --> iprod
  iprod --> fprod[deploy-frontend-prod<br/>APPROVAL: prod]
  iprod --> tprod[deploy-theme-prod<br/>APPROVAL: prod]
  iprod --> cprod[configure-instance-prod<br/>APPROVAL: prod]
  fdev --> fprod
  tdev --> tprod
  cdev --> cprod
```

Each prod job has two arrows into it: one from `infra-prod`, one from its own dev
job. In GitHub's graph the second arrow is drawn straight past the boxes in
between. It only means "prod waits for the same thing to have worked on dev".

### The jobs, in order

| # | Job | Part of the app | What it does | Runs when |
|---|---|---|---|---|
| 1 | `release` | - | Tags the commit `vX.Y.Z` and publishes a GitHub Release with notes. | Always. Produces a tag only for `feat:` / `fix:` / `perf:`. |
| 2 | `infra-plan` | Infrastructure | Compares the CDK stacks at this tag with what is deployed. Read-only. | There is a tag. |
| 3 | `infra-dev` | Infrastructure | `cdk deploy` of the dev stack. | The dev stack differs. Otherwise skipped. |
| 4 | `deploy-frontend-dev` | Frontend | Builds the React app and syncs it to the dev S3 bucket; checks the site answers. | After 3 succeeded or was skipped. |
| 4 | `deploy-theme-dev` | API & Data | Installs the WordPress theme on the dev instance; rolls back if the API stops answering. Does nothing if the theme has not changed. | Same. |
| 4 | `configure-instance-dev` | API & Data | Applies the server settings (Apache, origin lock) to the dev instance. Does nothing if they are already applied. | Same. |
| 5 | `infra-prod` | Infrastructure | `cdk deploy` of the prod stack. | The prod stack differs, and all three dev jobs succeeded. **Waits for the `infra-prod` approval.** |
| 6 | `deploy-frontend-prod` | Frontend | Same as dev, for prod. The build starts at once; only the upload waits. | Its dev job succeeded and 5 succeeded or was skipped. **Waits for the `prod` approval.** |
| 6 | `deploy-theme-prod` | API & Data | Same as dev, for prod. Off unless the repository variable `THEME_DEPLOY_PROD` is `true`. | Same. **Waits for the `prod` approval.** |
| 6 | `configure-instance-prod` | API & Data | Same as dev, for prod. | Same. **Waits for the `prod` approval.** |

Jobs with the same number run side by side.

### Where you approve

- **`prod`**: every release. Nothing reaches prod without it.
- **`infra-prod`**: only on a release that changes the prod infrastructure. It
  comes before the `prod` approval.

Dev needs no approval.

### What stops a release by itself

- Any dev job failing: nothing goes to prod.
- An infrastructure change that removes or replaces a resource: the job fails
  and that deploy is done by hand (`AWS_DEPLOYMENT_GUIDE.md` -> "Infrastructure
  deploys from main").
- A changed `configure-instance-remote.sh` or `deploy-theme.sh` that has not
  reached AWS yet: the job fails with an out-of-date message until the
  infrastructure deploy has run.

## Several releases close together

Each merge of a `feat:` / `fix:` / `perf:` PR starts its own release run. Runs do
not wait for each other as a whole; only single jobs do. Merging three such PRs
within a few minutes (as happened on 2026-12-07 with three Dependabot
`fix(deps):` PRs) gives three versions and three runs that overlap:

- the first run stops at its prod approval;
- GitHub keeps one run waiting behind it and cancels any other, so a run in the
  middle is cancelled;
- the newest run waits until the first is approved or rejected.

What to do: **reject the older runs and approve only the newest.** The newest tag
contains everything in the older ones.

What protects you, and what does not:

| Part | If an older run is approved after a newer one |
|---|---|
| Infrastructure | Refused. The job checks that `main` has no newer infrastructure. |
| Frontend | **Not protected.** The older build replaces the newer one on prod. |
| Theme | **Not protected.** The older theme replaces the newer one. |

To avoid the pile-up, merge PRs that cut a release one at a time and let each
finish, or accept that only the last run gets approved.

## Running a piece by hand

Each of these can be started from the Actions tab (`workflow_dispatch`):

| Workflow | Use |
|---|---|
| `deploy-frontend.yml` | Deploy any tag or branch of the frontend to dev or prod. An older tag is a rollback. |
| `deploy-theme.yml` | Same for the WordPress theme. |
| `configure-instance.yml` | Apply the server settings again. |
| `infra-deploy.yml` | `cdk deploy` both stacks from `main` without cutting a release. |

## A prod deploy failed with "Artifact not found"

The build a prod deploy uses is kept for 7 days. If the `prod` approval comes
later than that, "Deploy frontend to prod" (and "Deploy theme to prod") fail
with `Artifact not found`. This happened to v0.44.0 on 2026-12-12, when builds
were kept for only one day (#475).

**Re-running the release run does not help:** the release job sees that the tag
already exists and skips every deploy.

Deploy by hand instead, from the Actions tab:

1. Run `deploy-frontend.yml` with environment `prod`. It builds again from
   `main`, shows the latest release tag as the version, and waits for the
   `prod` approval.
2. If the release changed the theme, run `deploy-theme.yml` with environment
   `prod` as well.
3. Check the site.

## Where each part is defined

| File | Holds |
|---|---|
| `.github/workflows/release.yml` | The ten jobs and their order. |
| `rae004/.github` -> `.github/workflows/release.yml` | The version rule and the tagging (shared across repositories). |
| `.github/workflows/deploy-frontend.yml` | Frontend build and upload. |
| `.github/workflows/deploy-theme.yml` | Theme deploy through SSM. |
| `.github/workflows/configure-instance.yml` | Server settings through SSM. |
| `.github/workflows/infra-deploy-stack.yml` | `cdk deploy` of one stack, with the remove/replace block. |
| `.github/workflows/preview.yml` | Release candidates on dev from pull requests. |
