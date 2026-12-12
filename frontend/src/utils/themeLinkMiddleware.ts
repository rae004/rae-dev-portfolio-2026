import { retainSearchParams } from '@tanstack/react-router'
import { THEME_PARAM, type ThemeSearch } from './themeLink'

// Root-route search middleware: a navigation that does not mention `theme`
// keeps the current one; setting it to undefined removes it. Kept apart from
// themeLink.ts so components that only read the parameter do not need the
// router's middleware in their tests.
export const themeSearchMiddlewares = [retainSearchParams<ThemeSearch>([THEME_PARAM])]
