// Placeholder images. Fixtures point at /__a11y/img/<width>x<height>.svg and
// the scan answers those requests with a flat grey SVG of that size, so no
// image host is ever contacted.
export const PLACEHOLDER_PREFIX = '/__a11y/img/'

export const placeholderUrl = (width, height) => `${PLACEHOLDER_PREFIX}${width}x${height}.svg`

export const placeholderSvg = (width, height) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#8a8f98"/></svg>`
