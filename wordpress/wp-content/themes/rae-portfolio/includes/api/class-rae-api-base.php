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
	 * Standard permission callback for public endpoints
	 */
	public function public_permission_callback(): true {
		return true;
	}
}
