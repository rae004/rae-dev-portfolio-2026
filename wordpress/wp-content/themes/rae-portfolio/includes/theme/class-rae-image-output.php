<?php
/**
 * Image Output
 *
 * Makes the copies WordPress writes for an uploaded JPEG, PNG or AVIF light:
 * WebP at quality 75. The target comes from the measurements
 * on issue #352: about 40% fewer bytes on a collection page, with no visible
 * difference.
 *
 * Only the resized files change. The uploaded original stays as it was
 * uploaded (and has its metadata removed by RAE_Upload_Privacy), and the size
 * list the API offers is unchanged: URLs come from WordPress, so they follow
 * the new file names. An image uploaded as WebP already gets WebP copies.
 *
 * Applies to every image upload, not only photo collections. Photos already
 * uploaded keep their files until wordpress/scripts/reencode-photo-sizes.sh
 * is run on them.
 *
 * @package RAE_Portfolio
 * @since 1.11.0
 */

// Prevent direct access
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_IMAGE_OUTPUT_STANDALONE' ) ) {
	exit;
}

/**
 * Image Output
 *
 * @package RAE_Portfolio
 * @since 1.11.0
 */
class RAE_Image_Output {

	/**
	 * Quality of the WebP copies (0 to 100).
	 */
	public const WEBP_QUALITY = 75;

	/**
	 * Uploaded formats whose copies are written as WebP. GIF is left out:
	 * an animated GIF would lose its animation.
	 */
	public const SOURCE_TYPES = array( 'image/jpeg', 'image/png', 'image/avif' );

	/**
	 * Constructor
	 */
	public function __construct() {
		add_filter( 'image_editor_output_format', array( $this, 'output_format' ) );
		add_filter( 'wp_editor_set_quality', array( $this, 'quality' ), 10, 2 );
	}

	/**
	 * Write the copies of a JPEG, PNG or AVIF as WebP.
	 *
	 * Left alone when this server cannot encode WebP, so an upload never
	 * fails because of the format.
	 *
	 * @param array $formats Map of source MIME type to output MIME type.
	 * @return array
	 */
	public function output_format( $formats ): array {
		$formats = is_array( $formats ) ? $formats : array();

		if ( ! $this->can_encode_webp() ) {
			return $formats;
		}

		foreach ( self::SOURCE_TYPES as $type ) {
			$formats[ $type ] = 'image/webp';
		}
		return $formats;
	}

	/**
	 * Quality for WebP copies. JPEG and everything else keep WordPress's value.
	 *
	 * @param int    $quality   Quality WordPress would use.
	 * @param string $mime_type Output MIME type.
	 * @return int
	 */
	public function quality( $quality, $mime_type = '' ): int {
		return 'image/webp' === $mime_type ? self::WEBP_QUALITY : (int) $quality;
	}

	/**
	 * Whether an image editor on this server can write WebP.
	 */
	private function can_encode_webp(): bool {
		if ( function_exists( 'wp_image_editor_supports' ) ) {
			return (bool) wp_image_editor_supports( array( 'mime_type' => 'image/webp' ) );
		}
		return function_exists( 'imagewebp' );
	}
}
