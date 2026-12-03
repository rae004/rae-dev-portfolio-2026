import React, { useRef } from 'react'
import type { MusicProject, AudioPostProject, MediaProject, SkillItem } from '../types/wordpress'
import MediaProjectCard from './MediaProjectCard'

interface MediaProjectTabsProps {
  musicProjects: MusicProject[]
  audioPostProjects: AudioPostProject[]
  uncategorizedProjects: MediaProject[]
  allSkills?: SkillItem[]
  activeTab: 'music' | 'audioPost' | 'all'
  onTabChange: (tab: 'music' | 'audioPost' | 'all') => void
  isLoading?: boolean
}

type TabKey = MediaProjectTabsProps['activeTab']

const PANEL_ID = 'media-tabpanel'

// The full label is the accessible name; the short one is only shown on small screens.
const TABS: { key: TabKey; label: string; shortLabel: string; badge: string }[] = [
  { key: 'all', label: 'All Projects', shortLabel: 'All', badge: 'badge-neutral' },
  { key: 'music', label: 'Music Projects', shortLabel: 'Music', badge: 'badge-primary' },
  {
    key: 'audioPost',
    label: 'Audio Post Production',
    shortLabel: 'Audio Post',
    badge: 'badge-secondary',
  },
]

const MediaProjectTabs: React.FC<MediaProjectTabsProps> = ({
  musicProjects,
  audioPostProjects,
  uncategorizedProjects,
  allSkills = [],
  activeTab,
  onTabChange,
  isLoading = false,
}) => {
  const totalProjects =
    musicProjects.length + audioPostProjects.length + uncategorizedProjects.length

  const counts: Record<TabKey, number> = {
    all: totalProjects,
    music: musicProjects.length,
    audioPost: audioPostProjects.length,
  }

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  // Arrow keys, Home and End move between tabs and select the one they land on.
  const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
    let next: number
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = TABS.length - 1
    else return
    event.preventDefault()
    onTabChange(TABS[next].key)
    tabRefs.current[next]?.focus()
  }

  const renderProjects = (projects: MediaProject[], emptyMessage: string) => {
    if (isLoading) {
      return (
        <div className='flex justify-center items-center py-8'>
          <span className='loading loading-spinner loading-lg'></span>
          <span className='ml-3'>Loading projects...</span>
        </div>
      )
    }

    if (projects.length === 0) {
      return (
        <div className='text-center py-8'>
          <p className='text-base-content/80'>{emptyMessage}</p>
        </div>
      )
    }

    return (
      <div className='space-y-8'>
        {projects.map(project => (
          <MediaProjectCard
            key={project.id}
            project={project}
            allSkills={allSkills}
            layout='summary'
            showSkills={true}
            maxSkillsPreview={4}
          />
        ))}
      </div>
    )
  }

  return (
    <div className='w-full'>
      {/* Tab Navigation. Scrolls sideways instead of wrapping when it does not fit. */}
      <div
        role='tablist'
        aria-label='Filter media projects'
        className='tabs tabs-bordered mb-6 flex flex-nowrap md:grid overflow-x-auto overflow-y-hidden'
      >
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type='button'
              role='tab'
              id={`media-tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={PANEL_ID}
              tabIndex={selected ? 0 : -1}
              ref={el => {
                tabRefs.current[index] = el
              }}
              onClick={() => onTabChange(tab.key)}
              onKeyDown={event => handleKeyDown(event, index)}
              className={`tab shrink-0 whitespace-nowrap max-[359px]:px-2 md:tab-lg ${selected ? 'tab-active' : ''}`}
            >
              <span className='sr-only md:not-sr-only'>{tab.label}</span>
              <span aria-hidden='true' className='md:hidden'>
                {tab.shortLabel}
              </span>
              <span className={`ml-2 max-[359px]:ml-1 badge badge-sm ${tab.badge}`}>
                {counts[tab.key]}
              </span>
            </button>
          )
        })}
      </div>

      {/* Tab Content */}
      <div
        role='tabpanel'
        id={PANEL_ID}
        aria-labelledby={`media-tab-${activeTab}`}
        className='min-h-[400px]'
      >
        {activeTab === 'all' && (
          <div className='space-y-8'>
            {/* Show all projects mixed together, already sorted by their respective release dates */}
            {renderProjects(
              [...musicProjects, ...audioPostProjects, ...uncategorizedProjects],
              'No projects found. Create some media projects in WordPress to get started.'
            )}
          </div>
        )}

        {activeTab === 'music' && (
          <div>
            <div className='mb-4'>
              <h3 className='text-lg font-semibold text-base-content/80'>
                Music Projects ({musicProjects.length})
              </h3>
              <p className='text-sm text-base-content/80'>
                Artist collaborations, album work, and studio projects
              </p>
            </div>
            {renderProjects(
              musicProjects,
              'No music projects found. Add some music projects in WordPress.'
            )}
          </div>
        )}

        {activeTab === 'audioPost' && (
          <div>
            <div className='mb-4'>
              <h3 className='text-lg font-semibold text-base-content/80'>
                Audio Post Production ({audioPostProjects.length})
              </h3>
              <p className='text-sm text-base-content/80'>
                Film, TV, podcast, and documentary audio work
              </p>
            </div>
            {renderProjects(
              audioPostProjects,
              'No audio post production projects found. Add some audio projects in WordPress.'
            )}
          </div>
        )}

        {/* Show uncategorized projects on the type tabs. The All tab already
            lists them above, so repeating them here would duplicate them. */}
        {activeTab !== 'all' && uncategorizedProjects.length > 0 && (
          <div className='mt-8'>
            <div className='divider'>
              <span className='text-base-content/80'>Uncategorized Projects</span>
            </div>
            <div className='space-y-8'>
              {uncategorizedProjects.map(project => (
                <MediaProjectCard
                  key={project.id}
                  project={project}
                  allSkills={allSkills}
                  layout='summary'
                  showSkills={true}
                  maxSkillsPreview={4}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default MediaProjectTabs
