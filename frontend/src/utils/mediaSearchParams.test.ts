import { describe, it, expect } from 'vitest'
import { parseMediaSearch, sameMediaSearch, toMediaSearch } from './mediaSearchParams'
import { EMPTY_MEDIA_FILTERS } from './mediaProjectUtils'

describe('parseMediaSearch', () => {
  it('returns empty filters for a URL with no search', () => {
    expect(parseMediaSearch({})).toEqual(EMPTY_MEDIA_FILTERS)
  })

  it('reads each filter from its parameter', () => {
    expect(
      parseMediaSearch({
        q: 'dixon',
        artist: 'Anthony Hamilton',
        genre: 'Rock',
        label: 'Atlantic',
        studio: 'Fidelitorium Recordings',
      })
    ).toEqual({
      search: 'dixon',
      artist: 'Anthony Hamilton',
      genre: 'Rock',
      recordLabel: 'Atlantic',
      studio: 'Fidelitorium Recordings',
    })
  })

  it('turns values the router parsed as numbers or booleans back into text', () => {
    expect(parseMediaSearch({ q: 2009, artist: true }).search).toBe('2009')
    expect(parseMediaSearch({ q: 2009, artist: true }).artist).toBe('true')
  })

  it('trims values and treats blank ones as not set', () => {
    expect(parseMediaSearch({ q: '  live  ', genre: '   ' })).toEqual({
      ...EMPTY_MEDIA_FILTERS,
      search: 'live',
    })
  })

  it('ignores unknown parameters and values that are not text', () => {
    expect(
      parseMediaSearch({ projectType: 'Music', q: ['a', 'b'], artist: { name: 'x' }, genre: null })
    ).toEqual(EMPTY_MEDIA_FILTERS)
  })
})

describe('toMediaSearch', () => {
  it('writes nothing for empty filters, so the URL is plain /media', () => {
    expect(toMediaSearch(EMPTY_MEDIA_FILTERS)).toEqual({})
    expect(toMediaSearch({ ...EMPTY_MEDIA_FILTERS, search: '   ' })).toEqual({})
  })

  it('writes only the filters that are set, under their URL names', () => {
    expect(
      toMediaSearch({ ...EMPTY_MEDIA_FILTERS, search: ' dixon ', recordLabel: 'Atlantic' })
    ).toEqual({ q: 'dixon', label: 'Atlantic' })
  })

  it('round-trips through parseMediaSearch', () => {
    const filters = {
      search: 'the arrow',
      artist: 'Jeffrey Dean Foster',
      genre: 'Folk Rock',
      recordLabel: 'Angel Skull Records',
      studio: 'Fidelitorium Recordings',
    }
    expect(parseMediaSearch({ ...toMediaSearch(filters) })).toEqual(filters)
  })
})

describe('sameMediaSearch', () => {
  it('treats filters that differ only in surrounding spaces as the same URL', () => {
    expect(
      sameMediaSearch(
        { ...EMPTY_MEDIA_FILTERS, search: 'don ' },
        { ...EMPTY_MEDIA_FILTERS, search: 'don' }
      )
    ).toBe(true)
  })

  it('tells different filters apart', () => {
    expect(sameMediaSearch({ ...EMPTY_MEDIA_FILTERS, genre: 'Rock' }, EMPTY_MEDIA_FILTERS)).toBe(
      false
    )
  })
})
