import * as fs from 'fs';
import * as path from 'path';
import { APP_ROUTE_PATTERNS, buildRewriteFunctionCode, matchesAppRoute } from '../lib/app-routes';

const ROUTES_DIR = path.join(__dirname, '..', '..', 'frontend', 'src', 'routes');

/** Every `createFileRoute('<path>')` in frontend/src/routes, as a route pattern. */
function frontendRoutePatterns(): string[] {
  const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? files(full) : full.endsWith('.tsx') ? [full] : [];
    });
  const patterns = new Set<string>();
  for (const file of files(ROUTES_DIR)) {
    const match = /createFileRoute\(\s*'([^']+)'/.exec(fs.readFileSync(file, 'utf8'));
    if (!match) continue;
    const route = match[1].replace(/\/$/, '') || '/';
    patterns.add(route.replace(/\$[A-Za-z]+/g, '*'));
  }
  return [...patterns].sort();
}

describe('app route list stays in sync with frontend/src/routes', () => {
  const routes = frontendRoutePatterns();

  test('the frontend routes were found', () => {
    expect(routes.length).toBeGreaterThan(8);
  });

  test.each(routes)('route %s is covered by APP_ROUTE_PATTERNS', route => {
    const sample = route.replace(/\*/g, 'sample-id');
    if (!matchesAppRoute(sample)) {
      throw new Error(
        `The frontend has a page at "${route}" that infrastructure/lib/app-routes.ts does not list. ` +
          `Add "${route}" to APP_ROUTE_PATTERNS, otherwise a direct visit to it returns HTTP 404. ` +
          `The change needs a cdk deploy.`
      );
    }
  });

  test('every listed pattern is a real frontend page (remove stale entries)', () => {
    expect([...APP_ROUTE_PATTERNS].sort()).toEqual(routes);
  });
});

describe('matchesAppRoute', () => {
  test.each([
    ['/', true],
    ['/resume', true],
    ['/resume/', true],
    ['/resume/133', true],
    ['/resume/133/', true],
    ['/media/156', true],
    ['/projects/9', true],
    ['/photos', true],
    ['/photos/studio-years', true],
    ['/photos/studio%20years', true],
    ['/contact', true],
    ['/accessibility', true],
    ['/blocked', true],
    ['/blog', true],
    ['/RESUME', true],
    ['/Resume/133', true],
    // not pages
    ['/resume/133/extra', false],
    ['/contact/x', false],
    ['/nope', false],
    ['/resumes', false],
    ['/resume//', false],
    ['/resume//x', false],
    ['//resume', false],
    ['', false],
    ['/index.html', false],
    ['/assets/index-abc.js', false],
    ['/favicon.ico', false],
    ['/robots.txt', false],
    ['/favicon.svg', false],
    ['/resume/main.js', false],
    ['/photos/a.b', false],
    ['/media/156.json', false],
  ])('%s -> %s', (uri, expected) => {
    expect(matchesAppRoute(uri)).toBe(expected);
  });
});

describe('the generated CloudFront Function code', () => {
  const code = buildRewriteFunctionCode();
  const handler = new Function(`${code}\nreturn handler;`)() as (event: {
    request: { uri: string; method: string; headers: Record<string, unknown> };
  }) => { uri: string };
  const run = (uri: string) => handler({ request: { uri, method: 'GET', headers: {} } }).uri;

  test('stays far below the 10 KB CloudFront Functions limit and avoids network/async', () => {
    expect(Buffer.byteLength(code)).toBeLessThan(2000);
    expect(code).not.toMatch(/require|import |async|await|fetch/);
  });

  test.each([
    ['/', '/index.html'],
    ['/resume', '/index.html'],
    ['/resume/', '/index.html'],
    ['/resume/133', '/index.html'],
    ['/media/156', '/index.html'],
    ['/photos/studio-years', '/index.html'],
    ['/photos/studio%20years', '/index.html'],
    ['/projects/%E2%9C%93', '/index.html'],
    ['/RESUME', '/index.html'],
    ['/contact', '/index.html'],
    // left unchanged (the query string is never part of `uri`)
    ['/resume/133/extra', '/resume/133/extra'],
    ['/assets/index-abc.js', '/assets/index-abc.js'],
    ['/favicon.ico', '/favicon.ico'],
    ['/robots.txt', '/robots.txt'],
    ['/nope', '/nope'],
    ['/index.html', '/index.html'],
    ['/resume/%2e%2e/secret', '/resume/%2e%2e/secret'],
  ])('%s -> %s', (uri, expected) => {
    expect(run(uri)).toBe(expected);
  });

  test('only the uri is touched', () => {
    const request = { uri: '/resume', method: 'GET', headers: { host: { value: 'x' } } };
    const out = handler({ request }) as typeof request;
    expect(out.headers).toEqual({ host: { value: 'x' } });
    expect(out.method).toBe('GET');
  });
});
