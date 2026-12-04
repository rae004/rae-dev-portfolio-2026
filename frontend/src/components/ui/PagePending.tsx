/**
 * Shown in the page area while a page's own code is still arriving, so the
 * visitor never looks at an empty frame under the nav bar.
 */
const PagePending = () => (
  <div className='container mx-auto px-4 py-8'>
    <div className='flex justify-center items-center min-h-64' role='status'>
      <span className='loading loading-spinner loading-lg' aria-hidden='true'></span>
      <span className='sr-only'>Loading page</span>
    </div>
  </div>
)

export default PagePending
