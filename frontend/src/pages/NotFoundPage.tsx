import React from 'react'
import { Link } from '@tanstack/react-router'
import { FEATURES } from '../config/features'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useNoIndex } from '../hooks/useNoIndex'

/**
 * Shown for any URL that matches no route. It renders inside the root layout,
 * so the navigation bar stays above it.
 */
const NotFoundPage: React.FC = () => {
  useDocumentTitle('Page not found')
  useNoIndex()

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-4xl mx-auto'>
        <h1 className='text-4xl font-bold mb-4'>Page not found</h1>
        <p className='text-lg mb-8'>
          The page you are looking for does not exist or may have moved. Head back home or try one
          of the sections below.
        </p>

        <Link to='/' className='btn btn-primary mb-8'>
          Back to Home
        </Link>

        <nav aria-label='Main sections'>
          <ul className='flex flex-wrap gap-2'>
            <li>
              <Link to='/resume' className='btn btn-outline btn-sm'>
                Resume
              </Link>
            </li>
            <li>
              <Link to='/projects' className='btn btn-outline btn-sm'>
                Projects
              </Link>
            </li>
            <li>
              <Link to='/media' className='btn btn-outline btn-sm'>
                Media
              </Link>
            </li>
            {FEATURES.photos && (
              <li>
                <Link to='/photos' className='btn btn-outline btn-sm'>
                  Photos
                </Link>
              </li>
            )}
            <li>
              <Link to='/contact' className='btn btn-outline btn-sm'>
                Contact
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  )
}

export default NotFoundPage
