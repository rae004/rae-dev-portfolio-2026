<?php
/**
 * Photo Collections Post Type
 * Handles registration and configuration of the photo collections custom post type
 *
 * A photo collection is one theme on the site's Photos page (Family, Travel,
 * Studio, and so on). The title names the theme, the featured image is its
 * cover, and the Order field under Post Attributes sets where it sits among
 * the other themes. It has no body text: the photos speak for themselves.
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */

// Prevent direct access
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Photo Collections Post Type
 *
 * Registers and manages the photo collections custom post type.
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */
class RAE_Photo_Collections_Post_Type {

	/**
	 * Post type slug.
	 *
	 * @var string
	 */
	public const POST_TYPE = 'photo-collection';

	/**
	 * Constructor
	 */
	public function __construct() {
		add_action( 'init', array( $this, 'register_post_type' ) );
		add_filter( 'manage_' . self::POST_TYPE . '_posts_columns', array( $this, 'add_order_column' ) );
		add_action( 'manage_' . self::POST_TYPE . '_posts_custom_column', array( $this, 'render_order_column' ), 10, 2 );
		add_action( 'pre_get_posts', array( $this, 'sort_admin_list_by_order' ) );
	}

	/**
	 * Register the photo collections post type
	 */
	public function register_post_type(): void {
		register_post_type(
			self::POST_TYPE,
			array(
				'labels'       => array(
					'name'                  => 'Photo Collections',
					'singular_name'         => 'Photo Collection',
					'add_new'               => 'Add New Photo Collection',
					'add_new_item'          => 'Add New Photo Collection',
					'edit_item'             => 'Edit Photo Collection',
					'new_item'              => 'New Photo Collection',
					'view_item'             => 'View Photo Collection',
					'search_items'          => 'Search Photo Collections',
					'not_found'             => 'No photo collections found',
					'not_found_in_trash'    => 'No photo collections found in trash',
					'featured_image'        => 'Cover Photo',
					'set_featured_image'    => 'Set cover photo',
					'remove_featured_image' => 'Remove cover photo',
					'use_featured_image'    => 'Use as cover photo',
				),
				// Not public: the React frontend renders collections from the REST
				// API, so WordPress itself needs no front-end pages or archive for
				// them. They are still fully editable in the admin.
				'public'       => false,
				'show_ui'      => true,
				'show_in_menu' => true,
				'show_in_rest' => false, // Disable Block Editor to prevent auto-save 404 errors
				'rest_base'    => 'photo-collections',
				// No 'editor' or 'excerpt': a collection is a title, a cover and photos.
				'supports'     => array( 'title', 'thumbnail', 'page-attributes' ),
				'menu_icon'    => 'dashicons-format-gallery',
				'rewrite'      => false,
				'has_archive'  => false,
			)
		);
	}

	/**
	 * Add an Order column to the collections list, before the date.
	 *
	 * @param array<string, string> $columns Existing columns.
	 *
	 * @return array<string, string>
	 */
	public function add_order_column( array $columns ): array {
		$with_order = array();

		foreach ( $columns as $key => $label ) {
			if ( 'date' === $key ) {
				$with_order['menu_order'] = 'Order';
			}
			$with_order[ $key ] = $label;
		}

		if ( ! isset( $with_order['menu_order'] ) ) {
			$with_order['menu_order'] = 'Order';
		}

		return $with_order;
	}

	/**
	 * Output the Order column value.
	 *
	 * @param string $column  Column key.
	 * @param int    $post_id The post ID.
	 */
	public function render_order_column( string $column, int $post_id ): void {
		if ( 'menu_order' === $column ) {
			echo esc_html( (string) get_post_field( 'menu_order', $post_id ) );
		}
	}

	/**
	 * List collections in the admin in the order they appear on the site,
	 * unless the user has clicked a column to sort by something else.
	 *
	 * @param WP_Query $query The query being prepared.
	 */
	public function sort_admin_list_by_order( WP_Query $query ): void {
		if ( ! is_admin() || ! $query->is_main_query() ) {
			return;
		}

		if ( self::POST_TYPE !== $query->get( 'post_type' ) || $query->get( 'orderby' ) ) {
			return;
		}

		$query->set(
			'orderby',
			array(
				'menu_order' => 'ASC',
				'title'      => 'ASC',
			)
		);
	}
}
