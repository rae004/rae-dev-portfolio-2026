<?php
/**
 * Resume API
 * Handles REST API endpoints for resume items
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */

// Prevent direct access
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * RAE Skills API
 *
 * Provides REST API endpoints for skills.
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */
class RAE_Resume_API extends RAE_API_Base {

	/**
	 * The `orderby` value for job-date order, which is also the default:
	 * current roles first, then the role that ended most recently.
	 */
	const ORDERBY_JOB_DATE = 'job_date';

	/**
	 * Constructor
	 */
	public function __construct() {
		add_action( 'rest_api_init', array( $this, 'register_endpoints' ) );
	}

	/**
	 * Register REST API endpoints
	 */
	public function register_endpoints(): void {
		// Resume collection endpoint
		register_rest_route(
			'wp/v2',
			'/resume',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_items' ),
				'permission_callback' => array( $this, 'public_permission_callback' ),
				'args'                => array(
					'per_page' => array(
						'default'           => 10,
						'sanitize_callback' => 'absint',
					),
					'page'     => array(
						'default'           => 1,
						'sanitize_callback' => 'absint',
					),
					'orderby'  => array(
						'default'           => self::ORDERBY_JOB_DATE,
						'sanitize_callback' => 'sanitize_text_field',
					),
					'order'    => array(
						'default'           => 'desc',
						'sanitize_callback' => 'sanitize_text_field',
					),
				),
			)
		);

