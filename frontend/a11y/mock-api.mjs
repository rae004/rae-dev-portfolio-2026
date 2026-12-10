// Answers the WordPress REST calls from the JSON fixtures in ./fixtures.
// Pure functions: no browser, no network. Used by scan.mjs, which wires them
// into request interception.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')

export const loadFixture = name => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8'))

const LISTS = {
  resume: 'resume',
  'software-projects': 'software-projects',
  'media-projects': 'media-projects',
  skills: 'skills',
  posts: 'posts',
}

const notFound = {
  status: 404,
  body: { code: 'rest_post_invalid_id', message: 'Invalid post ID.', data: { status: 404 } },
}

/**
 * @param {string} restRoute e.g. "/wp/v2/resume/133"
 * @param {URLSearchParams} params
 * @returns {{ status: number, body: unknown } | null} null when nothing is recorded for it
 */
export const answerRestRoute = (restRoute, params) => {
  const parts = restRoute.replace(/^\/wp\/v2\//, '').split('/')
  const [kind, id, sub] = parts
  if (!restRoute.startsWith('/wp/v2/')) return null

  if (kind in LISTS && parts.length === 1) {
    let items = loadFixture(LISTS[kind])
    const type = params.get('project_type')
    if (kind === 'media-projects' && type) {
      items = items.filter(item => item.project_type === type)
    }
    return { status: 200, body: items }
  }
  // A single item is asked for by numeric ID or by slug, as the real API allows.
  if (kind in LISTS && parts.length === 2 && /^(\d+|[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(id)) {
    const byId = /^\d+$/.test(id)
    const item = loadFixture(LISTS[kind]).find(entry =>
      byId ? entry.id === Number(id) : entry.slug === id
    )
    return item ? { status: 200, body: item } : notFound
  }
  if (kind === 'social-links' && parts.length === 1) {
    return { status: 200, body: loadFixture('social-links') }
  }
  if (kind === 'recaptcha' && id === 'status') {
    return { status: 200, body: loadFixture('recaptcha-status') }
  }
  if (kind === 'photo-collections' && parts.length === 1) {
    const slug = params.get('slug')
    if (!slug) return { status: 200, body: loadFixture('photo-collections') }
    const match = loadFixture('photo-collections-by-slug')[slug]
    return { status: 200, body: match ? [match] : [] }
  }
  if (kind === 'photo-collections' && sub === 'photos' && /^\d+$/.test(id)) {
    const collection = Object.values(loadFixture('photo-collections-by-slug')).find(
      entry => entry.id === Number(id)
    )
    if (!collection) return notFound
    const page = Number(params.get('page') ?? 1)
    return {
      status: 200,
      body: page === 1 ? collection.first_page : { ...collection.first_page, page, photos: [] },
    }
  }
  return null
}
