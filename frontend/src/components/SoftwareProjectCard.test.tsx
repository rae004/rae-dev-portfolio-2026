import { fireEvent, render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'
import SoftwareProjectCard from './SoftwareProjectCard'
import type { SoftwareProject, SkillItem } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    children,
    className,
  }: {
    to: string
    params?: Record<string, string>
    children: ReactNode
    className?: string
  }) => {
    let href = to
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        href = href.replace(`$${k}`, v)
      })
    }
    return (
      <a href={href} className={className}>
        {children}
      </a>
    )
  },
}))

const makeSkill = (overrides: Partial<SkillItem> = {}): SkillItem =>
  ({
    id: 1,
    skills_type: 'Languages & Frameworks',
    skills_value: 'TypeScript',
    skills_weight: 5,
    title: { rendered: 'TypeScript' },
    content: { rendered: '', protected: false },
    excerpt: { rendered: '', protected: false },
    ...overrides,
  }) as SkillItem

const makeProject = (overrides: Partial<SoftwareProject> = {}): SoftwareProject =>
  ({
    id: 11,
    slug: 'my-project',
    title: { rendered: 'My Project' },
    content: { rendered: '<p>Long content</p>', protected: false },
    excerpt: { rendered: '<p>Short excerpt</p>', protected: false },
    related_skills: [],
    tech_categories: [],
    ...overrides,
  }) as unknown as SoftwareProject

