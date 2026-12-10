import React, { useState, useMemo, useEffect, useCallback } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMediaProjects, useSkills } from '../hooks/useWordPress'
import {
  EMPTY_MEDIA_FILTERS,
  filterMediaProjects,
  getMediaFilterOptions,
  resolveMediaFilters,
  sortMediaProjectsForList,
  type MediaFilterState,
} from '../utils/mediaProjectUtils'
import { parseMediaSearch, sameMediaSearch, toMediaSearch } from '../utils/mediaSearchParams'
import {
  getMediaProjectSkills,
  groupSkillsByCategory,
  sortSkillsInCategories,
} from '../utils/skillMatching'
import MediaFilterBar from '../components/MediaFilterBar'
import MediaProjectList from '../components/MediaProjectList'
import SkillsGroup from '../components/SkillsGroup'
import LoadingSpinner from '../components/ui/LoadingSpinner'
import Breadcrumbs from '../components/Breadcrumbs'
import type { SkillItem } from '../types/wordpress'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

const EnhancedMediaPage: React.FC = () => {
  // The filters live in the URL (/media?q=...&artist=...), so a reload keeps
  // them and a link can be shared.
  const urlSearch = useSearch({ from: '/media/' })
  const navigate = useNavigate({ from: '/media' })
  const urlFilters = useMemo(() => parseMediaSearch(urlSearch), [urlSearch])

  // A local copy keeps typing in the search box immediate. It follows the URL
  // whenever the URL changes to something else (Back / Forward, a new link).
  const [filters, setLocalFilters] = useState<MediaFilterState>(urlFilters)
  const [seenUrlFilters, setSeenUrlFilters] = useState(urlFilters)
  if (seenUrlFilters !== urlFilters) {
    setSeenUrlFilters(urlFilters)
    if (!sameMediaSearch(filters, urlFilters)) setLocalFilters(urlFilters)
  }

  // Replace the current history entry: no new entry per keystroke or choice.
  const setFilters = useCallback(
    (next: MediaFilterState) => {
      setLocalFilters(next)
      navigate({ search: toMediaSearch(next), replace: true, resetScroll: false })
    },
    [navigate]
  )

  // A link that arrives with filters opens the panel so they can be seen.
  const [startExpanded] = useState(() => !sameMediaSearch(urlFilters, EMPTY_MEDIA_FILTERS))

  const {
    data: projects,
    isLoading,
    error,
  } = useMediaProjects({
    per_page: 100,
    orderby: 'date',
    order: 'desc',
  })

  // Fetch all skills for processing
  const { data: allSkills } = useSkills({ per_page: 100 })

  // One list for every project, newest release first
  const sortedProjects = useMemo(() => sortMediaProjectsForList(projects ?? []), [projects])

  // Filter options come from every project, not from the filtered list
  const availableFilters = useMemo(() => getMediaFilterOptions(sortedProjects), [sortedProjects])

  // Once projects are loaded, drop select values no project has (a stale link)
  const activeFilters = useMemo(
    () => (sortedProjects.length > 0 ? resolveMediaFilters(filters, availableFilters) : filters),
    [sortedProjects, filters, availableFilters]
  )

  // ...and take them out of the URL too
  useEffect(() => {
    if (!sameMediaSearch(activeFilters, filters)) {
      navigate({ search: toMediaSearch(activeFilters), replace: true, resetScroll: false })
    }
  }, [activeFilters, filters, navigate])

  const filteredProjects = useMemo(
    () => filterMediaProjects(sortedProjects, activeFilters),
    [sortedProjects, activeFilters]
  )

  // Process dynamic skills from all media projects
  const mediaProjectSkills = useMemo(() => {
    if (!allSkills) {
      return {}
    }

    // Collect all unique skills from media projects
    const uniqueSkills = new Map<number, SkillItem>()

    sortedProjects.forEach(project => {
      const projectSkills = getMediaProjectSkills(project, allSkills)
      projectSkills.forEach(skill => {
        uniqueSkills.set(skill.id, skill)
      })
    })

    // Convert to array and group by category
    const skillsArray = Array.from(uniqueSkills.values())
    const groupedSkills = groupSkillsByCategory(skillsArray)
    return sortSkillsInCategories(groupedSkills)
  }, [sortedProjects, allSkills])

  useDocumentTitle('Media Projects')

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-6xl mx-auto'>
        <Breadcrumbs items={[{ label: 'Media' }]} />

        {/* Page Header */}
        <div className='mb-8'>
          <h1 className='text-4xl font-bold mb-4'>Media Projects</h1>
          <p className='text-lg text-base-content/80 max-w-3xl'>
            From recording and mixing albums to managing world-class studios, my journey in the
            music industry provided foundational skills in project management, attention to detail,
            and creative problem-solving.
          </p>
        </div>

        {/* Loading State */}
        {isLoading && <LoadingSpinner size='lg' message='Loading media projects...' />}

        {/* Error State */}
        {error && (
          <div className='alert alert-error mb-8'>
            <svg
              xmlns='http://www.w3.org/2000/svg'
              className='stroke-current shrink-0 h-6 w-6'
              fill='none'
              viewBox='0 0 24 24'
            >
              <path
                strokeLinecap='round'
                strokeLinejoin='round'
                strokeWidth='2'
                d='M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z'
              />
            </svg>
            <span>Error loading media projects: {error.message}</span>
          </div>
        )}

        {/* Content */}
        {!isLoading && !error && (
          <>
            {sortedProjects.length > 0 && (
              <>
                <MediaFilterBar
                  filters={activeFilters}
                  onFiltersChange={setFilters}
                  availableFilters={availableFilters}
                  defaultExpanded={startExpanded}
                />

                <MediaProjectList
                  projects={filteredProjects}
                  totalCount={sortedProjects.length}
                  allSkills={allSkills}
                  onClearFilters={() => setFilters(EMPTY_MEDIA_FILTERS)}
                />
              </>
            )}

            {/* Dynamic Skills Section */}
            {Object.keys(mediaProjectSkills).length > 0 && (
              <div className='card bg-base-100 shadow-xl mt-12'>
                <div className='card-body'>
                  <h2 className='card-title text-2xl'>Skills Developed</h2>
                  <p className='text-base-content/80 mb-4'>
                    Skills utilized across all media projects, grouped by category.
                  </p>
                  <div className='divider'></div>
                  <SkillsGroup groupedSkills={mediaProjectSkills} className={'flex-wrap'} />
                </div>
              </div>
            )}
          </>
        )}

        {/* Fallback Content for Empty State */}
        {!isLoading && !error && sortedProjects.length === 0 && (
          <div className='card bg-base-100 shadow-xl'>
            <div className='card-body text-center py-12'>
              <div className='text-6xl mb-4'>🎵</div>
              <h2 className='text-2xl font-bold mb-4'>No Media Projects Found</h2>
              <p className='text-base-content/80 mb-6'>
                It looks like there are no media projects in the system yet. Add some projects in
                WordPress to get started!
              </p>
              <div className='flex justify-center gap-4'>
                <button className='btn btn-primary' disabled>
                  Add Your First Project
                </button>
                <button className='btn btn-outline' disabled>
                  Learn More
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default EnhancedMediaPage
