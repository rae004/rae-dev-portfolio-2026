import React, { useState } from 'react'
import { useParams, useNavigate, Link } from '@tanstack/react-router'
import { useSoftwareProject, useSoftwareProjects } from '../hooks/useWordPress'
import {
  getAllProjectSkills,
  groupSkillsByCategory,
  getProjectStateBadge,
  formatReleaseDate,
  isValidUrl,
} from '../utils/softwareProjectUtils'
import SoftwareProjectCard from '../components/SoftwareProjectCard'
import ProjectPagination from '../components/ProjectPagination'
import Breadcrumbs from '../components/Breadcrumbs'
import SkillsGroup from '../components/SkillsGroup'
import MediaProjectGallery from '../components/MediaProjectGallery'
import Lightbox, { type LightboxImage } from '../components/Lightbox'
import { decodeHtml } from '../utils/decodeHtml'
import { softwareLink, needsSlugRedirect } from '../utils/itemLinks'
import { sortSoftwareProjectsByReleaseDate } from '../utils/softwareProjectUtils'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useNoIndex } from '../hooks/useNoIndex'

const SoftwareProjectDetailPage: React.FC = () => {
  const { slug } = useParams({ from: '/projects/$slug' })
  const navigate = useNavigate()

  // Get the specific software project
  const {
    data: softwareProject,
    isLoading: projectLoading,
    error: projectError,
  } = useSoftwareProject(slug)

  // An old URL (numeric ID or a former slug): replace it with the current one.
  React.useEffect(() => {
    if (needsSlugRedirect(slug, softwareProject)) {
      void navigate({ ...softwareLink(softwareProject!), replace: true })
    }
  }, [slug, softwareProject, navigate])

  // Get all software projects for navigation
  const { data: allProjects } = useSoftwareProjects({
    per_page: 100,
    orderby: 'date',
    order: 'desc',
  })
  useDocumentTitle(softwareProject ? decodeHtml(softwareProject.title.rendered) : undefined)
  useNoIndex(!projectLoading && (!!projectError || !softwareProject))

  // One lightbox for every image on the page: the featured image, then the
  // gallery. The element that opened it gets focus back on close.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [lightboxTrigger, setLightboxTrigger] = useState<HTMLElement | null>(null)

  if (projectLoading) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <div className='flex justify-center items-center min-h-64'>
          <span className='loading loading-spinner loading-lg'></span>
          <span className='ml-3'>Loading project details...</span>
        </div>
      </div>
    )
  }

  if (projectError || !softwareProject) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <div className='max-w-6xl mx-auto'>
          <Breadcrumbs items={[{ label: 'Projects', to: '/projects' }, { label: 'Not found' }]} />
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
            <span>
              {projectError && projectError.status !== 404
                ? projectError.message
                : 'Software project not found.'}
            </span>
          </div>
          <div className='mt-6'>
            <Link to='/projects' className='btn btn-outline'>
              ← Back to Projects
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Get all skills for this project (not filtered by tech categories)
  const projectSkills = getAllProjectSkills(softwareProject)
  const groupedSkills = groupSkillsByCategory(projectSkills)
  const projectState = getProjectStateBadge(softwareProject.project_state)
  const releaseDate = formatReleaseDate(softwareProject.project_release_date)

  // The lightbox shows the featured image first, then the gallery in order
  const galleryImages = softwareProject.gallery ?? []
  const featuredImageUrl = softwareProject.featured_image_url
  const lightboxImages: LightboxImage[] = [
    ...(featuredImageUrl
      ? [
          {
            id: `featured-${softwareProject.id}`,
            url: featuredImageUrl,
            alt: `${decodeHtml(softwareProject.title.rendered)} screenshot`,
          },
        ]
      : []),
    ...galleryImages.map(image => ({
      id: image.id,
      url: image.url,
      alt: image.alt,
      caption: image.caption,
    })),
  ]
  const galleryOffset = featuredImageUrl ? 1 : 0
  const openLightbox = (index: number, opener: HTMLElement) => {
    setLightboxTrigger(opener)
    setLightboxIndex(index)
  }

  // Navigation helpers
  // Same order as the grid on /projects (release date, newest first), so
  // Previous / Next match what the visitor browsed
  const sortedProjects = allProjects ? sortSoftwareProjectsByReleaseDate(allProjects, 'desc') : []
  const currentIndex = sortedProjects.findIndex(p => p.id === softwareProject.id)
  const previousProject = currentIndex > 0 ? sortedProjects[currentIndex - 1] : null
  const nextProject =
    currentIndex !== -1 && currentIndex < sortedProjects.length - 1
      ? sortedProjects[currentIndex + 1]
      : null

  const hasDemoLink =
    !!softwareProject.project_demo_link && isValidUrl(softwareProject.project_demo_link)
  const hasRepoLink =
    !!softwareProject.project_repo_link && isValidUrl(softwareProject.project_repo_link)

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-6xl mx-auto'>
        <Breadcrumbs
          items={[
            { label: 'Projects', to: '/projects' },
            { label: decodeHtml(softwareProject.title.rendered) },
          ]}
        />

        {/* Project Header */}
        <div className='mb-8'>
          <div className='flex flex-col lg:flex-row lg:justify-between lg:items-start gap-4 mb-4'>
            <div>
              <h1 className='text-3xl lg:text-4xl font-bold mb-3'>
                {decodeHtml(softwareProject.title.rendered)}
              </h1>
              <div className='flex flex-wrap items-center gap-3'>
                {projectState && (
                  <div className={`badge ${projectState.className}`}>{projectState.text}</div>
                )}
                {releaseDate && <div className='badge badge-outline'>Released: {releaseDate}</div>}
              </div>
            </div>

            <ProjectPagination
              compact
              previousItem={previousProject}
              nextItem={nextProject}
              backToPath='/projects'
              backToLabel='Back to Projects'
              itemTypePath='software'
            />
          </div>
        </div>

        {/* Main Project Content */}
        <div className='grid lg:grid-cols-3 gap-8'>
          <div className='lg:col-span-2 space-y-8'>
            {/* Project Details Card */}
            <div className='card bg-base-100 shadow-xl'>
              <div className='card-body'>
                <SoftwareProjectCard
                  project={softwareProject}
                  layout='detailed'
                  showSkills={false} // We'll show skills separately below
                  onFeaturedImageClick={opener => openLightbox(0, opener)}
                />
              </div>
            </div>

            {/* Project Gallery: hidden when the project has no gallery images */}
            <MediaProjectGallery
              images={galleryImages}
              title='Project Gallery'
              imagesPerPage={6}
              onSelectImage={(index, opener) => openLightbox(galleryOffset + index, opener)}
            />
          </div>

          {/* Sidebar */}
          <div className='lg:col-span-1'>
            <div className='sticky top-8 space-y-6'>
              {/* External Links */}
              {(hasDemoLink || hasRepoLink) && (
                <div className='card bg-base-100 shadow-xl'>
                  <div className='card-body'>
                    <div className='flex flex-col gap-3'>
                      {hasDemoLink && (
                        <a
                          href={softwareProject.project_demo_link ?? undefined}
                          target='_blank'
                          rel='noopener noreferrer'
                          className='btn btn-primary w-full'
                        >
                          <svg
                            className='w-5 h-5 mr-2'
                            fill='none'
                            stroke='currentColor'
                            viewBox='0 0 24 24'
                          >
                            <path
                              strokeLinecap='round'
                              strokeLinejoin='round'
                              strokeWidth={2}
                              d='M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14'
                            />
                          </svg>
                          Live Demo
                        </a>
                      )}
                      {hasRepoLink && (
                        <a
                          href={softwareProject.project_repo_link ?? undefined}
                          target='_blank'
                          rel='noopener noreferrer'
                          className='btn btn-outline w-full'
                        >
                          <svg
                            className='w-5 h-5 mr-2'
                            fill='none'
                            stroke='currentColor'
                            viewBox='0 0 24 24'
                          >
                            <path
                              strokeLinecap='round'
                              strokeLinejoin='round'
                              strokeWidth={2}
                              d='M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4'
                            />
                          </svg>
                          View Code
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Related Skills: the sidebar is narrow, so categories stack */}
              {Object.keys(groupedSkills).length > 0 && (
                <div className='card bg-base-100 shadow-xl'>
                  <div className='card-body'>
                    <h2 className='card-title text-2xl mb-2'>Technologies & Skills</h2>
                    <SkillsGroup
                      groupedSkills={groupedSkills}
                      layout='grid'
                      pillSize='md'
                      className='!flex-col !items-stretch !justify-start'
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Project Navigation */}
        <div className='mt-12'>
          <ProjectPagination
            previousItem={previousProject}
            nextItem={nextProject}
            backToPath='/projects'
            backToLabel='Back to Projects'
            itemTypePath='software'
          />
        </div>
      </div>

      {lightboxIndex !== null && (
        <Lightbox
          images={lightboxImages}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          returnFocusTo={lightboxTrigger}
        />
      )}
    </div>
  )
}

export default SoftwareProjectDetailPage