describe('SoftwareProjectCard', () => {
  it('renders title as a route link and "View Details" CTA in summary layout', () => {
    render(<SoftwareProjectCard project={makeProject()} />)
    const titleLink = screen.getByRole('link', { name: 'My Project' })
    expect(titleLink).toHaveAttribute('href', '/projects/my-project')
    expect(screen.getByRole('link', { name: 'View Details' })).toHaveAttribute(
      'href',
      '/projects/my-project'
    )
  })

  it('shows the project state badge when set', () => {
    render(<SoftwareProjectCard project={makeProject({ project_state: 'Ongoing' })} />)
    expect(screen.getByText('Ongoing')).toHaveClass('badge-warning')
  })

  it('renders the release date as "Mon YYYY" badge when provided', () => {
    render(<SoftwareProjectCard project={makeProject({ project_release_date: '2025-03-15' })} />)
    expect(screen.getByText('Mar 2025')).toBeInTheDocument()
  })

  it('renders filtered tech skills (filtered by tech_categories)', () => {
    const project = makeProject({
      related_skills: [
        makeSkill({ id: 1, skills_value: 'TypeScript', skills_type: 'Languages & Frameworks' }),
        makeSkill({ id: 2, skills_value: 'AWS', skills_type: 'Cloud & DevOps' }),
        makeSkill({ id: 3, skills_value: 'Empathy', skills_type: 'Soft Skills' }),
      ],
      tech_categories: ['Languages & Frameworks', 'Cloud & DevOps'],
    })
    render(<SoftwareProjectCard project={project} />)
    expect(screen.getByText('TypeScript')).toBeInTheDocument()
    expect(screen.getByText('AWS')).toBeInTheDocument()
    expect(screen.queryByText('Empathy')).not.toBeInTheDocument()
  })

  it('hides skills entirely when no tech_categories are configured', () => {
    const project = makeProject({
      related_skills: [makeSkill({ id: 1, skills_value: 'TypeScript' })],
      tech_categories: [],
    })
    render(<SoftwareProjectCard project={project} />)
    expect(screen.queryByText('Technologies:')).not.toBeInTheDocument()
  })

  it.each(['summary', 'detailed'] as const)(
    'does not show Demo or Code link lines in %s layout',
    layout => {
      const project = makeProject({
        project_demo_link: 'https://demo.example.com/path',
        project_repo_link: 'https://github.com/org/repo',
      })
      render(<SoftwareProjectCard project={project} layout={layout} />)
      expect(screen.queryByText(/Demo:/)).not.toBeInTheDocument()
      expect(screen.queryByText(/Code:/)).not.toBeInTheDocument()
      expect(screen.queryByText('demo.example.com', { exact: false })).not.toBeInTheDocument()
      expect(screen.queryByText('github.com', { exact: false })).not.toBeInTheDocument()
    }
  )

  it('leaves the Live Demo link to the page header in detailed layout', () => {
    const project = makeProject({
      project_demo_link: 'https://demo.example.com',
    })
    render(<SoftwareProjectCard project={project} layout='detailed' />)
    expect(screen.queryByRole('link', { name: /Live Demo/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Demo:/)).not.toBeInTheDocument()
  })

  it('leaves the repo link to the page header in detailed layout', () => {
    const project = makeProject({
      project_repo_link: 'https://github.com/org/repo',
    })
    render(<SoftwareProjectCard project={project} layout='detailed' />)
    expect(screen.queryByText(/Code:/)).not.toBeInTheDocument()
  })

  it('shows the featured image above the description in detailed layout', () => {
    const project = makeProject({ featured_image_url: 'https://media.example.com/shot.png' })
    render(<SoftwareProjectCard project={project} layout='detailed' />)
    const image = screen.getByRole('img', { name: 'My Project screenshot' })
    expect(image).toHaveAttribute('src', 'https://media.example.com/shot.png')
    const description = screen.getByText('Long content')
    expect(
      image.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it("sets the screenshot's size so the page holds its space before it loads", () => {
    const project = makeProject({
      featured_image_url: 'https://media.example.com/shot.png',
      featured_image_width: 1200,
      featured_image_height: 800,
    })
    render(<SoftwareProjectCard project={project} layout='detailed' />)
    const image = screen.getByRole('img', { name: 'My Project screenshot' })
    expect(image).toHaveAttribute('width', '1200')
    expect(image).toHaveAttribute('height', '800')
  })

  it('starts a fresh image element when the card shows a different project', () => {
    const first = makeProject({ id: 1, featured_image_url: 'https://media.example.com/a.png' })
    const { rerender } = render(<SoftwareProjectCard project={first} layout='detailed' />)
    const previous = screen.getByRole('img', { name: 'My Project screenshot' })

    const second = makeProject({ id: 2, featured_image_url: 'https://media.example.com/b.png' })
    rerender(<SoftwareProjectCard project={second} layout='detailed' />)

    const next = screen.getByRole('img', { name: 'My Project screenshot' })
    expect(next).not.toBe(previous)
    expect(next).toHaveAttribute('src', 'https://media.example.com/b.png')
  })

  it('hands the clicked featured image button to the page, which owns the lightbox', () => {
    const project = makeProject({ featured_image_url: 'https://media.example.com/shot.png' })
    const onFeaturedImageClick = vi.fn()
    render(
      <SoftwareProjectCard
        project={project}
        layout='detailed'
        onFeaturedImageClick={onFeaturedImageClick}
      />
    )

    const button = screen.getByRole('button', { name: /View the My Project screenshot/ })
    fireEvent.click(button)

    expect(onFeaturedImageClick).toHaveBeenCalledWith(button)
    // The card opens nothing itself.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows no image in detailed layout when the project has none', () => {
    render(<SoftwareProjectCard project={makeProject()} layout='detailed' />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('does not show the featured image in summary layout', () => {
    const project = makeProject({ featured_image_url: 'https://media.example.com/shot.png' })
    render(<SoftwareProjectCard project={project} />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('renders no heading in detailed layout, where the page supplies the title', () => {
    render(<SoftwareProjectCard project={makeProject()} layout='detailed' />)
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
  })

  it('lets the summary wrapper and description grow so the footer sits at the bottom', () => {
    const { container } = render(<SoftwareProjectCard project={makeProject()} />)
    expect(container.querySelector('.card-body > div')).toHaveClass('flex-1')
    expect(screen.getByText('Short excerpt').parentElement).toHaveClass('flex-1')
  })

  it('does not stretch the detailed layout', () => {
    const { container } = render(<SoftwareProjectCard project={makeProject()} layout='detailed' />)
    expect(container.firstElementChild?.firstElementChild).not.toHaveClass('flex-1')
    expect(screen.getByText('Long content').parentElement).not.toHaveClass('flex-1')
  })

  it('renders summary technology badges so long names wrap inside them', () => {
    render(
      <SoftwareProjectCard
        project={makeProject({
          related_skills: [makeSkill({ skills_value: 'Amazon Bedrock AgentCore' })],
          tech_categories: ['Languages & Frameworks'],
        })}
      />
    )
    expect(screen.getByText('Amazon Bedrock AgentCore')).toHaveClass('badge-grow')
  })
})
