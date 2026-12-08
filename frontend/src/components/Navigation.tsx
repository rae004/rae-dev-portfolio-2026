import React from 'react'
import { Link } from '@tanstack/react-router'
import ThemeSwitcher from './ThemeSwitcher'
import { useDropdown } from '../hooks/useDropdown'
import { FEATURES } from '../config/features'

const Navigation: React.FC = () => {
  const menu = useDropdown()

  return (
    <nav aria-label='Main' className='navbar bg-base-100 shadow-lg'>
      <div className='navbar-start'>
        <div
          ref={menu.containerRef}
          onKeyDown={menu.onKeyDown}
          onBlur={menu.onBlur}
          className={`dropdown ${menu.open ? 'dropdown-open' : ''}`}
        >
          <button
            type='button'
            ref={menu.buttonRef}
            onClick={menu.toggle}
            aria-label='Menu'
            aria-expanded={menu.open}
            aria-controls='mobile-menu'
            className='btn btn-ghost lg:hidden'
          >
            <svg
              xmlns='http://www.w3.org/2000/svg'
              aria-hidden='true'
              className='h-5 w-5'
              fill='none'
              viewBox='0 0 24 24'
              stroke='currentColor'
            >
              <path
                strokeLinecap='round'
                strokeLinejoin='round'
                strokeWidth='2'
                d='M4 6h16M4 12h8m-8 6h16'
              />
            </svg>
          </button>
          <ul
            id='mobile-menu'
            className={`menu menu-sm dropdown-content mt-3 z-[1] p-2 shadow bg-base-100 rounded-box w-52 ${
              menu.open ? '' : 'hidden'
            }`}
          >
            <li>
              <Link onClick={menu.close} to='/' className='[&.active]:font-bold'>
                Home
              </Link>
            </li>
            <li>
              <Link onClick={menu.close} to='/resume' className='[&.active]:font-bold'>
                Resume
              </Link>
            </li>
            <li>
              <Link onClick={menu.close} to='/projects' className='[&.active]:font-bold'>
                Projects
              </Link>
            </li>
            <li>
              <Link onClick={menu.close} to='/media' className='[&.active]:font-bold'>
                Media
              </Link>
            </li>
            {FEATURES.photos && (
              <li>
                <Link onClick={menu.close} to='/photos' className='[&.active]:font-bold'>
                  Photos
                </Link>
              </li>
            )}
            {FEATURES.blog && (
              <li>
                <Link onClick={menu.close} to='/blog' className='[&.active]:font-bold'>
                  Blog
                </Link>
              </li>
            )}
            <li>
              <Link onClick={menu.close} to='/contact' className='[&.active]:font-bold'>
                Contact
              </Link>
            </li>
          </ul>
        </div>
        <Link onClick={menu.close} to='/' className='btn btn-ghost text-xl'>
          Rae Dev
        </Link>
      </div>

      <div className='navbar-center hidden lg:flex'>
        <ul className='menu menu-horizontal px-1'>
          <li>
            <Link to='/' className='[&.active]:font-bold'>
              Home
            </Link>
          </li>
          <li>
            <Link to='/resume' className='[&.active]:font-bold'>
              Resume
            </Link>
          </li>
          <li>
            <Link to='/projects' className='[&.active]:font-bold'>
              Projects
            </Link>
          </li>
          <li>
            <Link to='/media' className='[&.active]:font-bold'>
              Media
            </Link>
          </li>
          {FEATURES.photos && (
            <li>
              <Link to='/photos' className='[&.active]:font-bold'>
                Photos
              </Link>
            </li>
          )}
          {FEATURES.blog && (
            <li>
              <Link to='/blog' className='[&.active]:font-bold'>
                Blog
              </Link>
            </li>
          )}
          <li>
            <Link to='/contact' className='[&.active]:font-bold'>
              Contact
            </Link>
          </li>
        </ul>
      </div>

      <div className='navbar-end'>
        <ThemeSwitcher />
      </div>
    </nav>
  )
}

export default Navigation
