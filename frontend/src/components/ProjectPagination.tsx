import { Link } from '@tanstack/react-router'
import type { ResumeItem, MediaProject, SoftwareProject } from '../types/wordpress'
import { decodeHtml } from '../utils/decodeHtml'

type PaginationItem = ResumeItem | MediaProject | SoftwareProject

interface ProjectPaginationProps {
  previousItem: PaginationItem | null
  nextItem: PaginationItem | null
  backToPath: string
  backToLabel: string
  itemTypePath: 'resume' | 'media' | 'software'
  /** Small Previous / Next buttons only (no Back link), for the title row. */
  compact?: boolean
}

const sideButtonClasses =
  'btn btn-outline btn-primary h-auto min-h-12 w-full min-w-0 flex-col gap-0 py-2 normal-case md:w-auto md:max-w-xs'

const ProjectPagination = ({
  previousItem,
  nextItem,
  backToPath,
  backToLabel,
  itemTypePath,
  compact = false,
}: ProjectPaginationProps) => {
  const getItemRoute = (item: PaginationItem) => {
    if (itemTypePath === 'resume') {
      return { to: '/resume/$resumeId' as const, params: { resumeId: item.id.toString() } }
    }
    if (itemTypePath === 'software') {
      return { to: '/projects/$projectId' as const, params: { projectId: item.id.toString() } }
    }
    return { to: '/media/$mediaId' as const, params: { mediaId: item.id.toString() } }
  }

  if (compact) {
    if (!previousItem && !nextItem) return null
    const renderCompact = (item: PaginationItem, direction: 'previous' | 'next') => {
      const title = decodeHtml(item.title.rendered)
      return (
        <Link
          {...getItemRoute(item)}
          className='btn btn-outline btn-primary btn-sm normal-case'
          title={title}
          aria-label={`${direction === 'previous' ? 'Previous' : 'Next'} project: ${title}`}
        >
          {direction === 'previous' ? '← Prev' : 'Next →'}
        </Link>
      )
    }
    return (
      <nav aria-label='Previous and next project' className='flex shrink-0 items-center gap-2'>
        {previousItem && renderCompact(previousItem, 'previous')}
        {nextItem && renderCompact(nextItem, 'next')}
      </nav>
    )
  }

  const renderSideLink = (item: PaginationItem, direction: 'previous' | 'next') => {
    const title = decodeHtml(item.title.rendered)
    return (
      <Link
        {...getItemRoute(item)}
        className={`${sideButtonClasses} ${direction === 'previous' ? 'order-1' : 'order-2'} md:order-none`}
        title={title}
      >
        <span className='text-xs'>{direction === 'previous' ? '← Previous' : 'Next →'}</span>
        <span className='min-w-0 max-w-full break-words md:truncate'>{title}</span>
      </Link>
    )
  }

  // Phones stack Previous, Next, Back; from md up the row is Previous, Back, Next.
  return (
    <div className='flex flex-col items-stretch gap-3 md:flex-row md:items-center md:justify-center md:gap-6'>
      {previousItem && renderSideLink(previousItem, 'previous')}
      <Link
        to={backToPath}
        className='btn btn-primary order-3 h-auto min-h-12 w-full py-2 md:order-none md:w-auto'
      >
        {backToLabel}
      </Link>
      {nextItem && renderSideLink(nextItem, 'next')}
    </div>
  )
}

export default ProjectPagination
