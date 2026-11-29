// Feature flags — compile-time switches for parts of the site that exist in
// code but aren't ready for visitors. Flip a flag to true to bring the
// feature back; nothing else needs to change.
// The build environment, injected by Vite (see vite.config.ts). Anything
// that is not explicitly production counts as a development build.
const isProduction = typeof __APP_ENV__ !== 'undefined' && __APP_ENV__ === 'production'

export const FEATURES = {
  // Blog: hidden until there's content worth showing. Hides the nav links
  // and the home-page "Latest Posts" section, and redirects /blog home.
  blog: false,
  // Photos: themed photo collections at /photos. Shown locally and on the
  // dev site, where it can be reviewed against real WordPress data, and
  // hidden in production until launch: there it hides the nav and home-page
  // links and redirects /photos home. To launch, set this to `true`.
  photos: !isProduction,
} as const
