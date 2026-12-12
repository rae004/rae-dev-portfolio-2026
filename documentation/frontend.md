# Frontend

What the React app in `frontend/` contains. Written from the code as it was on
2026-12-07. If this file and the code disagree, the code is right and this file
needs fixing.

Commands, the accessibility scan and the source tree are in
[`frontend/README.md`](../frontend/README.md).

## What it is

A single-page app: React 19, TypeScript, Vite 7, TanStack Router, Query and
Form, Tailwind 3 and DaisyUI 4.12.24. It is built to static files and reads all
of its content from the WordPress REST API in the visitor's browser.

## Pages

Each file in `src/routes/` is a route and loads its page from `src/pages/` on
demand.

| URL | Page | Content comes from |
|---|---|---|
| `/` | `HomePage` | Turntable, newest software and media projects |
| `/resume` | `ResumePage` | Resume items, 10 at a time as the visitor scrolls; all skills |
| `/resume/<slug>` | `ResumeDetailPage` | One resume item and its skills |
| `/projects` | `ProjectsPage` | Software projects |
| `/projects/<slug>` | `SoftwareProjectDetailPage` | One software project and its gallery |
| `/media` | `EnhancedMediaPage` | Media projects in one list, newest release first, with search and Artist, Genre, Record Label and Studio filters. The filters are kept in the URL (`?q=&artist=&genre=&label=&studio=`), so a reload keeps them and a filtered list can be shared |
| `/media/<slug>` | `MediaDetailPage` | One media project, its gallery and streaming links |
| `/photos` | `PhotosPage` | One cover tile per photo collection |
| `/photos/<slug>` | `PhotoCollectionPage` | A justified wall of photos, 40 at a time, with a lightbox |
| `/contact` | `ContactPage` | Contact form and the social links |
| `/accessibility` | `AccessibilityPage` | Accessibility statement (fixed text) |
| `/blocked` | `BlockedPage` | Shown when reCAPTCHA refuses a visitor |
| `/blog` | `BlogPage` | Switched off (see Feature switches) |
| anything else | `NotFoundPage` | "Page not found", inside the normal layout |

Every page sits inside `RootComponent`: a skip link, the navigation bar, and
`<main>`.

**Breadcrumbs.** Every list page (`/resume`, `/projects`, `/media`, `/photos`)
and every detail page shows one trail from `components/Breadcrumbs.tsx`:
Home › Section › Item. It sits inside the page's width wrapper, above the
heading. A detail page whose item is missing keeps the trail
(Home › Section › Not found). Pages with no parent (home, contact,
accessibility, blocked, blog, 404) have none. Section crumbs use the
navigation bar's labels (Resume, Projects, Media, Photos). The component adds
Home itself, links every crumb but the last, marks the last with
`aria-current='page'`, and adds a schema.org `BreadcrumbList` to the head while
mounted (the last crumb has no `item`, which the format allows). A new section
or detail page passes its `items`; a new section path also goes in
`BreadcrumbPath`.

A new page must also be added to two lists, and tests fail if it is missing:

