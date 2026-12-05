<?php
/**
 * Upload Privacy
 *
 * Removes location and other embedded metadata from images as they are
 * uploaded, so the site never publishes where a photo was taken.
 *
 * WordPress keeps the uploaded original on disk, and WP Offload Media copies
 * it to the media bucket, where it is publicly reachable even when the site
 * only links to the resized copies. So the original is cleaned in place, as
 * soon as it lands and before WordPress reads it to build the other sizes.
 *
 * Applies to every image upload, not only photo collections.
 *
 * @package RAE_Portfolio
 * @since 1.10.0
 */

// Prevent direct access
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_UPLOAD_PRIVACY_STANDALONE' ) ) {
	exit;
}

/**
 * Upload Privacy
 *
 * @package RAE_Portfolio
 * @since 1.10.0
 */
class RAE_Upload_Privacy {

	/**
	 * Formats that can carry location data but that this server cannot
	 * clean. They are refused with an explanation rather than published
	 * as they are. Browsers cannot display them anyway, and without Imagick
	 * WordPress cannot convert them either.
	 */
	private const REFUSED_TYPES = array(
		'image/heic'          => 'HEIC',
		'image/heif'          => 'HEIF',
		'image/heic-sequence' => 'HEIC',
		'image/heif-sequence' => 'HEIF',
		'image/tiff'          => 'TIFF',
	);

	/**
	 * Constructor
	 */
	public function __construct() {
		add_filter( 'wp_handle_upload_prefilter', array( $this, 'refuse_uncleanable_formats' ) );
		add_filter( 'wp_handle_sideload_prefilter', array( $this, 'refuse_uncleanable_formats' ) );
		// Runs for both uploads and sideloads, after the file is in place.
		add_filter( 'wp_handle_upload', array( $this, 'strip_uploaded_image' ) );
	}

	/**
	 * Refuse image formats whose metadata cannot be removed here.
	 *
	 * @param array<string, mixed> $file The upload, as in $_FILES.
	 *
	 * @return array<string, mixed>
	 */
	public function refuse_uncleanable_formats( array $file ): array {
		if ( ! empty( $file['error'] ) || empty( $file['name'] ) ) {
			return $file;
		}

		$check = wp_check_filetype( (string) $file['name'] );
		$type  = $check['type'] ? $check['type'] : ( $file['type'] ?? '' );

		if ( isset( self::REFUSED_TYPES[ $type ] ) ) {
			$file['error'] = sprintf(
				'%s photos cannot be uploaded: location data cannot be removed from this format on this server. '
					. 'Export the photo as JPEG and upload that instead.',
				self::REFUSED_TYPES[ $type ]
			);
		}

		return $file;
	}

	/**
	 * Strip metadata from a freshly uploaded image.
	 *
	 * Fails closed: if the metadata cannot be removed (the file is
	 * unreadable or empty, its structure cannot be parsed, or the cleaned
	 * copy cannot be written) the upload is refused and the file deleted,
	 * so a photo is never published with its location data still in it.
	 *
	 * WordPress hands the returned array straight back to its caller, and
	 * every caller (media_handle_upload(), media_handle_sideload() and the
	 * REST attachments controller) treats an 'error' key as a failed upload.
	 *
	 * @param array{file: string, url: string, type: string} $upload The stored upload.
	 *
	 * @return array{file: string, url: string, type: string}|array{error: string}
	 */
	public function strip_uploaded_image( array $upload ): array {
		if ( empty( $upload['file'] ) || empty( $upload['type'] ) ) {
			return $upload;
		}

		$result  = RAE_Image_Metadata_Stripper::strip_file( $upload['file'], $upload['type'] );
		$outcome = self::outcome_for( $result, $upload );

		if ( isset( $outcome['error'] ) ) {
			// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- operational warning worth keeping in the server log.
			error_log(
				sprintf(
					'RAE upload privacy: could not strip metadata from %s (%s); upload refused.',
					wp_basename( $upload['file'] ),
					$upload['type']
				)
			);
		}

		return $outcome;
	}

	/**
	 * Decide what to hand back to WordPress for a strip result.
	 *
	 * Pure apart from deleting the refused file, so it can be tested
	 * without WordPress. On 'failed' only the path WordPress passed in is
	 * deleted, and only if it is a regular file; the returned array holds
	 * nothing but the error, so no stale file or URL can be used.
	 *
	 * @param string                                         $result The result of RAE_Image_Metadata_Stripper::strip_file().
	 * @param array{file: string, url: string, type: string} $upload The stored upload.
	 *
	 * @return array{file: string, url: string, type: string}|array{error: string}
	 */
	public static function outcome_for( string $result, array $upload ): array {
		if ( 'failed' !== $result ) {
			return $upload;
		}

		if ( is_file( $upload['file'] ) && ! is_link( $upload['file'] ) ) {
			wp_delete_file( $upload['file'] );
		}

		// phpcs:disable Generic.Files.LineLength.MaxExceeded -- the message must stay one string literal for translation.
		$message = __( 'This image could not be cleaned of its metadata (such as location data), so it was not uploaded. Try re-saving or exporting it as a JPEG, PNG or WebP and upload it again.', 'rae-portfolio' );
		// phpcs:enable Generic.Files.LineLength.MaxExceeded

		return array( 'error' => $message );
	}
}
