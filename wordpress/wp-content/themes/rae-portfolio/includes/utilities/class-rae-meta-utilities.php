<?php
/**
 * Meta Utilities
 * Helper functions for WordPress metadata handling
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */

// Prevent direct access
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * RAE Meta Utilities
 *
 * Provides utility functions for handling WordPress post metadata.
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */
class RAE_Meta_Utilities {

	/**
	 * Get list meta (handles both array and newline-separated string formats)
	 *
	 * @param int    $post_id  The post ID
	 * @param string $meta_key The meta key to retrieve
	 *
	 * @return array Parsed list of values
	 */
	public static function get_list_meta( int $post_id, string $meta_key ): array {
		$meta_value = get_post_meta( $post_id, $meta_key, true );

		if ( empty( $meta_value ) ) {
			return array();
		}

		// If it's already an array, return it
		if ( is_array( $meta_value ) ) {
			return array_filter( $meta_value ); // Remove empty values
		}

		// If it's a string, split by newlines
		if ( is_string( $meta_value ) ) {
			$lines = explode( "\n", $meta_value );
			return array_filter( array_map( 'trim', $lines ) ); // Remove empty lines and trim
		}

		return array();
	}

	/**
	 * Get a checkbox flag stored as '1' (on) or '0' (off)
	 *
	 * A post that never saved the flag reads as off.
	 *
	 * @param int    $post_id  The post ID
	 * @param string $meta_key The meta key to retrieve
	 *
	 * @return bool Whether the flag is on
	 */
	public static function get_flag_meta( int $post_id, string $meta_key ): bool {
		return '1' === get_post_meta( $post_id, $meta_key, true );
	}

	/**
	 * Get the pixel size of an image's full-size file
	 *
	 * The frontend sets these on the <img> so the browser holds the image's
	 * space before it loads, and the page does not shift when it arrives.
	 *
	 * @param int $attachment_id The attachment (image) ID; 0 when there is none
	 *
	 * @return array{width: int|null, height: int|null} Both null when unknown
	 */
	public static function get_image_dimensions( int $attachment_id ): array {
		$image = $attachment_id ? wp_get_attachment_image_src( $attachment_id, 'full' ) : false;
		if ( ! $image || empty( $image[1] ) || empty( $image[2] ) ) {
			return array(
				'width'  => null,
				'height' => null,
			);
		}
		return array(
			'width'  => (int) $image[1],
			'height' => (int) $image[2],
		);
	}
}
