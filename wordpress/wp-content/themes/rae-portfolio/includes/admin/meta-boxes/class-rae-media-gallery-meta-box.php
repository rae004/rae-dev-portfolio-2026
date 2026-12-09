<?php
/**
 * Media Gallery Meta Box
 *
 * Lets an editor attach an ordered set of media-library images to a post.
 * Used three times, each with its own post type and meta key:
 *
 * - Media projects: the project gallery, stored in `_media_project_gallery`.
 *   The featured image is deliberately separate: it is the album artwork
 *   shown at the top of the project page, while the gallery holds everything
 *   else.
 * - Software projects: the project gallery, stored in
 *   `_software_project_gallery`. The featured image is separate: it is the
 *   screenshot shown above the description, and the gallery holds the rest.
 * - Photo collections: the theme's photos, stored in
 *   `_photo_collection_photos`. The featured image is the theme's cover.
 *
 * All store a list of attachment IDs in display order. The REST API resolves
 * them with RAE_Media_Gallery_Meta_Box::get_gallery() and get_gallery_ids().
 *
 * The edit screen submits the whole list as one comma-separated field rather
 * than one field per image, so a collection of several hundred photos does
 * not run into PHP's max_input_vars limit (1000 by default), which would
 * otherwise silently drop the images past the limit on save.
 *
 * @package RAE_Portfolio
 * @since 1.9.0
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // Exit if accessed directly
}

/**
 * Media Gallery Meta Box
 *
 * @package RAE_Portfolio
 * @since 1.9.0
 */
class RAE_Media_Gallery_Meta_Box {

	/**
	 * Post meta key holding a media project's ordered gallery attachment IDs.
	 */
	public const META_KEY = '_media_project_gallery';

	/**
	 * Post meta key holding a software project's ordered gallery attachment IDs.
	 */
	public const SOFTWARE_PROJECT_META_KEY = '_software_project_gallery';

	/**
	 * Post meta key holding a photo collection's ordered attachment IDs.
	 */
	public const PHOTO_COLLECTION_META_KEY = '_photo_collection_photos';

	/**
	 * Where this instance appears and what it calls things.
	 *
	 * Keys: post_type, storage_key (the post meta key), box_id, field,
	 * title, empty_text, picker_title, picker_button, description.
	 *
	 * @var array<string, string>
	 */
	private array $config;

