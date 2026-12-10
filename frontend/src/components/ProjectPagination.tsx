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

// From md up the footer is a grid with an `auto` middle column for Back and two
// equal side columns. Previous is right-aligned in the left column and Next is
// left-aligned in the right one, so Back never moves and the side buttons grow
// outward with their text (capped at 20rem or their column, whichever is less).
const sideButtonClasses =
  'btn btn-outline btn-primary h-auto min-h-12 w-full min-w-0 flex-col gap-0 py-2 normal-case md:row-start-1 md:w-auto md:max-w-[min(20rem,100%)]'

const sideColumnClasses = {
  previous: 'order-1 md:col-start-1 md:justify-self-end',
  next: 'order-2 md:col-start-3 md:justify-self-start',
}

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
          aria-label={`${direction === 'previous' ? 'Previous' : 'Next'}: ${title}`}
        >
          {direction === 'previous' ? '← Previous' : 'Next →'}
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
        className={`${sideButtonClasses} ${sideColumnClasses[direction]} md:order-none`}
        title={title}
      >
        <span className='text-xs'>{direction === 'previous' ? '← Previous' : 'Next →'}</span>
        <span className='min-w-0 max-w-full break-words md:truncate'>{title}</span>
      </Link>
    )
  }

  // Phones stack Previous, Next, Back; from md up the row is Previous, Back, Next
  // with Back fixed in the middle column (a missing neighbour leaves its column
  // empty, so Back stays put on the first and last item).
  return (
    <div className='flex flex-col items-stretch gap-3 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center md:gap-6'>
      {previousItem && renderSideLink(previousItem, 'previous')}
      <Link
        to={backToPath}
        className='btn btn-primary order-3 h-auto min-h-12 w-full py-2 md:order-none md:col-start-2 md:row-start-1 md:w-auto'
      >
        {backToLabel}
      </Link>
      {nextItem && renderSideLink(nextItem, 'next')}
    </div>
  )
}

export default ProjectPagination
