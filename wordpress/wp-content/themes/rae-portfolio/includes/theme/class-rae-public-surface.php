<?php
/**
 * Public Surface
 *
 * Limits what an anonymous visitor can read from WordPress to what the React
 * frontend uses.
 *
 * WordPress core publishes much more than this site needs. Its media endpoint
 * (`/wp/v2/media`) lists and searches every uploaded file, and an upload that
 * is not attached to a post counts as public, so the photos of a photo
 * collection that is still a draft could be found before it was published.
 * Each upload also has its own page (`/?attachment_id=<id>`).
 *
 * Anonymous REST requests therefore see only the routes in PUBLIC_ROUTES and
 * PUBLIC_EXACT;
 * every other route answers 404 as if it did not exist. A NEW PUBLIC ENDPOINT
 * MUST BE ADDED TO PUBLIC_ROUTES. Signed-in requests are left alone, so wp-admin
 * keeps working.
 *
 * @package RAE_Portfolio
 * @since 1.13.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_PUBLIC_SURFACE_STANDALONE' ) ) {
	exit;
}

/**
 * Public Surface
 *
 * @package RAE_Portfolio
 * @since 1.13.0
 */
class RAE_Public_Surface {

	/**
	 * Routes an anonymous request may see by exact pattern only: the two
	 * indexes (they list only the routes left after filtering) and blog
	 * posts, without their revisions and autosaves.
	 */
	const PUBLIC_EXACT = array(
		'/',
		'/wp/v2',
		'/wp/v2/posts',
		'/wp/v2/posts/(?P<id>[\d]+)',
	);

	/**
	 * The REST route bases an anonymous request may see: the base itself and
	 * everything under it (`/wp/v2/resume`, `/wp/v2/resume/(?P<id>\d+)`).
	 * `/wp/v2/media-projects` does not open `/wp/v2/media`.
	 */
	const PUBLIC_ROUTES = array(
		'/wp/v2/resume',
		'/wp/v2/skills',
		'/wp/v2/software-projects',
		'/wp/v2/media-projects',
		'/wp/v2/photo-collections',
		'/wp/v2/social-links',
		'/wp/v2/recaptcha',
	);

	/**
	 * Hook into WordPress.
	 */
	public function __construct() {
		add_filter( 'rest_endpoints', array( $this, 'limit_rest_endpoints' ) );
		// Before redirect_canonical (priority 10).
		add_action( 'template_redirect', array( $this, 'hide_attachment_pages' ), 1 );
	}

	/**
	 * Remove every route an anonymous request has no use for.
	 *
	 * @param array $endpoints Registered routes, keyed by route pattern.
	 *
	 * @return array
	 */
	public function limit_rest_endpoints( $endpoints ) {
		return self::filter_endpoints( (array) $endpoints, is_user_logged_in() );
	}

	/**
	 * Keep only the public routes unless the request is signed in.
	 *
	 * @param array $endpoints Registered routes, keyed by route pattern.
	 * @param bool  $logged_in Whether the current request is signed in.
	 *
	 * @return array
	 */
	public static function filter_endpoints( array $endpoints, bool $logged_in ): array {
		if ( $logged_in ) {
			return $endpoints;
		}

		foreach ( array_keys( $endpoints ) as $route ) {
			if ( ! self::is_public_route( (string) $route ) ) {
				unset( $endpoints[ $route ] );
			}
		}

		return $endpoints;
	}

	/**
	 * Whether a route pattern is one an anonymous request may see.
	 *
	 * @param string $route Route pattern, as registered.
	 *
	 * @return bool
	 */
	public static function is_public_route( string $route ): bool {
		if ( in_array( $route, self::PUBLIC_EXACT, true ) ) {
			return true;
		}

		foreach ( self::PUBLIC_ROUTES as $base ) {
			if ( $route === $base || str_starts_with( $route, $base . '/' ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Answer an upload's own page with a 404 for anonymous visitors, and never
	 * redirect a "not found" to a guessed address.
	 *
	 * WordPress tries to be helpful on a 404: `/?p=<id of an upload>` is
	 * redirected to that upload's address, which holds its file name. The
	 * site is headless, so nobody needs the guess.
	 */
	public function hide_attachment_pages(): void {
		if ( is_user_logged_in() ) {
			return;
		}

		if ( is_attachment() ) {
			global $wp_query;
			$wp_query->set_404();
			status_header( 404 );
			nocache_headers();
		}

		if ( is_404() ) {
			remove_action( 'template_redirect', 'redirect_canonical' );
		}
	}
}
