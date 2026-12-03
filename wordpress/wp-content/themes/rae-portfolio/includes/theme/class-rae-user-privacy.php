<?php
/**
 * User Privacy
 *
 * Keeps WordPress account names away from anonymous visitors.
 *
 * WordPress publishes the login name of every author in three places: the
 * REST users endpoint, author archive pages (`?author=1` redirects to
 * `/author/<login>/`) and the users sitemap. A login name is half of what a
 * password-guessing attempt needs, and this site has one account.
 *
 * Signed-in requests are left alone, so wp-admin keeps working.
 *
 * @package RAE_Portfolio
 * @since 1.12.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_USER_PRIVACY_STANDALONE' ) ) {
	exit;
}

/**
 * User Privacy
 *
 * @package RAE_Portfolio
 * @since 1.12.0
 */
class RAE_User_Privacy {

	/**
	 * Hook into WordPress.
	 */
	public function __construct() {
		add_filter( 'rest_endpoints', array( $this, 'hide_user_endpoints' ) );
		add_filter( 'wp_sitemaps_add_provider', array( $this, 'drop_users_sitemap' ), 10, 2 );
		// Before redirect_canonical (priority 10), which would send
		// `?author=1` on to `/author/<login>/`.
		add_action( 'template_redirect', array( $this, 'hide_author_archives' ), 1 );
	}

	/**
	 * Remove the users routes from the REST API for anonymous requests.
	 *
	 * @param array $endpoints Registered routes, keyed by route pattern.
	 *
	 * @return array
	 */
	public function hide_user_endpoints( $endpoints ) {
		return self::filter_endpoints( (array) $endpoints, is_user_logged_in() );
	}

	/**
	 * Drop every route under /wp/v2/users unless the request is signed in.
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
			if ( '/wp/v2/users' === $route || str_starts_with( (string) $route, '/wp/v2/users/' ) ) {
				unset( $endpoints[ $route ] );
			}
		}

		return $endpoints;
	}

	/**
	 * Leave the users provider out of the XML sitemap.
	 *
	 * @param mixed  $provider The sitemap provider.
	 * @param string $name     The provider name.
	 *
	 * @return mixed False for the users provider, the provider otherwise.
	 */
	public function drop_users_sitemap( $provider, $name ) {
		return 'users' === $name ? false : $provider;
	}

	/**
	 * Answer author archive requests from anonymous visitors with a 404.
	 */
	public function hide_author_archives(): void {
		if ( ! is_author() || is_user_logged_in() ) {
			return;
		}

		global $wp_query;
		$wp_query->set_404();
		status_header( 404 );
		nocache_headers();
	}
}
