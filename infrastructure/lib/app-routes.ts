/**
 * The pages of the single-page app, for the frontend CloudFront distribution.
 *
 * S3 has no object at `/resume`, so CloudFront cannot tell a real page from a
 * mistyped URL. A viewer-request function rewrites the URLs listed here to
 * `/index.html` (status 200); every other URL falls through to S3's "not
 * found", which the distribution answers with `/index.html` and status 404.
 *
 * ADD A NEW PAGE HERE. `test/app-routes.test.ts` reads `frontend/src/routes`
 * and fails when a page is missing from this list; without the entry a direct
 * visit or a refresh of that page would return 404. The change then needs a
 * `cdk deploy` (see documentation/AWS_DEPLOYMENT_GUIDE.md).
 *
 * Pattern syntax: `/`-separated segments; a `*` segment matches exactly one
 * non-empty segment (a route parameter). Matching ignores case (the router
 * does too) and one trailing slash. A parameter segment containing a dot
 * never matches, so a file such as `/resume/x.js` is not mistaken for a page.
 */
export const APP_ROUTE_PATTERNS: readonly string[] = [
  '/',
  '/resume',
  '/resume/*',
  '/projects',
  '/projects/*',
  '/media',
  '/media/*',
  '/photos',
  '/photos/*',
  '/contact',
  '/accessibility',
  '/blocked',
  '/blog',
];

/**
 * Source of the CloudFront Function (runtime `cloudfront-js-2.0`). It is the
 * only implementation of the matching: `matchesAppRoute` below runs this same
 * code, so the deployed function and the tests cannot disagree.
 */
export function buildRewriteFunctionCode(patterns: readonly string[] = APP_ROUTE_PATTERNS): string {
  return `var PATTERNS = ${JSON.stringify(patterns.map(p => p.toLowerCase()))};

function matches(uri) {
  var path = uri.length > 1 && uri.charAt(uri.length - 1) === '/' ? uri.slice(0, -1) : uri;
  var segs = path.toLowerCase().split('/');
  for (var i = 0; i < PATTERNS.length; i++) {
    var pat = PATTERNS[i].split('/');
    if (pat.length !== segs.length) continue;
    var ok = true;
    for (var j = 1; j < pat.length; j++) {
      var seg = segs[j];
      if (pat[j] === '*' ? seg === '' || seg.indexOf('.') !== -1 : pat[j] !== seg) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function handler(event) {
  var request = event.request;
  if (matches(request.uri)) {
    request.uri = '/index.html';
  }
  return request;
}
`;
}

/** True when the URL path (no query string) is a page of the app. */
export const matchesAppRoute: (path: string) => boolean = new Function(
  `${buildRewriteFunctionCode()}\nreturn matches;`
)();
