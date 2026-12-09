// Records the API fixtures the accessibility scan serves (see "Accessibility scan" in README.md).
//
//   pnpm test:a11y:record
//
// Reads the public, anonymous REST API of the dev site, keeps a few items of
// each kind, replaces every image URL with a local placeholder and adds the
// hand-made states dev lacks (see handmade.mjs). Review the diff before
// committing: fixtures must hold only what the public API returns.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handmade } from './handmade.mjs'
import { placeholderUrl } from './placeholder.mjs'

const API = process.env.A11Y_RECORD_API ?? 'https://api-dev.rae-dev.com'
const OUT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const MEDIA_HOST = /^https?:\/\/media(-dev)?\.rae-dev\.com\//
const MAX_PHOTOS = 4
const MAX_SKILLS = 5
// WordPress fields the app never reads; dropped to keep the fixtures small.
const UNUSED = new Set([
  '_links',
  'class_list',
  'guid',
  'date_gmt',
  'modified',
  'modified_gmt',
  'template',
  'meta',
  'featured_media',
  'status',
  'link',
])

// curl saves each response to a scratch file and this script reads it back, so
// nothing from the network is written to the repository without being parsed
// and cleaned first.
const scratch = mkdtempSync(join(tmpdir(), 'a11y-record-'))
let requests = 0
const get = async (route, query = '') => {
  const file = join(scratch, `${(requests += 1)}.json`)
  execFileSync(
    'curl',
    [
      '-fsS',
      '-H',
      'Accept: application/json',
      '-o',
      file,
      `${API}/?rest_route=/wp/v2${route}${query}`,
    ],
    { stdio: 'inherit' }
  )
  return JSON.parse(readFileSync(file, 'utf8'))
}

// Replaces media URLs with local placeholders, sized from the object they sit
// in (photos carry width/height), and drops the fields the app never reads.
const clean = value => {
  if (Array.isArray(value)) return value.map(clean)
  if (typeof value === 'string') {
    return value
      .replace(/https?:\/\/media(-dev)?\.rae-dev\.com\/[^\s"'<>)]+/g, placeholderUrl(640, 360))
      .replace(/https?:\/\/api(-dev)?\.rae-dev\.com\/[^\s"'<>)]*/g, 'https://example.test/')
  }
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, inner] of Object.entries(value)) {
      if (UNUSED.has(key)) continue
      if (
        key === 'url' &&
        typeof inner === 'string' &&
        MEDIA_HOST.test(inner) &&
        Number.isInteger(value.width) &&
        Number.isInteger(value.height)
      ) {
        out[key] = placeholderUrl(value.width, value.height)
      } else {
        out[key] = clean(inner)
      }
    }
    return out
  }
  return value
}

const write = async (name, data) => {
  await writeFile(join(OUT, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`)
  console.log(`wrote ${name}.json`)
}

const pick = (items, ids) => ids.map(id => items.find(item => item.id === id)).filter(Boolean)

await mkdir(OUT, { recursive: true })

const [resumeAll, softwareAll, mediaAll, skillsAll, collectionsAll] = await Promise.all([
  get('/resume', '&per_page=100'),
  get('/software-projects', '&per_page=100'),
  get('/media-projects', '&per_page=100'),
  get('/skills', '&per_page=100'),
  get('/photo-collections'),
])

// A few related skills per item are enough to show every pill layout.
const trim = item =>
  item.related_skills ? { ...item, related_skills: item.related_skills.slice(0, MAX_SKILLS) } : item
const resume = clean(resumeAll.slice(0, 2)).map(trim)
const software = clean(softwareAll.slice(0, 2)).map(trim)
const music = clean(pick(mediaAll, [156])).map(trim)

const software2 = software.map((project, index) => ({
  ...project,
  // One project with a demo and a repository link, the rest without a demo.
  project_demo_link: index === 1 ? 'https://demo.example.test/' : null,
  project_repo_link: index === 1 ? 'https://github.example.test/demo' : project.project_repo_link,
  // The same project also gets a gallery, so the scan covers it.
  gallery: index === 1 ? handmade.softwareGallery : [],
}))

const media = [...music, ...handmade.media]
const used = new Set(
  [...resume, ...software2, ...media].flatMap(item => (item.related_skills ?? []).map(s => s.id))
)
const cleanSkills = clean(skillsAll)
const skills = cleanSkills
  .filter(skill => used.has(skill.id))
  .concat(cleanSkills.filter(skill => !used.has(skill.id)).slice(0, 2))

await write('resume', resume)
await write('software-projects', software2)
await write('media-projects', media)
await write('skills', skills)
await write('social-links', handmade.socialLinks)
await write('recaptcha-status', {
  enabled: false,
  v3_configured: false,
  threshold: 0.5,
  badge_position: 'bottomright',
  site_keys: {},
})
await write('posts', [])

// Photo collections: the list, and each collection looked up by slug with its
// first page of photos, as the collection page asks for it.
const collections = []
const bySlug = {}
for (const summary of collectionsAll.slice(0, 2)) {
  // The slug comes from an API response, so it is encoded: a stray `&` in it
  // must not add query parameters.
  const [full] = await get(
    '/photo-collections',
    `&slug=${encodeURIComponent(summary.slug)}&include_photos=40`
  )
  const photos = clean(full.first_page.photos).slice(0, MAX_PHOTOS)
  const page = {
    collection_id: full.id,
    page: 1,
    per_page: 40,
    total: photos.length,
    total_pages: 1,
    photos,
  }
  const lean = { ...clean(summary), photo_count: photos.length }
  collections.push(lean)
  bySlug[full.slug] = { ...lean, first_page: page }
}
await write('photo-collections', collections)
await write('photo-collections-by-slug', bySlug)

rmSync(scratch, { recursive: true, force: true })
