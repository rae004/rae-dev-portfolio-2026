# frontend

React 19 + TypeScript + Vite 7 SPA. TanStack Router/Query/Form, Tailwind 3, DaisyUI 4.12.24. The site root is gated by `ReCaptchaGate`, which performs a single page-view verification against the WordPress reCAPTCHA endpoint and caches it for 5 minutes; sub-threshold scores route to `BlockedPage`.

What the app contains (pages, data loading, themes, feature switches) is in [`documentation/frontend.md`](../documentation/frontend.md). This file covers the package's commands and the accessibility scan.

Deploys build this package in a CI job that has no AWS credentials; a second job, which runs none of this code, uploads the built `dist/` (see `.github/workflows/deploy-frontend.yml`).

## Scripts

```bash
pnpm dev          # Vite dev server on :5173 (mode: development)
pnpm build        # tsc -b && vite build
pnpm build:local  # build with VITE_ENV unset (local API)
pnpm build:dev    # VITE_ENV=development → api-dev.rae-dev.com
pnpm build:prod   # VITE_ENV=production  → api.rae-dev.com
pnpm preview      # vite preview
pnpm lint         # eslint .
pnpm lint:fix     # eslint . --fix
pnpm format       # prettier --write .
pnpm format:check # prettier --check .
pnpm routes:generate  # tsr generate (regenerate routeTree.gen.ts)
pnpm routes:watch     # tsr watch
pnpm test:a11y        # axe-core accessibility scan (see below)
pnpm test:a11y:record # re-record the scan's API fixtures from the dev API
```

## Accessibility scan

`pnpm test:a11y` builds the app for the `local` environment, serves it with `vite preview` on port 4319, and runs axe-core (WCAG 2.0/2.1/2.2 A and AA) in headless Chrome on every page type, in every theme from `ThemeSwitcher.tsx` at 1280x900, plus one 375x812 pass. Any violation fails the run (exit 1) with the rule, route, themes, selector, HTML and, for contrast, the colours and ratio. "Incomplete" results are only summarised. CI runs it as the `Accessibility scan (axe)` job and writes the report to the job summary.

- **No network.** Every request is intercepted: WordPress REST calls (`?rest_route=`) are answered from `a11y/fixtures/*.json`, images from generated placeholders, and anything else is aborted and listed. A REST call without a fixture fails the run.
- **Chrome.** Needs Chrome at `/usr/bin/google-chrome` (GitHub runners have it), or set `CHROME_PATH`. Without a local browser, run Chromium in Docker and let the scan connect to it (the scan itself still runs on the host):

  ```bash
  docker run -d --rm --name a11y-chrome --network host --user "$(id -u):$(id -g)" \
    --entrypoint chromium-browser zenika/alpine-chrome:with-puppeteer \
    --headless --no-sandbox --disable-gpu --disable-dev-shm-usage \
    --remote-debugging-port=9222 --remote-debugging-address=127.0.0.1 about:blank
  A11Y_BROWSER_URL=http://127.0.0.1:9222 pnpm test:a11y
  docker stop a11y-chrome
  ```

- **Other settings.** `A11Y_PORT` (default 4319, never 5173), `A11Y_SKIP_BUILD=1`, `A11Y_BASE_URL` (scan a server already running), `A11Y_CONCURRENCY`. Results are also written to `a11y/results/axe-results.json` (git-ignored).
- **Fixtures.** `pnpm test:a11y:record` reads the public dev API, keeps a few items of each kind, swaps every image URL for a local placeholder and adds the hand-written states dev lacks (`a11y/handmade.mjs`: a music project with collaborators and streaming links, audio post projects, social links). Review the diff before committing; fixtures hold only what the public API returns. New page, new API call or new state: add the route in `a11y/scan.mjs` (`buildRoutes`) and any fixture it needs in `a11y/mock-api.mjs`.
- **Exclusions.** `EXCLUSIONS` in `a11y/scan.mjs` (rule + route + selector + reason) is for a known problem that cannot be fixed in the same change. It is empty; keep it that way.
- An automated scan finds roughly a third of accessibility problems. It does not replace keyboard and screen-reader checks.

## Source layout

```
src/
  App.tsx, main.tsx          # Query client + ReCaptchaGate + Router bootstrap
  config/environment.ts      # build-time env constants (no .env files)
  routes/                    # TanStack Router file routes; routeTree.gen.ts is generated
  pages/                     # Page components for each route
  components/
    ReCaptchaGate.tsx        # Site-wide reCAPTCHA gate (page_view verification + theme observer)
    SocialLinks.tsx          # Connect-with-me block, conditional on configured links
    Lightbox.tsx             # Accessible modal image viewer (media gallery + Photos)
    photos/                  # Photos pages: CollectionTile, PhotoWall, PhotoImage, Reveal
    icons/                   # Reusable SVG icon components
    ui/                      # LoadingSpinner and other shared UI primitives
    ...                      # Navigation, ThemeSwitcher, Skill/Resume/Media/Software cards
  hooks/
    useWordPress.ts          # TanStack Query hooks for all WordPress data
    useReCaptchaForm.ts      # Form-submission reCAPTCHA token helper
    useInView.ts             # One-off "has scrolled into view" (reveals)
    useElementWidth.ts       # Element width via ResizeObserver (photo wall layout)
  services/wordpress.ts      # WordPress API service layer
  utils/
    recaptcha.ts             # Script loader, theme detection, badge cleanup, executeReCaptcha
    mediaProjectUtils.ts, softwareProjectUtils.ts, skillMatching.ts, themeDebug.ts
    photoUtils.ts            # srcset, alt-text fallback, justified-row layout
  styles/
    index.css, recaptcha.css # Tailwind entry + reCAPTCHA badge theme overrides
  types/wordpress.ts         # WordPress API TypeScript types
  config/features.ts         # Feature flags (blog, photos)
  test/                      # Shared test fixtures and mocks (router, IntersectionObserver)
```

## Environment configuration

There is no `.env` file. `VITE_ENV` is read at build time and resolved in `src/config/environment.ts` to one of `local` / `development` / `production`, which selects the WordPress API base URL, reCAPTCHA enable flag, and threshold default. Per-mode builds use the `build:local` / `build:dev` / `build:prod` scripts above.

## Constraints

- DaisyUI must stay on **v4.x** (currently pinned at 4.12.24) — v5 is not API-compatible with the theme system this app uses.
- Tailwind stays on **v3.x** for the same reason.
- Run `pnpm routes:generate` after adding or moving a file in `src/routes/`. CI does not regenerate.
