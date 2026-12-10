<?php
/**
 * API Base Class
 * Shared functionality for all custom REST API endpoints
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */

// Prevent direct access
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * API Base Class
 *
 * Shared functionality for all custom REST API endpoints.
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */
class RAE_API_Base {

	/**
	 * Get sanitized parameters from request
	 *
	 * @param WP_REST_Request $request  The REST request object
	 * @param array           $defaults Default parameter values
	 *
	 * @return array Sanitized parameters
	 */
	protected function get_sanitized_params( $request, $defaults = array() ): array {
		return RAE_API_Params::sanitize(
			$request->get_param( 'per_page' ),
			$request->get_param( 'page' ),
			$request->get_param( 'orderby' ),
			$request->get_param( 'order' ),
			$defaults,
			$this->allowed_orderby()
		);
	}

	/**
	 * Sort fields a list request may use. Override in a controller that
	 * orders by something else.
	 *
	 * @return string[]
	 */
	protected function allowed_orderby(): array {
		return RAE_API_Params::DEFAULT_ORDERBY;
	}

	/**
	 * Format WP_Query arguments
	 *
	 * @param string $post_type The post type to query
	 * @param array  $params    Query parameters
	 *
	 * @return array Formatted WP_Query arguments
	 */
	protected function format_query_args( $post_type, $params ): array {
		return array(
			'post_type'      => $post_type,
			'post_status'    => 'publish',
			'posts_per_page' => $params['per_page'],
			'paged'          => $params['page'],
			'orderby'        => $params['orderby'],
			'order'          => strtoupper( $params['order'] ),
		);
	}

	/**
	 * Regex for the `id` part of a single-item route: a numeric ID, or a slug
	 * (lowercase letters and digits joined by single hyphens). A value made of
	 * digits only is always an ID, so a slug must contain a letter.
	 */
	const ID_OR_SLUG_PATTERN = '\d+|[a-z0-9]+(?:-[a-z0-9]+)*';

	/**
	 * Find one published post of a type by numeric ID or by slug.
	 *
	 * @param string $post_type The post type the post must have.
	 * @param string $id_or_slug A numeric ID, or a slug.
	 *
	 * @return WP_Post|null The post, or null when there is none (or it is not published).
	 */
	protected function find_published_post( string $post_type, string $id_or_slug ): ?WP_Post {
		if ( ctype_digit( $id_or_slug ) ) {
			$post = get_post( (int) $id_or_slug );
		} else {
			$found = get_posts(
				array(
					'post_type'      => $post_type,
					'post_status'    => 'publish',
					'name'           => sanitize_title( $id_or_slug ),
					'posts_per_page' => 1,
				)
			);
			if ( empty( $found ) ) {
				// A slug the post used to have. WordPress records it
				// (`_wp_old_slug`) whenever a published post's slug changes, so
				// the old URL keeps working; the frontend replaces it with the
				// current one. Only reached when no post has the slug now.
				$found = get_posts(
					array(
						'post_type'      => $post_type,
						'post_status'    => 'publish',
						'meta_key'       => '_wp_old_slug', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key
						'meta_value'     => sanitize_title( $id_or_slug ), // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value
						'posts_per_page' => 1,
						'orderby'        => 'modified',
						'order'          => 'DESC',
					)
				);
			}
			$post = $found[0] ?? null;
		}

		if ( empty( $post ) || $post_type !== $post->post_type || 'publish' !== $post->post_status ) {
			return null;
		}

		return $post;
	}

	/**
	 * Standard permission callback for public endpoints
	 */
	public function public_permission_callback(): true {
		return true;
	}
}
