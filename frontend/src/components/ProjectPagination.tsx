import { Link } from '@tanstack/react-router'
import type { ResumeItem, MediaProject } from '../types/wordpress'
import { decodeHtml } from '../utils/decodeHtml'

type PaginationItem = ResumeItem | MediaProject

interface ProjectPaginationProps {
  previousItem: PaginationItem | null
  nextItem: PaginationItem | null
  backToPath: string
  backToLabel: string
  itemTypePath: 'resume' | 'media'
}

const sideButtonClasses =
  'btn btn-outline btn-primary h-auto min-h-12 w-full min-w-0 flex-col gap-0 py-2 normal-case md:w-auto md:max-w-xs'

const ProjectPagination = ({
  previousItem,
  nextItem,
  backToPath,
  backToLabel,
  itemTypePath,
}: ProjectPaginationProps) => {
  const getItemRoute = (item: PaginationItem) =>
    itemTypePath === 'resume'
      ? { to: '/resume/$resumeId' as const, params: { resumeId: item.id.toString() } }
      : { to: '/media/$mediaId' as const, params: { mediaId: item.id.toString() } }

  const renderSideLink = (item: PaginationItem, direction: 'previous' | 'next') => {
    const title = decodeHtml(item.title.rendered)
    return (
      <Link
        {...getItemRoute(item)}
        className={`${sideButtonClasses} ${direction === 'previous' ? 'order-1' : 'order-2'} md:order-none`}
        title={title}
      >
        <span className='text-xs opacity-70'>
          {direction === 'previous' ? '← Previous' : 'Next →'}
        </span>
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
