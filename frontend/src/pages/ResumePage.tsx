import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useResumeItemPages, useSkills } from '../hooks/useWordPress'
import { groupSkillsByCategory, sortSkillsInCategories } from '../utils/skillMatching'
import SkillsGroup from '../components/SkillsGroup'
import ResumeItemCard from '../components/ResumeItemCard'
import Breadcrumbs from '../components/Breadcrumbs'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

// How far below the viewport the next entries start loading.
const LOAD_AHEAD = '800px'

const ResumePage: React.FC = () => {
  // Ten entries at a time, already in job-date order (current role first).
  const {
    data: resumePages,
    isLoading,
    error: resumeError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useResumeItemPages()

  const resumeItems = useMemo(() => resumePages?.pages.flat(), [resumePages])

  // Nothing could be loaded at all. A later page failing leaves the entries
  // already shown in place and is reported below them.
  const error = resumeError && !resumeItems?.length ? resumeError : null
  const laterPageFailed = !!resumeError && !error

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage()
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage])

  // Load the next entries as the end of the list approaches the viewport. The
  // button below does the same job for keyboards and for browsers without
  // IntersectionObserver.
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!sentinel || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          loadMore()
        }
      },
      { rootMargin: `0px 0px ${LOAD_AHEAD} 0px` }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [sentinel, loadMore])

  const {
    data: skills = [],
    isLoading: skillsLoading,
    error: skillsError,
  } = useSkills({
    status: 'publish',
    per_page: 100,
  })

  const groupedSkills = sortSkillsInCategories(groupSkillsByCategory(skills))

  // Each experience entry shows a row of skills, so the list waits for the
  // skills request as well. Drawing the entries first and adding their skill
  // rows afterwards made every entry grow and pushed the ones below it down.
  const experienceLoading = isLoading || (skillsLoading && !error)

  useDocumentTitle('Resume')

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-6xl mx-auto'>
        <Breadcrumbs items={[{ label: 'Resume' }]} />
        <h1 className='text-4xl font-bold mb-8'>Resume</h1>

        <div className='card bg-base-100 shadow-xl mb-8'>
          <div className='card-body'>
            <h2 className='card-title text-2xl'>Professional Experience</h2>
            <div className='divider'></div>

            {experienceLoading && (
              // As tall as the screen, so the Skills card below starts off
              // screen and the page does not jump when the list arrives.
              <div className='min-h-screen space-y-8' role='status'>
                <span className='sr-only'>Loading resume data...</span>
                {[0, 1, 2, 3].map(placeholder => (
                  <div
                    key={placeholder}
                    className='border-l-4 border-base-300 pl-6 pb-6 space-y-3'
                    aria-hidden='true'
                  >
                    <div className='skeleton h-7 w-2/3'></div>
                    <div className='skeleton h-4 w-full'></div>
                    <div className='skeleton h-4 w-full'></div>
                    <div className='skeleton h-4 w-5/6'></div>
                    <div className='skeleton h-6 w-1/2'></div>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className='alert alert-error'>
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
                <span>Error loading resume data: {error.message}</span>
              </div>
            )}

            {experienceLoading ? null : resumeItems && resumeItems.length > 0 ? (
              <div className='space-y-8'>
                {resumeItems.map(item => (
                  <ResumeItemCard
                    key={item.id}
                    resumeItem={item}
                    allSkills={skills}
                    layout='summary'
                    showSkills={true}
                    maxSkillsPreview={4}
                  />
                ))}

                {hasNextPage && !laterPageFailed && (
                  <div className='flex flex-col items-center gap-3'>
                    <div ref={setSentinel} aria-hidden='true' />
                    <button
                      type='button'
                      className='btn btn-outline'
                      onClick={loadMore}
                      disabled={isFetchingNextPage}
                    >
                      {isFetchingNextPage ? 'Loading earlier roles...' : 'Load earlier roles'}
                    </button>
                  </div>
                )}

                {/* A later page failed after earlier ones loaded: keep the list, offer a retry. */}
                {laterPageFailed && (
                  <div role='alert' className='alert alert-warning'>
                    <span>Earlier roles could not be loaded.</span>
                    <button type='button' className='btn btn-sm' onClick={() => fetchNextPage()}>
                      Try again
                    </button>
                  </div>
                )}
              </div>
            ) : resumeItems && resumeItems.length === 0 ? (
              <div className='text-center py-8'>
                <p className='text-base-content/80'>
                  No resume items found. Please add some content in WordPress.
                </p>
              </div>
            ) : null}

            {/* Fallback static content if WordPress is not available */}
            {error && (
              <div className='space-y-6 opacity-60'>
                <div>
                  <h3 className='text-xl font-semibold'>AI Platform Engineer</h3>
                  <p className='text-base-content/80'>AI Platform Engineering • Current</p>
                  <p className='mt-2'>
                    Leading generative AI governance and enablement on AWS: guardrails across 700+
                    accounts, usage tracking, and onboarding for application teams.
                  </p>
                </div>

                <div>
                  <h3 className='text-xl font-semibold'>Software Engineer</h3>
                  <p className='text-base-content/80'>Web Development • PHP & JavaScript</p>
                  <p className='mt-2'>
                    Developed e-commerce solutions using Magento, Shopify, and WordPress, building
                    custom features and integrations.
                  </p>
                </div>

                <div>
                  <h3 className='text-xl font-semibold'>Team Lead</h3>
                  <p className='text-base-content/80'>Customer Service Management</p>
                  <p className='mt-2'>
                    Led teams of customer service representatives in call center environments,
                    focusing on operational excellence and team development.
                  </p>
                </div>

                <div>
                  <h3 className='text-xl font-semibold'>Audio Engineer</h3>
                  <p className='text-base-content/80'>Music Industry</p>
                  <p className='mt-2'>
                    Recorded and mixed albums and singles for artists and labels, managed
                    world-class recording studios.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className='card bg-base-100 shadow-xl'>
          <div className='card-body'>
            <h2 className='card-title text-2xl'>Skills</h2>
            <div className='divider'></div>

            {skillsLoading && (
              <div className='flex justify-center items-center py-8'>
                <span className='loading loading-spinner loading-lg'></span>
                <span className='ml-3'>Loading skills data...</span>
              </div>
            )}

            {skillsError && (
              <div className='alert alert-warning mb-4'>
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
                    d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.5 0L4.268 19.5c-.77.833.192 2.5 1.732 2.5z'
                  />
                </svg>
                <span>Skills data unavailable, showing fallback content</span>
              </div>
            )}

            {skills.length > 0 ? (
              <SkillsGroup
                groupedSkills={groupedSkills}
                layout='grid'
                pillSize='md'
                className={'flex-wrap'}
              />
            ) : !skillsLoading && !skillsError ? (
              <div className='text-center py-8'>
                <p className='text-base-content/80'>
                  No skills found. Please add some skills in WordPress.
                </p>
              </div>
            ) : null}

            {/* Fallback static content if skills are not available */}
            {(skillsError || skills.length === 0) && !skillsLoading && (
              <div className='space-y-6 opacity-60'>
                <div>
                  <h3 className='text-lg font-semibold mb-3'>Languages & Frameworks</h3>
                  <div className='flex flex-wrap gap-2'>
                    <span className='badge badge-primary'>TypeScript</span>
                    <span className='badge badge-primary'>JavaScript</span>
                    <span className='badge badge-primary'>Python</span>
                    <span className='badge badge-primary'>PHP</span>
                    <span className='badge badge-primary'>React</span>
                  </div>
                </div>

                <div>
                  <h3 className='text-lg font-semibold mb-3'>Cloud & DevOps</h3>
                  <div className='flex flex-wrap gap-2'>
                    <span className='badge badge-secondary'>AWS</span>
                    <span className='badge badge-secondary'>CDK</span>
                    <span className='badge badge-secondary'>CI/CD</span>
                    <span className='badge badge-secondary'>Docker</span>
                    <span className='badge badge-secondary'>IaC</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ResumePage
