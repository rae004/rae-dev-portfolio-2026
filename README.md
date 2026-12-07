# Rae Dev Portfolio 2026

[![CI](https://github.com/rae004/rae-dev-portfolio-2026/actions/workflows/ci.yml/badge.svg)](https://github.com/rae004/rae-dev-portfolio-2026/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/rae004/rae-dev-portfolio-2026/branch/main/graph/badge.svg)](https://codecov.io/gh/rae004/rae-dev-portfolio-2026)
[![Release](https://github.com/rae004/rae-dev-portfolio-2026/actions/workflows/release.yml/badge.svg)](https://github.com/rae004/rae-dev-portfolio-2026/actions/workflows/release.yml)
[![Version](https://img.shields.io/github/v/release/rae004/rae-dev-portfolio-2026?color=blue&label=version)](https://github.com/rae004/rae-dev-portfolio-2026/releases)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![PHP](https://img.shields.io/badge/PHP-8.2-777BB4?logo=php&logoColor=white)](https://www.php.net/)
[![WordPress](https://img.shields.io/badge/WordPress-6.8-21759B?logo=wordpress&logoColor=white)](https://wordpress.org/)
[![Node.js](https://img.shields.io/badge/Node-22-brightgreen?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![AWS CDK](https://img.shields.io/badge/AWS%20CDK-2-FF9900?logo=amazonaws&logoColor=white)](https://aws.amazon.com/cdk/)

Portfolio site for Robert Engel, live at https://rae-dev.com. A WordPress backend holds the content, a React app shows it, and both run on AWS.

## The three parts

| Part | Folder | What it is | Read |
|---|---|---|---|
| Frontend | `frontend/` | React 19 + TypeScript single-page app (Vite, TanStack, DaisyUI) | [`documentation/frontend.md`](documentation/frontend.md) |
| API and data | `wordpress/` | WordPress with one custom theme: content types, REST API, admin screens | [`documentation/wordpress.md`](documentation/wordpress.md) |
| Infrastructure | `infrastructure/` | AWS CDK: S3 and CloudFront for the app, Lightsail and CloudFront for WordPress | [`documentation/infrastructure.md`](documentation/infrastructure.md) |

| Environment | Site | API |
|---|---|---|
| Local | http://localhost:5173 | http://localhost:8080 |
| Dev | https://dev.rae-dev.com | https://api-dev.rae-dev.com |
| Prod | https://rae-dev.com | https://api.rae-dev.com |

## Documentation

| Document | Answers |
|---|---|
| [`documentation/frontend.md`](documentation/frontend.md) | What pages exist, how data loads, themes, feature switches |
| [`documentation/wordpress.md`](documentation/wordpress.md) | What content types and endpoints exist, what the theme does |
| [`documentation/infrastructure.md`](documentation/infrastructure.md) | What runs in AWS, how a request travels, who may do what |
| [`documentation/caching.md`](documentation/caching.md) | What is cached where, for how long, and how long a change takes to show |
| [`documentation/release_flow.md`](documentation/release_flow.md) | What happens between a pull request and prod |
| [`documentation/AWS_DEPLOYMENT_GUIDE.md`](documentation/AWS_DEPLOYMENT_GUIDE.md) | How to set up a server, deploy by hand, fix a problem |

Package notes: [`frontend/README.md`](frontend/README.md) (commands, accessibility scan) and [`infrastructure/README.md`](infrastructure/README.md) (commands, configuration).

The rules for installing dependencies and writing workflows are in [`supply_chain_hardening.md`](documentation/supply_chain_hardening.md). Plans for features that have shipped are in [`documentation/archive/`](documentation/archive/); they describe intentions at the time, not the system as it is.

## Run it locally

Needs Node.js 22, pnpm (through Corepack; the version is pinned in `package.json`) and Docker.

```bash
git config core.hooksPath .githooks      # once per clone
docker-compose up -d                     # WordPress, MySQL, phpMyAdmin
cd frontend && pnpm install && pnpm dev  # the app on :5173
```

| | Address |
|---|---|
| App | http://localhost:5173 |
| WordPress admin | http://localhost:8080/wp-admin (admin / admin123456) |
| WordPress REST API | http://localhost:8080/?rest_route=/wp/v2/ |
| phpMyAdmin | http://localhost:8081 |

The local WordPress stores uploads in the **dev** media bucket.

`pnpm install` refuses a package version published less than 7 days ago; see [`supply_chain_hardening.md`](documentation/supply_chain_hardening.md).

## Shipping a change

Open a pull request with a conventional title. A `feat:`, `fix:` or `perf:` title makes the merge a release: it deploys to dev by itself and to prod after approval. Any other title merges without a release. The whole flow is in [`release_flow.md`](documentation/release_flow.md).

## Constraints worth knowing

- **DaisyUI stays on v4** (pinned at 4.12.24) and Tailwind on v3. DaisyUI v5 breaks the themes.
- **No ACF.** The theme uses WordPress's own post types and meta fields.
- **The Classic Editor** is used for every custom content type.
- **A new public REST endpoint** must be added to the theme's allow-list, and **a new page** to the CloudFront route list. Tests fail otherwise. See `wordpress.md` and `frontend.md`.
- **Never add a workflow that uses `pull_request_target`** without a security review.

## Repo settings

GitHub settings for this repo (merge options, Actions permissions, the branch ruleset) come
from the shared baseline in [`rae004/.github`](https://github.com/rae004/.github) and are
applied from there. The only part kept here is
[`.github/repo-settings.json`](.github/repo-settings.json), which lists the CI jobs that must
pass before a PR can merge.

## License

MIT. See [`LICENSE`](LICENSE).
