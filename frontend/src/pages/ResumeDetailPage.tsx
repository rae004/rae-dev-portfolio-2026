import React from 'react'
import { useParams, useNavigate, Link } from '@tanstack/react-router'
import { useResumeItem, useResumeItems, useSkills } from '../hooks/useWordPress'
import {
  getResumeSkills,
  groupSkillsByCategory,
  sortSkillsInCategories,
} from '../utils/skillMatching'
import SkillsGroup from '../components/SkillsGroup'
import ProjectPagination from '../components/ProjectPagination'
import Breadcrumbs from '../components/Breadcrumbs'
import { decodeHtml } from '../utils/decodeHtml'
import { resumeLink, needsSlugRedirect } from '../utils/itemLinks'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useNoIndex } from '../hooks/useNoIndex'

const ResumeDetailPage: React.FC = () => {
  const { slug } = useParams({ from: '/resume/$slug' })
  const navigate = useNavigate()

  // Get the specific resume item
  const { data: resumeItem, isLoading: resumeLoading, error: resumeError } = useResumeItem(slug)

  // An old URL (numeric ID or a former slug): replace it with the current one.
  React.useEffect(() => {
    if (needsSlugRedirect(slug, resumeItem)) {
      void navigate({ ...resumeLink(resumeItem!), replace: true })
    }
  }, [slug, resumeItem, navigate])

  // Get all resume items for navigation, in the same job-date order as the
  // resume list page (current role first, then most recently ended).
  const { data: allResumeItems } = useResumeItems({
    status: 'publish',
    orderby: 'job_date',
    per_page: 100,
  })

  // Get all skills for content-based matching fallback
  const { data: allSkills } = useSkills({ per_page: 100 })
  useDocumentTitle(resumeItem ? decodeHtml(resumeItem.title.rendered) : undefined)
  useNoIndex(!resumeLoading && (!!resumeError || !resumeItem))

  if (resumeLoading) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <div className='flex justify-center items-center min-h-64'>
          <span className='loading loading-spinner loading-lg'></span>
        </div>
      </div>
    )
  }

  if (resumeError || !resumeItem) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <div className='max-w-6xl mx-auto'>
          <Breadcrumbs items={[{ label: 'Resume', to: '/resume' }, { label: 'Not found' }]} />
          <div className='alert alert-error'>
            <span>Resume item not found or could not be loaded.</span>
          </div>
          <Link to='/resume' className='btn btn-primary mt-4'>
            Back to Resume
          </Link>
        </div>
      </div>
    )
  }

  // Get skills for this resume item
  const resumeSkills = getResumeSkills(resumeItem, allSkills || [])
  const groupedSkills = sortSkillsInCategories(groupSkillsByCategory(resumeSkills))

  // Find previous and next resume items. The API already returns job-date
  // order; sorting here by publish date put newly added older roles first.
  const sortedResumes = allResumeItems || []

  // The list runs newest first, so the previous job (earlier in time) is the
  // entry after this one and the next job (later in time) is the one before.
  const currentIndex = sortedResumes.findIndex(item => item.id === resumeItem.id)
  const previousResume =
    currentIndex !== -1 && currentIndex < sortedResumes.length - 1
      ? sortedResumes[currentIndex + 1]
      : null
  const nextResume = currentIndex > 0 ? sortedResumes[currentIndex - 1] : null

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-6xl mx-auto'>
        <Breadcrumbs
          items={[
            { label: 'Resume', to: '/resume' },
            { label: decodeHtml(resumeItem.title.rendered) },
          ]}
        />

        {/* Resume Item Detail Card */}
        <div className='card bg-base-100 shadow-xl mb-8'>
          <div className='card-body'>
            <h1 className='card-title text-3xl mb-4'>{decodeHtml(resumeItem.title.rendered)}</h1>

            {/* Employment Dates */}
            {resumeItem.employment_dates?.formatted_range && (
              <div className='text-lg text-base-content/80 mb-6'>
                {resumeItem.employment_dates.formatted_range}
              </div>
            )}

            {/* Content */}
            <div
              className='prose prose-lg max-w-none mb-6'
              dangerouslySetInnerHTML={{ __html: resumeItem.content.rendered }}
            />

            {/* Related Skills */}
            {Object.keys(groupedSkills).length > 0 && (
              <div className='mt-8'>
                <h2 className='text-2xl font-bold mb-4'>Related Skills</h2>
                <SkillsGroup groupedSkills={groupedSkills} className='flex-wrap' />
              </div>
            )}
          </div>
        </div>

        {/* Navigation */}
        <ProjectPagination
          previousItem={previousResume}
          nextItem={nextResume}
          backToPath='/resume'
          backToLabel='Back to Resume'
          itemTypePath='resume'
        />
      </div>
    </div>
  )
}

export default ResumeDetailPage
