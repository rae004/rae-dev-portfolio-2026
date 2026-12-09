import React from 'react'
import type { MediaProject, SkillItem } from '../types/wordpress'
import MediaProjectCard from './MediaProjectCard'

interface MediaProjectListProps {
  /** The projects to show, already filtered and sorted. */
  projects: MediaProject[]
  /** How many projects there are before filtering. */
  totalCount: number
  allSkills?: SkillItem[]
  onClearFilters: () => void
}

const MediaProjectList: React.FC<MediaProjectListProps> = ({
  projects,
  totalCount,
  allSkills = [],
  onClearFilters,
}) => (
  <div className='w-full min-h-[400px]'>
    {/* Announced to screen readers each time the filters change the list. */}
    <p role='status' className='text-sm text-base-content/80 mb-6'>
      Showing {projects.length} of {totalCount} {totalCount === 1 ? 'project' : 'projects'}
    </p>

    {projects.length === 0 ? (
      <div className='text-center py-8'>
        <p className='text-base-content/80 mb-4'>No projects match these filters.</p>
        <button type='button' onClick={onClearFilters} className='btn btn-sm btn-outline'>
          Clear filters
        </button>
      </div>
    ) : (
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
    )}
  </div>
)

export default MediaProjectList