	/**
	 * Initialize the meta box.
	 *
	 * With no arguments it is the media project gallery, as it has always
	 * been. Pass a config to put the same picker on another post type.
	 *
	 * @param array<string, string> $config Overrides for the defaults below.
	 */
	public function __construct( array $config = array() ) {
		$this->config = wp_parse_args(
			$config,
			array(
				'post_type'     => 'media-project',
				'storage_key'   => self::META_KEY,
				'box_id'        => 'rae_media_project_gallery',
				'field'         => 'media_project_gallery',
				'title'         => 'Project Gallery',
				'empty_text'    => 'No gallery images yet.',
				'picker_title'  => 'Add gallery images',
				'picker_button' => 'Add to gallery',
				'description'   => 'Images shown in the project gallery, in this order. Drag to reorder. '
					. 'The featured image (album artwork) is set separately in the sidebar and is not repeated here.',
			)
		);

		add_action( 'add_meta_boxes', array( $this, 'add_meta_box' ) );
		add_action( 'save_post', array( $this, 'save_meta_data' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue_admin_scripts' ) );
	}

	/**
	 * Resolve a post's gallery to image data for the REST API.
	 *
	 * Attachments that have since been deleted (or are not images) are skipped.
	 *
	 * @param int    $post_id  The post ID.
	 * @param string $meta_key Meta key holding the IDs. Defaults to the media project gallery.
	 *
	 * @return array<int, array{id: int, url: string, thumbnail_url: string, alt: string, caption: string, width: int, height: int}>
	 */
	public static function get_gallery( int $post_id, string $meta_key = self::META_KEY ): array {
		$images = array();

		$ids = self::get_gallery_ids( $post_id, $meta_key );
		self::prime_attachments( $ids );

		foreach ( $ids as $attachment_id ) {
			$full = wp_get_attachment_image_src( $attachment_id, 'full' );
			if ( ! $full ) {
				continue;
			}

			$thumb = wp_get_attachment_image_src( $attachment_id, 'large' );

			$images[] = array(
				'id'            => $attachment_id,
				'url'           => $full[0],
				'thumbnail_url' => $thumb ? $thumb[0] : $full[0],
				'alt'           => (string) get_post_meta( $attachment_id, '_wp_attachment_image_alt', true ),
				'caption'       => (string) wp_get_attachment_caption( $attachment_id ),
				'width'         => (int) $full[1],
				'height'        => (int) $full[2],
			);
		}

		return $images;
	}

	/**
	 * Read the stored attachment IDs as a clean list of positive integers.
	 *
	 * @param int    $post_id  The post ID.
	 * @param string $meta_key Meta key holding the IDs. Defaults to the media project gallery.
	 *
	 * @return int[]
	 */
	public static function get_gallery_ids( int $post_id, string $meta_key = self::META_KEY ): array {
		$raw = get_post_meta( $post_id, $meta_key, true );

		return self::sanitize_ids( is_array( $raw ) ? $raw : array() );
	}

	/**
	 * Load attachments and their meta in two queries, ahead of reading them
	 * one at a time (URLs, sizes, alt text).
	 *
	 * @param int[] $attachment_ids Attachment IDs about to be read.
	 */
	public static function prime_attachments( array $attachment_ids ): void {
		if ( $attachment_ids ) {
			_prime_post_caches( $attachment_ids, false, true );
		}
	}

	/**
	 * Keep only positive, unique integers that are image attachments.
	 *
	 * @param array $ids Raw ID list.
	 *
	 * @return int[]
	 */
	private static function sanitize_ids( array $ids ): array {
		// Normalise first: positive integers, first occurrence wins.
		$unique = array();
		foreach ( $ids as $id ) {
			$id = absint( $id );
			if ( $id > 0 ) {
				$unique[ $id ] = true;
			}
		}
		$unique = array_keys( $unique );

		if ( ! $unique ) {
			return array();
		}

		// One query that returns IDs only. Loading each attachment and its
		// meta to check it (as wp_attachment_is_image() needs) made listing
		// the photo collections read several hundred attachments just to
		// count them. Callers that go on to read the attachments load them
		// with prime_attachments().
		$query = new WP_Query(
			array(
				'post_type'              => 'attachment',
				'post_status'            => 'any',
				'post_mime_type'         => 'image',
				'post__in'               => $unique,
				'orderby'                => 'post__in',
				'posts_per_page'         => count( $unique ),
				'fields'                 => 'ids',
				'no_found_rows'          => true,
				'update_post_meta_cache' => false,
				'update_post_term_cache' => false,
			)
		);

		return array_map( 'intval', $query->posts );
	}

	/**
	 * Register the meta box on this instance's post type.
	 */
	public function add_meta_box(): void {
		add_meta_box(
			$this->config['box_id'],
			$this->config['title'],
			array( $this, 'meta_box_callback' ),
			$this->config['post_type'],
			'normal',
			'default'
		);
	}

	/**
	 * Enqueue the media picker and the gallery script on the edit screen only.
	 *
	 * @param string $hook The current admin page hook.
	 */
	public function enqueue_admin_scripts( string $hook ): void {
		if ( ! in_array( $hook, array( 'post.php', 'post-new.php' ), true ) ) {
			return;
		}

		$screen = get_current_screen();
		if ( ! $screen || $this->config['post_type'] !== $screen->post_type ) {
			return;
		}

		wp_enqueue_media();
		wp_enqueue_script( 'jquery-ui-sortable' );
		wp_add_inline_style( 'wp-admin', $this->get_styles() );
		wp_add_inline_script( 'jquery-ui-sortable', $this->get_javascript() );
	}

	/**
	 * Render the meta box.
	 *
	 * @param WP_Post $post The current post.
	 */
	public function meta_box_callback( WP_Post $post ): void {
		wp_nonce_field( 'rae_media_gallery_nonce', 'rae_media_gallery_nonce_field' );
		$ids = self::get_gallery_ids( $post->ID, $this->config['storage_key'] );
		self::prime_attachments( $ids );
		?>
		<div
			id="rae-media-gallery"
			class="rae-media-gallery"
			data-picker-title="<?php echo esc_attr( $this->config['picker_title'] ); ?>"
			data-picker-button="<?php echo esc_attr( $this->config['picker_button'] ); ?>"
		>
			<input
				type="hidden"
				class="rae-media-gallery__ids"
				name="<?php echo esc_attr( $this->config['field'] . '_ids' ); ?>"
				value="<?php echo esc_attr( implode( ',', $ids ) ); ?>"
			/>
			<ul class="rae-media-gallery__list">
				<?php foreach ( $ids as $attachment_id ) : ?>
					<?php $this->render_item( $attachment_id ); ?>
				<?php endforeach; ?>
			</ul>
			<p class="rae-media-gallery__empty" <?php echo $ids ? 'hidden' : ''; ?>>
				<?php echo esc_html( $this->config['empty_text'] ); ?>
			</p>
			<p>
				<button type="button" class="button" id="rae-media-gallery-add">+ Add images</button>
			</p>
			<p class="description">
				<?php echo esc_html( $this->config['description'] ); ?>
			</p>
		</div>
		<?php
	}

	/**
	 * Render one gallery thumbnail. Its ID lives in data-id; the order of the
	 * items is written to the single hidden IDs field by the script.
	 *
	 * @param int $attachment_id The attachment ID.
	 */
	private function render_item( int $attachment_id ): void {
		$thumb = wp_get_attachment_image_src( $attachment_id, 'thumbnail' );
		if ( ! $thumb ) {
			return;
		}
		?>
		<li class="rae-media-gallery__item" data-id="<?php echo esc_attr( (string) $attachment_id ); ?>">
			<img src="<?php echo esc_url( $thumb[0] ); ?>" alt="" />
			<button type="button" class="rae-media-gallery__remove" aria-label="Remove image">
				<span class="dashicons dashicons-no-alt"></span>
			</button>
		</li>
		<?php
	}

	/**
	 * Save the gallery from the comma-separated IDs field. An empty list
	 * clears the meta; a request without the field changes nothing.
	 *
	 * @param int $post_id The post ID.
	 */
	public function save_meta_data( int $post_id ): void {
		if ( ! isset( $_POST['rae_media_gallery_nonce_field'] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['rae_media_gallery_nonce_field'] ) ), 'rae_media_gallery_nonce' ) ) {
			return;
		}

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return;
		}

