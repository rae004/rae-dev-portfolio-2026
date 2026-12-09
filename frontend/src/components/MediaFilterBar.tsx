import React, { useId, useState } from 'react'
import {
  EMPTY_MEDIA_FILTERS,
  type MediaFilterOptions,
  type MediaFilterState,
} from '../utils/mediaProjectUtils'

interface MediaFilterBarProps {
  filters: MediaFilterState
  onFiltersChange: (filters: MediaFilterState) => void
  availableFilters: MediaFilterOptions
  /** Start with the filter panel open, e.g. when a link arrives with filters set. */
  defaultExpanded?: boolean
}

const SELECTS: {
  key: Exclude<keyof MediaFilterState, 'search'>
  options: keyof MediaFilterOptions
  label: string
  allLabel: string
}[] = [
  { key: 'artist', options: 'artists', label: 'Artist', allLabel: 'All Artists' },
  { key: 'genre', options: 'genres', label: 'Genre', allLabel: 'All Genres' },
  { key: 'recordLabel', options: 'recordLabels', label: 'Record Label', allLabel: 'All Labels' },
  { key: 'studio', options: 'studios', label: 'Studio', allLabel: 'All Studios' },
]

const MediaFilterBar: React.FC<MediaFilterBarProps> = ({
  filters,
  onFiltersChange,
  availableFilters,
  defaultExpanded = false,
}) => {
  // State for collapsible filter section
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)
  const panelId = useId()

  const updateFilter = (key: keyof MediaFilterState, value: string) => {
    onFiltersChange({ ...filters, [key]: value })
  }

  const clearAllFilters = () => {
    onFiltersChange(EMPTY_MEDIA_FILTERS)
  }

  const activeCount = Object.values(filters).filter(value => value.trim()).length
  const hasActiveFilters = activeCount > 0

  return (
    <div className='card bg-base-100 shadow-xl mb-6'>
      <div className='card-body'>
        {/* Header with Toggle Button */}
        <div className='flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4'>
          <div className='flex items-center gap-3'>
            <h2 className='card-title'>Filter Projects</h2>
            {hasActiveFilters && (
              <div className='badge badge-primary badge-sm'>{activeCount} active</div>
            )}
          </div>

          <div className='flex items-center gap-2'>
            {hasActiveFilters && (
              <button onClick={clearAllFilters} className='btn btn-sm btn-ghost'>
                Clear All
              </button>
            )}
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className='btn btn-sm btn-outline btn-primary'
              aria-expanded={isExpanded}
              aria-controls={panelId}
              aria-label={isExpanded ? 'Hide filters' : 'Show filters'}
            >
              <svg
                className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                fill='none'
                stroke='currentColor'
                viewBox='0 0 24 24'
              >
                <path
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  strokeWidth={2}
                  d='M19 9l-7 7-7-7'
                />
              </svg>
              {isExpanded ? 'Hide Filters' : 'Show Filters'}
            </button>
          </div>
        </div>

        {/* Collapsible Filter Content.
            Collapsed, the panel is `inert`: its controls leave the tab order
            and the accessibility tree, not just the screen. `invisible` does
            the same for a browser without `inert`. The height animates through
            the grid row (0fr to 1fr), so the open panel is as tall as its
            content at any screen width. */}
        <div
          id={panelId}
          inert={!isExpanded}
          className={`grid motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-in-out ${
            isExpanded ? 'grid-rows-[1fr] opacity-100 mt-4' : 'grid-rows-[0fr] opacity-0 invisible'
          }`}
        >
          <div className='space-y-4 min-h-0 overflow-hidden'>
            {/* Search */}
            <div className='form-control'>
              <label className='label' htmlFor='media-filter-search'>
                <span className='label-text'>Search Projects</span>
              </label>
              <input
                id='media-filter-search'
                type='text'
                placeholder='Search by title, artist, genre, studio...'
                className='input input-bordered'
                value={filters.search}
                onChange={e => updateFilter('search', e.target.value)}
              />
            </div>

            {/* One set of filters for every project */}
            <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4'>
              {SELECTS.map(select => (
                <div key={select.key} className='form-control'>
                  <label className='label' htmlFor={`media-filter-${select.key}`}>
                    <span className='label-text'>{select.label}</span>
                  </label>
                  <select
                    id={`media-filter-${select.key}`}
                    className='select select-bordered'
                    value={filters[select.key]}
                    onChange={e => updateFilter(select.key, e.target.value)}
                  >
                    <option value=''>{select.allLabel}</option>
                    {availableFilters[select.options].map(option => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default MediaFilterBar
