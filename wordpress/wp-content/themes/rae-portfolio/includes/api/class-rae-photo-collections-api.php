<?php
/**
 * Photo Collections API
 * REST API endpoints for the Photos page
 *
 * A photo collection is one theme on the Photos page and can hold several
 * hundred photos, so the API is split in two rather than embedding every
 * photo in every response the way the media projects gallery does:
 *
 * - GET /wp/v2/photo-collections
 *   GET /wp/v2/photo-collections/<id>
 *       Title, slug, cover and photo count. No photo list. The response for
 *       a 300-photo collection is the same size as for a 3-photo one.
 *
 * - GET /wp/v2/photo-collections?slug=<slug>&include_photos=40
 *       The one collection with that slug, plus the first page of its photos
 *       as `first_page`. A collection page opens with this single request
 *       instead of looking the collection up and then asking for its photos.
 *
 * - GET /wp/v2/photo-collections/<id>/photos?page=1&per_page=40
 *       One page of the collection's photos, in the order set in the admin,
 *       each with its dimensions and the sizes WordPress generated for it.
 *
 * @package RAE_Portfolio
 * @since 1.10.0
 */

// Prevent direct access
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Photo Collections API
 *
 * @package RAE_Portfolio
 * @since 1.10.0
 */
class RAE_Photo_Collections_API extends RAE_API_Base {

	/**
	 * Post type slug.
	 */
	private const POST_TYPE = 'photo-collection';

	/**
	 * Photos returned per page when the request does not say.
	 */
	private const DEFAULT_PHOTOS_PER_PAGE = 40;

	/**
	 * Largest page of photos a request may ask for.
	 */
	private const MAX_PHOTOS_PER_PAGE = 100;

