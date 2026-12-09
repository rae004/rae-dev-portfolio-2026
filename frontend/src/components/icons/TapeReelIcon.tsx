interface TapeReelIconProps {
  className?: string
}

/**
 * Top-down analog tape reel: aluminium flange, brown tape, pink hub.
 * The same drawing as public/favicon.svg; keep the two in step.
 * Decorative, so it is hidden from assistive technology.
 */
export const TapeReelIcon = ({ className = 'w-7 h-7' }: TapeReelIconProps) => (
  <svg
    xmlns='http://www.w3.org/2000/svg'
    viewBox='0 0 64 64'
    className={`shrink-0 ${className}`}
    aria-hidden='true'
    focusable='false'
  >
    <circle cx='32' cy='32' r='31.5' fill='#d9dce6' />
    <circle cx='32' cy='32' r='30' fill='none' stroke='#a9adbd' strokeWidth='1.5' />
    <path
      d='M22.89 19.46L17.60 12.18A24.5 24.5 0 0 1 46.40 12.18L41.11 19.46A15.5 15.5 0 0 0 22.89 19.46ZM47.42 30.38L56.37 29.44A24.5 24.5 0 0 1 41.97 54.38L38.30 46.16A15.5 15.5 0 0 0 47.42 30.38ZM25.70 46.16L22.03 54.38A24.5 24.5 0 0 1 7.63 29.44L16.58 30.38A15.5 15.5 0 0 0 25.70 46.16Z'
      fill='#282a36'
      stroke='#282a36'
      strokeWidth='4'
      strokeLinejoin='round'
    />
    <path
      d='M22.89 19.46L19.95 15.42A20.5 20.5 0 0 1 44.05 15.42L41.11 19.46A15.5 15.5 0 0 0 22.89 19.46ZM47.42 30.38L52.39 29.86A20.5 20.5 0 0 1 40.34 50.73L38.30 46.16A15.5 15.5 0 0 0 47.42 30.38ZM25.70 46.16L23.66 50.73A20.5 20.5 0 0 1 11.61 29.86L16.58 30.38A15.5 15.5 0 0 0 25.70 46.16Z'
      fill='#7a4a3a'
      stroke='#7a4a3a'
      strokeWidth='4'
      strokeLinejoin='round'
    />
    <circle cx='32' cy='32' r='9' fill='#ff79c6' />
    <circle cx='32' cy='32' r='3.5' fill='#282a36' />
    <circle cx='32' cy='37.8' r='1.4' fill='#282a36' />
    <circle cx='26.98' cy='29.1' r='1.4' fill='#282a36' />
    <circle cx='37.02' cy='29.1' r='1.4' fill='#282a36' />
  </svg>
)