		if ( defined( 'DOING_AUTOSAVE' ) && DOING_AUTOSAVE ) {
			return;
		}

		if ( get_post_type( $post_id ) !== $this->config['post_type'] ) {
			return;
		}

		// Two instances share the nonce, so only act on a request that carries
		// this instance's own field; otherwise leave the stored list alone.
		$ids_field = $this->config['field'] . '_ids';
		if ( ! isset( $_POST[ $ids_field ] ) ) {
			return;
		}

		$raw = sanitize_text_field( wp_unslash( $_POST[ $ids_field ] ) );
		$ids = self::sanitize_ids( array_map( 'absint', explode( ',', $raw ) ) );

		if ( $ids ) {
			update_post_meta( $post_id, $this->config['storage_key'], $ids );
		} else {
			delete_post_meta( $post_id, $this->config['storage_key'] );
		}
	}

	/**
	 * Styles for the gallery grid.
	 *
	 * @return string
	 */
	private function get_styles(): string {
		return '
			.rae-media-gallery__list {
				display: flex;
				flex-wrap: wrap;
				gap: 10px;
				margin: 0 0 8px;
				padding: 0;
				list-style: none;
			}
			.rae-media-gallery__item {
				position: relative;
				width: 110px;
				height: 110px;
				margin: 0;
				border: 1px solid #dcdcde;
				border-radius: 3px;
				overflow: hidden;
				background: #f6f7f7;
				cursor: grab;
			}
			.rae-media-gallery__item img {
				width: 100%;
				height: 100%;
				object-fit: cover;
				display: block;
			}
			.rae-media-gallery__item.ui-sortable-helper {
				box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
			}
			.rae-media-gallery__placeholder {
				width: 110px;
				height: 110px;
				border: 1px dashed #c3c4c7;
				background: #f0f0f1;
			}
			.rae-media-gallery__remove {
				position: absolute;
				top: 4px;
				right: 4px;
				width: 24px;
				height: 24px;
				padding: 0;
				border: 0;
				border-radius: 50%;
				background: rgba(0, 0, 0, 0.6);
				color: #fff;
				cursor: pointer;
				line-height: 1;
			}
			.rae-media-gallery__remove:hover {
				background: #b32d2e;
			}
			.rae-media-gallery__remove .dashicons {
				font-size: 18px;
				width: 24px;
				height: 24px;
				line-height: 24px;
			}
			.rae-media-gallery__empty {
				color: #646970;
				font-style: italic;
				margin: 8px 0;
			}
		';
	}

	/**
	 * Behaviour: open the WordPress media picker, append selections, remove,
	 * and drag-to-reorder. Field order in the DOM is the saved order.
	 *
	 * @return string
	 */
	private function get_javascript(): string {
		return '
			jQuery(function ($) {
				const $root = $("#rae-media-gallery");
				if (!$root.length || !window.wp || !wp.media) {
					return;
				}

				const $list = $root.find(".rae-media-gallery__list");
				const $empty = $root.find(".rae-media-gallery__empty");
				const $ids = $root.find(".rae-media-gallery__ids");
				let frame = null;

				const currentIds = () =>
					$list.children().map(function () { return String($(this).data("id")); }).get();

				// The hidden field carries the whole ordered list in one value.
				const refresh = () => {
					$empty.prop("hidden", $list.children().length > 0);
					$ids.val(currentIds().join(","));
				};

				const addItem = (attachment) => {
					if (currentIds().includes(String(attachment.id))) {
						return;
					}
					const sizes = attachment.sizes || {};
					const src = (sizes.thumbnail || sizes.medium || sizes.full || {}).url || attachment.url;
					const $item = $("<li>", { class: "rae-media-gallery__item", "data-id": attachment.id });
					$item.append($("<img>", { src: src, alt: "" }));
					$item.append(
						$("<button>", { type: "button", class: "rae-media-gallery__remove", "aria-label": "Remove image" })
							.append($("<span>", { class: "dashicons dashicons-no-alt" }))
					);
					$list.append($item);
				};

				$("#rae-media-gallery-add").on("click", (event) => {
					event.preventDefault();
					if (!frame) {
						frame = wp.media({
							title: $root.data("picker-title"),
							button: { text: $root.data("picker-button") },
							library: { type: "image" },
							multiple: "add",
						});
						frame.on("select", () => {
							frame.state().get("selection").toJSON().forEach(addItem);
							refresh();
						});
					}
					frame.open();
				});

				$root.on("click", ".rae-media-gallery__remove", function () {
					$(this).closest(".rae-media-gallery__item").remove();
					refresh();
				});

				$list.sortable({
					placeholder: "rae-media-gallery__placeholder",
					tolerance: "pointer",
					update: refresh,
				});

				// Belt and braces: make sure the field is current at submit time.
				$root.closest("form").on("submit", refresh);

				refresh();
			});
		';
	}
}