	/**
	 * Image sizes offered to the frontend for responsive loading, smallest
	 * first. Sizes WordPress did not generate for a given photo (because the
	 * original was too small) are left out of that photo's list.
	 */
	private const PHOTO_SIZES = array( 'medium', 'rae-photo-wall', 'medium_large', 'large', '1536x1536', '2048x2048', 'full' );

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
		// Collections list (optionally narrowed to one slug)
		register_rest_route(
			'wp/v2',
			'/photo-collections',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_items' ),
				'permission_callback' => array( $this, 'public_permission_callback' ),
				'args'                => array(
					'slug'           => array(
						'default'           => '',
						// Not 'sanitize_title' directly: REST passes the request as
						// the second argument, which sanitize_title() treats as a
						// fallback title and returns when the slug is empty.
						'sanitize_callback' => function ( $value ) {
							return sanitize_title( (string) $value );
						},
					),
					// With `slug`: also return this many photos as `first_page`.
					'include_photos' => array(
						'default'           => 0,
						'sanitize_callback' => 'absint',
					),
				),
			)
		);

		// Individual collection
		register_rest_route(
			'wp/v2',
			'/photo-collections/(?P<id>\d+)',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_item' ),
				'permission_callback' => array( $this, 'public_permission_callback' ),
				'args'                => array(
					'id' => array(
						'sanitize_callback' => 'absint',
					),
				),
			)
		);

		// One page of a collection's photos
		register_rest_route(
			'wp/v2',
			'/photo-collections/(?P<id>\d+)/photos',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_photos' ),
				'permission_callback' => array( $this, 'public_permission_callback' ),
				'args'                => array(
					'id'       => array(
						'sanitize_callback' => 'absint',
					),
					'page'     => array(
						'default'           => 1,
						'sanitize_callback' => 'absint',
					),
					'per_page' => array(
						'default'           => self::DEFAULT_PHOTOS_PER_PAGE,
						'sanitize_callback' => 'absint',
					),
				),
			)
		);
	}

	/**
	 * Get photo collections, in the order set in the admin.
	 *
	 * @param WP_REST_Request $request The REST request object
	 *
	 * @return WP_Error|WP_REST_Response|WP_HTTP_Response
	 */
	public function get_items( WP_REST_Request $request ): WP_Error|WP_REST_Response|WP_HTTP_Response {
		$args = array(
			'post_type'      => self::POST_TYPE,
			'post_status'    => 'publish',
			'posts_per_page' => 100,
			'orderby'        => array(
				'menu_order' => 'ASC',
				'title'      => 'ASC',
			),
		);

		// A slug that was asked for but is empty once sanitised (garbage, or
		// just "?slug=") must match nothing, not fall through to "everything":
		// the theme page would otherwise show an unrelated collection.
		if ( array_key_exists( 'slug', $request->get_query_params() ) ) {
			$slug = (string) $request->get_param( 'slug' );
			if ( '' === $slug ) {
				return rest_ensure_response( array() );
			}
			$args['name'] = $slug;
		}

		$posts = get_posts( $args );

		// Every cover in two queries, not a handful per collection.
		$cover_ids = array();
		foreach ( $posts as $post ) {
			$cover_ids[] = (int) get_post_thumbnail_id( $post->ID );
		}
		RAE_Media_Gallery_Meta_Box::prime_attachments( array_values( array_filter( $cover_ids ) ) );

		// Only for a slug lookup: embedding photos in the full list would make
		// it as heavy as the split API exists to avoid.
		$include_photos = isset( $args['name'] ) ? (int) $request->get_param( 'include_photos' ) : 0;

		$data = array();
		foreach ( $posts as $post ) {
			$item = $this->prepare_item( $post );
			if ( $include_photos > 0 ) {
				$item['first_page'] = $this->prepare_photos_page( $post, 1, $include_photos );
			}
			$data[] = $item;
		}

		return rest_ensure_response( $data );
	}

	/**
	 * Get a single photo collection
	 *
	 * @param WP_REST_Request $request The REST request object
	 *
	 * @return WP_Error|WP_REST_Response|WP_HTTP_Response
	 */
	public function get_item( WP_REST_Request $request ): WP_Error|WP_REST_Response|WP_HTTP_Response {
		$post = $this->get_collection( (int) $request->get_param( 'id' ) );
		if ( ! $post ) {
			return new WP_Error( 'not_found', 'Photo collection not found', array( 'status' => 404 ) );
		}

		return rest_ensure_response( $this->prepare_item( $post ) );
	}

	/**
	 * Get one page of a collection's photos.
	 *
	 * The totals are in the body, and also in the standard X-WP-Total and
	 * X-WP-TotalPages headers. The body copy means the frontend does not
	 * depend on those headers surviving two CORS layers and a CDN.
	 *
	 * @param WP_REST_Request $request The REST request object
	 *
	 * @return WP_Error|WP_REST_Response|WP_HTTP_Response
	 */
	public function get_photos( WP_REST_Request $request ): WP_Error|WP_REST_Response|WP_HTTP_Response {
		$post = $this->get_collection( (int) $request->get_param( 'id' ) );
		if ( ! $post ) {
			return new WP_Error( 'not_found', 'Photo collection not found', array( 'status' => 404 ) );
		}

		$data = $this->prepare_photos_page(
			$post,
			(int) $request->get_param( 'page' ),
			(int) $request->get_param( 'per_page' )
		);

		$response = rest_ensure_response( $data );
		$response->header( 'X-WP-Total', (string) $data['total'] );
		$response->header( 'X-WP-TotalPages', (string) $data['total_pages'] );

		return $response;
	}

	/**
	 * One page of a collection's photos, with the totals needed to page on.
	 *
	 * @param WP_Post $post     The collection post.
	 * @param int     $page     Page number; anything below 1 means the first.
	 * @param int     $per_page Photos per page; below 1 means the default, and
	 *                          it is capped at MAX_PHOTOS_PER_PAGE.
	 *
	 * @return array{collection_id: int, page: int, per_page: int, total: int, total_pages: int, photos: array<int, array<string, mixed>>}
	 */
	private function prepare_photos_page( WP_Post $post, int $page, int $per_page ): array {
		$page = max( 1, $page );
		if ( $per_page < 1 ) {
			$per_page = self::DEFAULT_PHOTOS_PER_PAGE;
		}
		$per_page = min( $per_page, self::MAX_PHOTOS_PER_PAGE );

		$ids         = $this->get_photo_ids( $post->ID );
		$total       = count( $ids );
		$total_pages = (int) ceil( $total / $per_page );

		// Only this page's photos are loaded, however large the collection.
		$page_ids = array_slice( $ids, ( $page - 1 ) * $per_page, $per_page );
		RAE_Media_Gallery_Meta_Box::prime_attachments( $page_ids );

		$photos = array();
		foreach ( $page_ids as $attachment_id ) {
			$photo = $this->prepare_photo( $attachment_id );
			if ( $photo ) {
				$photos[] = $photo;
			}
		}

		return array(
			'collection_id' => $post->ID,
			'page'          => $page,
			'per_page'      => $per_page,
			'total'         => $total,
			'total_pages'   => $total_pages,
			'photos'        => $photos,
		);
	}

	/**
	 * Load a published photo collection by ID.
	 *
	 * @param int $id The post ID.
	 *
	 * @return WP_Post|null
	 */
	private function get_collection( int $id ): ?WP_Post {
		$post = $id > 0 ? get_post( $id ) : null;

		if ( ! $post || self::POST_TYPE !== $post->post_type || 'publish' !== $post->post_status ) {
			return null;
		}

		return $post;
	}

	/**
	 * The collection's photo attachment IDs, in display order.
	 *
	 * @param int $post_id The collection's post ID.
	 *
	 * @return int[]
	 */
	private function get_photo_ids( int $post_id ): array {
		return RAE_Media_Gallery_Meta_Box::get_gallery_ids(
			$post_id,
			RAE_Media_Gallery_Meta_Box::PHOTO_COLLECTION_META_KEY
		);
	}

	/**
	 * Prepare a collection for the REST response: no photo list, by design.
	 *
	 * @param WP_Post $post The collection post.
	 *
	 * @return array<string, mixed>
	 */
	private function prepare_item( WP_Post $post ): array {
		$photo_ids = $this->get_photo_ids( $post->ID );

		// The cover is the featured image; a collection without one borrows
		// its first photo so it never shows up as an empty tile.
		$cover_id = (int) get_post_thumbnail_id( $post->ID );
		$cover    = $cover_id ? $this->prepare_photo( $cover_id ) : null;
		if ( ! $cover && $photo_ids ) {
			$cover = $this->prepare_photo( $photo_ids[0] );
		}

		return array(
			'id'          => $post->ID,
			'slug'        => $post->post_name,
			'title'       => array(
				'rendered' => get_the_title( $post->ID ),
			),
			'order'       => (int) $post->menu_order,
			'photo_count' => count( $photo_ids ),
			'cover'       => $cover,
			'modified'    => $post->post_modified_gmt,
			'_links'      => array(
				'self'   => array(
					array( 'href' => rest_url( 'wp/v2/photo-collections/' . $post->ID ) ),
				),
				'photos' => array(
					array( 'href' => rest_url( 'wp/v2/photo-collections/' . $post->ID . '/photos' ) ),
				),
			),
		);
	}

	/**
	 * Prepare one photo: its dimensions, alt text and available sizes.
	 *
	 * No caption: the Photos pages never show one.
	 *
	 * @param int $attachment_id The attachment ID.
	 *
	 * @return array{id: int, url: string, width: int, height: int, alt: string, sizes: array<int, array{url: string, width: int, height: int}>}|null
	 *         Null if the attachment is gone or is not an image.
	 */
	private function prepare_photo( int $attachment_id ): ?array {
		$full = wp_get_attachment_image_src( $attachment_id, 'full' );
		if ( ! $full ) {
			return null;
		}

		// Only sizes that exist as their own file. For a size it never
		// generated, WordPress hands back the full image described at the
		// smaller size's dimensions, which would tell the browser a large
		// file is a small one. Keyed by width so nothing is listed twice.
		$sizes = array();
		foreach ( self::PHOTO_SIZES as $size ) {
			$src = 'full' === $size ? $full : wp_get_attachment_image_src( $attachment_id, $size );
			if ( ! $src || empty( $src[1] ) || empty( $src[2] ) ) {
				continue;
			}
			if ( 'full' !== $size && empty( $src[3] ) ) {
				continue;
			}
			$sizes[ (int) $src[1] ] = array(
				'url'    => $src[0],
				'width'  => (int) $src[1],
				'height' => (int) $src[2],
			);
		}
		ksort( $sizes );

		return array(
			'id'     => $attachment_id,
			'url'    => $full[0],
			'width'  => (int) $full[1],
			'height' => (int) $full[2],
			'alt'    => (string) get_post_meta( $attachment_id, '_wp_attachment_image_alt', true ),
			'sizes'  => array_values( $sizes ),
		);
	}
}
