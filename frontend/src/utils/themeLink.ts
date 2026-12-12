// A link can choose the theme: /projects?theme=acid opens the site in Acid.
//
// - The linked theme wins for that visit and is never saved.
// - The parameter is carried on the site's own links (themeLinkMiddleware.ts),
//   so it stays while the visitor moves around and survives a reload.
// - It ends when the visitor picks a theme in the switcher (which removes the
//   parameter) or takes it out of the address themselves.
//
// The same parameter is read before the first paint by the inline script in
// index.html; keep the name in step with it.
export const THEME_PARAM = 'theme'

export interface ThemeSearch {
  theme?: string
}

// Root-route search validation: keep `theme` only when it is text. Whether it
// names a real theme is decided where the theme list lives (ThemeSwitcher).
export function validateThemeSearch(search: Record<string, unknown>): ThemeSearch {
  const value = search[THEME_PARAM]
  return typeof value === 'string' && value !== '' ? { theme: value } : {}
}

// The theme a link asks for, or undefined when it names none or an unknown one.
export function getLinkedTheme(value: unknown, validThemes: readonly string[]): string | undefined {
  return typeof value === 'string' && validThemes.includes(value) ? value : undefined
}
