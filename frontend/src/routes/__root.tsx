import { createRootRoute } from '@tanstack/react-router'
import { RootComponent } from '../components/RootComponent'
import { validateThemeSearch } from '../utils/themeLink'
import { themeSearchMiddlewares } from '../utils/themeLinkMiddleware'

export const Route = createRootRoute({
  // ?theme=<name> opens the site in that theme and is kept on every link
  // (see utils/themeLink.ts).
  validateSearch: validateThemeSearch,
  search: { middlewares: themeSearchMiddlewares },
  component: RootComponent,
})