// The media project gallery.
new RAE_Media_Gallery_Meta_Box();

// The software project gallery.
new RAE_Media_Gallery_Meta_Box(
	array(
		'post_type'   => 'software-project',
		'storage_key' => RAE_Media_Gallery_Meta_Box::SOFTWARE_PROJECT_META_KEY,
		'box_id'      => 'rae_software_project_gallery',
		'field'       => 'software_project_gallery',
		'description' => 'Images shown in the project gallery, in this order. Drag to reorder. '
			. 'The featured image (the screenshot above the description) is set separately in the sidebar and is not repeated here.',
	)
);

// The photos of a photo collection (one theme on the Photos page).
new RAE_Media_Gallery_Meta_Box(
	array(
		'post_type'     => 'photo-collection',
		'storage_key'   => RAE_Media_Gallery_Meta_Box::PHOTO_COLLECTION_META_KEY,
		'box_id'        => 'rae_photo_collection_photos',
		'field'         => 'photo_collection_photos',
		'title'         => 'Photos',
		'empty_text'    => 'No photos yet.',
		'picker_title'  => 'Add photos',
		'picker_button' => 'Add to collection',
		'description'   => 'Photos shown on this theme\'s page, in this order. Drag to reorder. '
			. 'The cover photo is set separately in the sidebar; add it here too if it should also appear among the photos.',
	)
);