- `SPLIT_PAGES` in `src/config/routePreload.ts` (the page's code is preloaded on landing).
- `APP_ROUTE_PATTERNS` in `infrastructure/lib/app-routes.ts` (CloudFront answers 200 for it). This one needs a `cdk deploy`.

## How data loads

- `src/services/wordpress.ts` is the only place that calls WordPress. Every
  call is `GET <api host>/?rest_route=/wp/v2/<endpoint>`.
- `src/hooks/useWordPress.ts` wraps each call in a TanStack Query hook. Pages
  use the hooks, never the service.
- `src/lib/queryClient.ts`: data counts as fresh for 5 minutes and is kept for
  10. A failed call is retried 3 times, except a 404. Every cache between the
  page and WordPress is in [`caching.md`](caching.md).
- The API host is fixed at build time (`src/config/apiOrigins.ts`):

  | Build | API host |
  |---|---|
  | `pnpm dev`, `build:local` | `http://localhost:8080` |
  | `build:dev` | `https://api-dev.rae-dev.com` |
  | `build:prod` | `https://api.rae-dev.com` |

There are no `.env` files. `vite.config.ts` works out the environment from the
build script and writes it into the code as `__APP_ENV__`;
`src/config/environment.ts` turns that into the settings the app reads.

### Detail page links

A detail page is addressed by slug. Every link to one is built by `resumeLink`,
`softwareLink` or `mediaLink` in `src/utils/itemLinks.ts`
(`<Link {...mediaLink(project)}>`); never write the path by hand. A page opened
with a numeric ID or a slug the item used to have loads the item and replaces
the URL with the current slug (`needsSlugRedirect`). How slugs are made and
changed: [`wordpress.md`](wordpress.md#detail-page-urls-and-slugs).

## What makes a landing fast

The build writes three small tags or scripts into `index.html`, so the browser
starts on the page's code and data before the app itself has loaded.

```mermaid
sequenceDiagram
  participant B as Browser
  participant F as CloudFront and S3
  participant W as WordPress API
  B->>F: GET the page URL
  F-->>B: index.html
  par while the main script downloads
    B->>W: open the connection (preconnect)
    B->>F: this page's own code file (page preload)
    B->>W: first API call, on /photos pages only (early API call)
  end
  B->>F: main script
  Note over B: the app starts and shows the page
  B->>W: reCAPTCHA settings
  B->>W: the page's data, unless the early call already has it
```

- **Page preload:** `src/config/routePreload.ts`.
- **Early API call:** `src/config/earlyApi.ts`. A collection page gets the
  collection and its first 40 photos in one request.

Inside the app, the router fetches the next page's code when its link is
hovered, focused or touched.

## Themes

Thirteen DaisyUI themes in three groups (`src/components/ThemeSwitcher.tsx`):

- Dark: Black, Halloween, Forest, Dracula, Coffee
- Color: Synthwave, Cyberpunk, Retro
- Light: CMYK, Acid, Bumblebee, Corporate, LoFi

The choice is saved in the browser. With no saved choice the theme follows the
system setting: Black for dark, Corporate for light. An inline script in
`index.html` applies the theme before the first paint.

The same list of themes is in three places and they must match:
`ThemeSwitcher.tsx`, `tailwind.config.js` and `index.html`.

### A theme chosen by a link

`?theme=<name>` on any page opens the site in that theme, for example
`/projects?theme=acid` (#479).

- The linked theme wins for that visit. It is never saved: a visitor's saved
  theme is left alone, and nothing is saved for a visitor who had none.
- A name that is not in the list is ignored.
- The parameter is carried on the site's own links, so the theme stays while
  the visitor moves around and survives a reload.
- It ends when the visitor picks a theme in the switcher (the pick is saved and
  the parameter is removed from the address, without a new history entry) or
  removes the parameter themselves.

Where: `src/utils/themeLink.ts` (the rules), `src/utils/themeLinkMiddleware.ts`
and `src/routes/__root.tsx` (keeps the parameter across pages),
`ThemeSwitcher.tsx` (applies it), and the inline script in `index.html` (applies
it before the first paint). A test checks that `index.html` and the switcher
list the same themes.

Pages have no canonical link, so `/projects?theme=acid` and `/projects` are two
addresses for one page to a search engine.

## Feature switches

`src/config/features.ts`. A switch that is off hides the navigation and home
page links and sends a direct visit to `/`.

| Switch | Value | Controls |
|---|---|---|
| `photos` | on | `/photos` and its collections |
| `blog` | off | `/blog` and the home page's "Latest Posts" |

## reCAPTCHA

`ReCaptchaGate` wraps the whole app (`src/components/ReCaptchaGate.tsx`).

1. It reads the settings from WordPress (`/wp/v2/recaptcha/status`). The app is
   shown meanwhile.
2. Google's script is loaded only after the visitor first moves, touches,
   scrolls or presses a key.
3. One `page_view` check is sent to WordPress (`/wp/v2/recaptcha/verify`). The
   result is kept for 5 minutes.
4. A score under the threshold set in WordPress shows `BlockedPage`. If
   reCAPTCHA is switched off in WordPress, or fails, the visitor is let in.

The badge is redrawn in Google's light or dark style when the theme changes.

## Contact form

Mail is not sent through WordPress. The form (TanStack Form) posts to a Lambda,
which asks WordPress to check the reCAPTCHA token and then sends the mail.

```mermaid
sequenceDiagram
  participant B as Browser
  participant G as Google reCAPTCHA
  participant L as Contact Lambda
  participant W as WordPress API
  participant S as SES
  B->>G: ask for a contact_form token
  G-->>B: token
  B->>L: POST the fields and the token
  L->>W: POST /recaptcha/verify
  W->>G: check the token
  G-->>W: score
  W-->>L: pass or fail
  alt pass
    L->>S: send the mail
    L-->>B: 200, "message sent"
  else fail
    L-->>B: 403, "verification failed"
  end
```

The Lambda's URL is `contactApiUrl` in `src/config/environment.ts`: the
`ContactApiUrl` output of the CDK stack, written in by hand. Local and dev
builds both use the dev Lambda.

## Turntable

The home page's record player (`src/components/Turntable/`). The songs, their
labels and album covers are a fixed list in `songs.ts`; they do not come from
the API. Playback uses the YouTube player, which is loaded only when needed.
Covers are read from the WordPress uploads folder on the API host.

## Analytics and search engines

- **Google Analytics 4** is on for production builds only. No Google script is
  loaded in local or dev builds. One page view is sent per page shown
  (`src/hooks/usePageViewTracking.ts`).
- **`robots.txt` and `sitemap.xml`** are written by the build
  (`src/config/seoFiles.ts`). Only the production build allows indexing.
- Each page sets its own title. A detail page whose item does not exist, and
  the "Page not found" page, add `noindex`.

## Version badge

The home page footer shows the version and environment, for example
`v0.28.0 · dev`. The version is the release tag, passed in by the deploy; a
pull request preview adds `-rc.<PR>.<commit>`. `package.json` holds only `0.0.0`.

## Tests

All run in CI on every pull request.

- `pnpm test:run`: test files beside the code they test (Vitest, Testing Library, jsdom).
- `pnpm test:a11y`: axe-core on every page type and theme, against recorded API answers.
- `pnpm lint` and `pnpm build`: ESLint, Prettier and TypeScript.
