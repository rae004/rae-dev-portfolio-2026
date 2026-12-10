import React from 'react'
import { useParams, Link } from '@tanstack/react-router'
import { useMediaProject, useMediaProjects, useSkills } from '../hooks/useWordPress'
import { isMusicProject, isAudioPostProject } from '../types/wordpress'
import {
  getMediaProjectSkills,
  groupSkillsByCategory,
  sortSkillsInCategories,
} from '../utils/skillMatching'
import MediaProjectMetadata from '../components/MediaProjectMetadata'
import MediaProjectGallery from '../components/MediaProjectGallery'
import ProjectPagination from '../components/ProjectPagination'
import SkillsGroup from '../components/SkillsGroup'
import { decodeHtml } from '../utils/decodeHtml'
import { formatMediaProjectDate, sortMediaProjectsForList } from '../utils/mediaProjectUtils'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useNoIndex } from '../hooks/useNoIndex'

const MediaDetailPage: React.FC = () => {
  const { mediaId } = useParams({ from: '/media/$mediaId' })
  const id = Number(mediaId)

  // Get the specific media project
  const { data: mediaProject, isLoading: projectLoading, error: projectError } = useMediaProject(id)

  // Get all media projects for navigation
  const { data: allProjectsData, isLoading: allProjectsLoading } = useMediaProjects({
    per_page: 100,
  })

  // Get all skills for skills processing
  const { data: allSkills } = useSkills({ per_page: 100 })
  useDocumentTitle(mediaProject ? decodeHtml(mediaProject.title.rendered) : undefined)
  useNoIndex(!projectLoading && (!!projectError || !mediaProject))

  if (projectLoading) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <div className='max-w-6xl mx-auto'>
          <div className='flex justify-center items-center min-h-64'>
            <span className='loading loading-spinner loading-lg'></span>
            <span className='ml-3'>Loading project details...</span>
          </div>
        </div>
      </div>
    )
  }

  if (projectError || !mediaProject) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <div className='max-w-6xl mx-auto'>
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
            <span>Media project not found or could not be loaded.</span>
          </div>
          <Link to='/media' className='btn btn-primary mt-4'>
            Back to Media Projects
          </Link>
        </div>
      </div>
    )
  }

  // Same order as the list on /media, so Previous / Next match what the visitor browsed
  const allProjects = allProjectsData || []
  const sortedProjects = sortMediaProjectsForList(allProjects)

  // Find previous and next projects
  const currentIndex = sortedProjects.findIndex(item => item.id === mediaProject.id)
  const previousProject = currentIndex > 0 ? sortedProjects[currentIndex - 1] : null
  const nextProject =
    currentIndex < sortedProjects.length - 1 ? sortedProjects[currentIndex + 1] : null

  // Projects picked by hand in WordPress admin, in /media order, without this one
  const highlightedProjects = sortedProjects.filter(
    project => project.highlighted && project.id !== mediaProject.id
  )

  // Get project type for breadcrumb
  const getProjectTypeLabel = () => {
    if (isMusicProject(mediaProject)) return 'Music Project'
    if (isAudioPostProject(mediaProject)) return 'Audio Post Production'
    return 'Media Project'
  }

  // Process skills for this media project
  const mediaSkills = getMediaProjectSkills(mediaProject, allSkills || [])
  const groupedSkills = sortSkillsInCategories(groupSkillsByCategory(mediaSkills))

  const title = decodeHtml(mediaProject.title.rendered)
  const galleryImages = mediaProject.gallery ?? []

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-6xl mx-auto'>
        {/* Breadcrumb Navigation */}
        <div className='breadcrumbs text-sm mb-6'>
          <ul>
            <li>
              <Link to='/'>Home</Link>
            </li>
            <li>
              <Link to='/media'>Media Projects</Link>
            </li>
            <li className='font-semibold'>{getProjectTypeLabel()}</li>
            <li className='font-semibold'>{decodeHtml(mediaProject.title.rendered)}</li>
          </ul>
        </div>

        {/* Project Header */}
        <div className='mb-8'>
          <div className='flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 mb-4'>
            <div>
              <h1 className='text-4xl font-bold mb-2'>{decodeHtml(mediaProject.title.rendered)}</h1>
              <div className='flex items-center gap-2'>
                <div
                  className={`badge ${isMusicProject(mediaProject) ? 'badge-primary' : 'badge-secondary'}`}
                >
                  {isMusicProject(mediaProject) ? 'Music Project' : 'Audio Post Production'}
                </div>
                {formatMediaProjectDate(mediaProject) && (
                  <div className='badge badge-outline'>{formatMediaProjectDate(mediaProject)}</div>
                )}
              </div>
            </div>

            <ProjectPagination
              compact
              previousItem={previousProject}
              nextItem={nextProject}
              backToPath='/media'
              backToLabel='Back to Media Projects'
              itemTypePath='media'
            />
          </div>
        </div>

        <div className='grid grid-cols-1 lg:grid-cols-3 gap-8'>
          {/* Main Content Area */}
          <div className='lg:col-span-2 space-y-8'>
            {/* Album artwork / featured image */}
            {mediaProject.featured_image_url && (
              <figure className='card bg-base-100 shadow-xl overflow-hidden'>
                <img
                  key={mediaProject.id}
                  src={mediaProject.featured_image_url}
                  width={mediaProject.featured_image_width ?? undefined}
                  height={mediaProject.featured_image_height ?? undefined}
                  alt={`${title} artwork`}
                  className='w-full max-h-[32rem] object-contain bg-base-200'
                />
              </figure>
            )}

            {/* Project Content */}
            <div className='card bg-base-100 shadow-xl'>
              <div className='card-body'>
                <h2 className='card-title text-2xl'>Project Description</h2>
                <div className='divider'></div>
                <div
                  className='prose prose-lg max-w-none'
                  dangerouslySetInnerHTML={{ __html: mediaProject.content.rendered }}
                />
              </div>
            </div>

            {/* Project Gallery */}
            <MediaProjectGallery images={galleryImages} title='Project Gallery' imagesPerPage={6} />

            {/* Related Skills */}
            {Object.keys(groupedSkills).length > 0 && (
              <div className='card bg-base-100 shadow-xl'>
                <div className='card-body'>
                  <h2 className='card-title text-2xl'>Related Skills</h2>
                  <div className='divider'></div>
                  <SkillsGroup groupedSkills={groupedSkills} />
                </div>
              </div>
            )}

            {/* Highlighted Projects: two to a row, a lone last item sits in the middle */}
            {!allProjectsLoading && highlightedProjects.length > 0 && (
              <div className='card bg-base-100 shadow-xl'>
                <div className='card-body'>
                  <h2 className='card-title text-2xl'>Highlighted Projects</h2>
                  <div className='divider'></div>
                  <div className='flex flex-wrap justify-center gap-4'>
                    {highlightedProjects.map(project => {
                      // The small version, falling back to the full image
                      const thumbnailUrl =
                        project.featured_image_thumbnail_url || project.featured_image_url || null

                      return (
                        <div
                          key={project.id}
                          className='w-full sm:w-[calc(50%-0.5rem)] border-l-2 border-primary/30 pl-3'
                        >
                          <Link
                            to='/media/$mediaId'
                            params={{ mediaId: project.id.toString() }}
                            className='flex items-center gap-3 hover:bg-base-200/50 rounded p-2 transition-colors'
                          >
                            {thumbnailUrl && (
                              // The title next to it names the link, so the image is decorative.
                              <img
                                src={thumbnailUrl}
                                alt=''
                                width={128}
                                height={128}
                                loading='lazy'
                                decoding='async'
                                className='w-20 h-20 sm:w-32 sm:h-32 shrink-0 rounded-lg object-cover bg-base-200'
                              />
                            )}
                            <div className='min-w-0'>
                              <h3 className='font-medium text-sm link link-hover'>
                                {decodeHtml(project.title.rendered)}
                              </h3>
                              <p className='text-xs text-base-content/80 mt-1'>
                                {formatMediaProjectDate(project, 'short')}
                              </p>
                            </div>
                          </Link>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className='lg:col-span-1 space-y-6'>
            {/* Project Metadata */}
            <MediaProjectMetadata project={mediaProject} layout='detailed' />
          </div>
        </div>

        {/* Project Navigation */}
        <div className='mt-12'>
          <ProjectPagination
            previousItem={previousProject}
            nextItem={nextProject}
            backToPath='/media'
            backToLabel='Back to Media Projects'
            itemTypePath='media'
          />
        </div>
      </div>
    </div>
  )
}

export default MediaDetailPage