		// Individual resume item endpoint
		register_rest_route(
			'wp/v2',
			'/resume/(?P<id>\d+)',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_item' ),
				'permission_callback' => array( $this, 'public_permission_callback' ),
				'args'                => array(
					'id' => array(
						'validate_callback' => function ( $param ) {
							return is_numeric( $param );
						},
					),
				),
			)
		);
	}

	/**
	 * Get resume items
	 *
	 * @param WP_REST_Request $request The REST request object
	 *
	 * @return WP_Error|WP_REST_Response|WP_HTTP_Response
	 */
	public function get_items( WP_REST_Request $request ): WP_Error|WP_REST_Response|WP_HTTP_Response {
		$params = $this->get_sanitized_params( $request, array( 'orderby' => self::ORDERBY_JOB_DATE ) );

		$posts = self::ORDERBY_JOB_DATE === $params['orderby']
			? $this->get_posts_by_job_date( $params )
			: get_posts( $this->format_query_args( 'resume', $params ) );
		$data  = array();

		foreach ( $posts as $post ) {
			$data[] = $this->prepare_item( $post );
		}

		return rest_ensure_response( $data );
	}

	/**
	 * Sort fields a resume list may use: job date, plus the usual ones.
	 *
	 * @return string[]
	 */
	protected function allowed_orderby(): array {
		return array_merge( array( self::ORDERBY_JOB_DATE ), RAE_API_Params::DEFAULT_ORDERBY );
	}

	/**
	 * One page of resume posts in job-date order.
	 *
	 * The dates are post meta and a current role has no end date, so the
	 * whole list is ordered here (see RAE_Resume_Order) and the page is cut
	 * from it. Only the posts on the page are loaded in full. The list is the
	 * same on every request, which a visitor reading it a page at a time
	 * relies on: no entry is repeated or skipped between pages.
	 *
	 * @param array $params Sanitized list parameters.
	 *
	 * @return WP_Post[]
	 */
	private function get_posts_by_job_date( array $params ): array {
		$ids = get_posts(
			array(
				'post_type'      => 'resume',
				'post_status'    => 'publish',
				'posts_per_page' => -1,
				'fields'         => 'ids',
				'orderby'        => 'ID',
				'order'          => 'DESC',
			)
		);
		update_postmeta_cache( $ids );

		$entries = array();
		foreach ( $ids as $id ) {
			$entries[] = array(
				'id'      => (int) $id,
				'current' => '1' === get_post_meta( $id, '_resume_currently_employed', true )
					|| 'Present' === get_post_meta( $id, '_resume_end_date', true ),
				'start'   => (string) get_post_meta( $id, '_resume_start_date_raw', true ),
				'end'     => (string) get_post_meta( $id, '_resume_end_date_raw', true ),
			);
		}

		$ordered_ids = array_column( RAE_Resume_Order::sort( $entries ), 'id' );
		if ( 'asc' === $params['order'] ) {
			$ordered_ids = array_reverse( $ordered_ids );
		}

		$page_ids = array_slice( $ordered_ids, ( $params['page'] - 1 ) * $params['per_page'], $params['per_page'] );
		if ( empty( $page_ids ) ) {
			return array();
		}

		return get_posts(
			array(
				'post_type'      => 'resume',
				'post_status'    => 'publish',
				'post__in'       => $page_ids,
				'orderby'        => 'post__in',
				'posts_per_page' => count( $page_ids ),
			)
		);
	}

	/**
	 * Get single resume item
	 *
	 * @param WP_REST_Request $request The REST request object
	 *
	 * @return WP_Error|WP_REST_Response|WP_HTTP_Response
	 */
	public function get_item( WP_REST_Request $request ): WP_Error|WP_REST_Response|WP_HTTP_Response {
		$id   = $request->get_param( 'id' );
		$post = get_post( $id );

		if ( empty( $post ) || 'resume' !== $post->post_type || 'publish' !== $post->post_status ) {
			return new WP_Error( 'not_found', 'Resume item not found', array( 'status' => 404 ) );
		}

		$data = $this->prepare_item( $post );
		return rest_ensure_response( $data );
	}

	/**
	 * Prepare resume item data for REST API response
	 *
	 * @param WP_Post $post The resume post object
	 *
	 * @return array Formatted resume data
	 */
	public function prepare_item( WP_Post $post ): array {
		// Get employment date meta
		$start_date         = get_post_meta( $post->ID, '_resume_start_date', true );
		$end_date           = get_post_meta( $post->ID, '_resume_end_date', true );
		$currently_employed = get_post_meta( $post->ID, '_resume_currently_employed', true );
		$start_date_raw     = get_post_meta( $post->ID, '_resume_start_date_raw', true );
		$end_date_raw       = get_post_meta( $post->ID, '_resume_end_date_raw', true );

		// Get featured image
		$featured_image_id  = get_post_thumbnail_id( $post->ID );
		$featured_image_url = $featured_image_id ? wp_get_attachment_image_url( $featured_image_id, 'full' ) : null;

		$related_skills = RAE_Related_Skill_Provider::get_related_skills( $post->ID, '_resume_related_skills' );

		return array(
			'id'                 => $post->ID,
			'date'               => $post->post_date,
			'date_gmt'           => $post->post_date_gmt,
			'guid'               => array(
				'rendered' => get_permalink( $post->ID ),
			),
			'modified'           => $post->post_modified,
			'modified_gmt'       => $post->post_modified_gmt,
			'slug'               => $post->post_name,
			'status'             => $post->post_status,
			'type'               => $post->post_type,
			'link'               => get_permalink( $post->ID ),
			'title'              => array(
				'rendered' => get_the_title( $post->ID ),
			),
			'content'            => array(
				'rendered'  => apply_filters( 'the_content', $post->post_content ),
				'protected' => false,
			),
			'excerpt'            => array(
				'rendered'  => get_the_excerpt( $post ),
				'protected' => false,
			),
			'featured_media'     => $featured_image_id ? $featured_image_id : 0,
			'template'           => '',
			'meta'               => array(),
			'class_list'         => get_post_class( '', $post->ID ),
			'featured_image_url' => $featured_image_url,
			'employment_dates'   => array(
				'start_date'         => $start_date ? $start_date : null,
				'end_date'           => $end_date ? $end_date : null,
				'currently_employed' => '1' === $currently_employed,
				'start_date_raw'     => $start_date_raw ? $start_date_raw : null,
				'end_date_raw'       => $end_date_raw ? $end_date_raw : null,
				'formatted_range'    => RAE_Date_Formatter::format_employment_date_range(
					$start_date,
					$end_date,
					'1' === $currently_employed
				),
			),
			'related_skills'     => $related_skills,
			'_links'             => array(
				'self'       => array(
					array(
						'href' => rest_url( 'wp/v2/resume/' . $post->ID ),
					),
				),
				'collection' => array(
					array(
						'href' => rest_url( 'wp/v2/resume' ),
					),
				),
			),
		);
	}
}
