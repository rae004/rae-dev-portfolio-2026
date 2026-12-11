<?php
/**
 * Re-create the resized files of every image in the media library as WebP
 * at quality 75, the way new uploads are made (RAE_Image_Output).
 *
 * Run through reencode-photo-sizes.sh (wp eval-file). Pass "dry-run" to
 * report without changing anything.
 *
 * Covers every image attachment (JPEG, PNG, AVIF and WebP). GIF and other
 * formats are skipped.
 *
 * For each image, WordPress rebuilds the resized files from the uploaded
 * original (wp_generate_attachment_metadata), which also hands the new files
 * to the media offload plugin. An original that is only in the media bucket
 * is fetched to this server's disk first. The original is never changed or
 * removed.
 * The old resized files are left where they are, so a page that still holds
 * an old URL keeps working; they are no longer listed by WordPress.
 *
 * Safe to re-run: an image done once is marked (post meta
 * _rae_webp_reencoded = the quality used) and skipped. The mark is only set
 * when every resized file is WebP afterwards. An image that has no resized
 * files at all (smaller than the smallest size) is marked too.
 *
 * @package RAE_Portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

require_once ABSPATH . 'wp-admin/includes/image.php';

const RAE_REENCODE_META = '_rae_webp_reencoded';

$rae_dry_run = in_array( 'dry-run', $args ?? array(), true );
$rae_quality = RAE_Image_Output::WEBP_QUALITY;

if ( ! function_exists( 'imagewebp' ) ) {
	WP_CLI::error( 'This server cannot write WebP (GD imagewebp is missing).' );
}

// Every image in the media library: collection photos and covers, featured
// images, project galleries and anything else the site can serve.
$rae_ids = get_posts(
	array(
		'post_type'      => 'attachment',
		'post_status'    => 'any',
		'post_mime_type' => 'image',
		'posts_per_page' => -1,
		'fields'         => 'ids',
		'orderby'        => 'ID',
		'order'          => 'ASC',
	)
);
$rae_ids = array_map( 'intval', $rae_ids );

// "only=12,34" limits the run to those images (to try one before the rest).
foreach ( $args ?? array() as $rae_arg ) {
	if ( 0 === strpos( $rae_arg, 'only=' ) ) {
		$rae_only = array_map( 'intval', explode( ',', substr( $rae_arg, 5 ) ) );
		$rae_ids  = array_values( array_intersect( $rae_ids, $rae_only ) );
	}
}

$rae_uploads = wp_get_upload_dir();

$rae_counts = array(
	'skipped_done'  => 0,
	'skipped_other' => 0,
	'converted'     => 0,
	'failed'        => 0,
);

foreach ( $rae_ids as $rae_id ) {
	$rae_done_at = (int) get_post_meta( $rae_id, RAE_REENCODE_META, true );
	if ( $rae_done_at === $rae_quality ) {
		++$rae_counts['skipped_done'];
		continue;
	}

	// Only the formats RAE_Image_Output writes as WebP (and WebP itself). The
	// rest would be rebuilt as they were, for nothing, and could lose sizes.
	if ( ! in_array( get_post_mime_type( $rae_id ), array_merge( RAE_Image_Output::SOURCE_TYPES, array( 'image/webp' ) ), true ) ) {
		++$rae_counts['skipped_other'];
		continue;
	}

	$rae_file         = get_attached_file( $rae_id );
	$rae_old_attached = (string) get_post_meta( $rae_id, '_wp_attached_file', true );
	if ( ! $rae_file || ! file_exists( $rae_file ) || ! wp_attachment_is_image( $rae_id ) || false !== strpos( $rae_old_attached, '://' ) ) {
		++$rae_counts['skipped_other'];
		WP_CLI::warning( "Image $rae_id: original file is missing or not an image; skipped." );
		continue;
	}

	if ( $rae_dry_run ) {
		++$rae_counts['converted'];
		continue;
	}

	// The original is only in the media bucket, not on this server's disk (the
	// offload plugin then answers with an s3:// path). WordPress must rebuild
	// from a file on disk, or it records s3:// paths; so fetch it first.
	if ( false !== strpos( $rae_file, '://' ) ) {
		$rae_local = $rae_uploads['basedir'] . '/' . $rae_old_attached;
		if ( ! wp_mkdir_p( dirname( $rae_local ) ) || ! copy( $rae_file, $rae_local ) ) {
			++$rae_counts['failed'];
			WP_CLI::warning( "Image $rae_id: could not fetch the original from the media bucket; nothing changed." );
			continue;
		}
		$rae_file = $rae_local;
	}

	$rae_old_meta = wp_get_attachment_metadata( $rae_id );

	// WordPress scaled this one down on upload (very large original).
	// Rebuilding would lose the link to the real original, so leave it.
	// (An image named as its own original is not scaled: that is a stale value.)
	if ( is_array( $rae_old_meta ) && ! empty( $rae_old_meta['original_image'] ) && wp_basename( $rae_file ) !== $rae_old_meta['original_image'] ) {
		++$rae_counts['skipped_other'];
		WP_CLI::warning( "Image $rae_id: was scaled on upload; skipped." );
		continue;
	}

	$rae_new_meta = wp_generate_attachment_metadata( $rae_id, $rae_file );

	if ( empty( $rae_new_meta ) || ! is_array( $rae_new_meta ) ) {
		++$rae_counts['failed'];
		WP_CLI::warning( "Image $rae_id: WordPress could not rebuild the resized files; nothing changed." );
		continue;
	}

	// Every resized file must be WebP and on disk, or the image is not marked.
	// WordPress also must not return fewer sizes than the image had (a write
	// that failed leaves a size missing from the result).
	$rae_dir = dirname( $rae_file );
	$rae_bad = array();
	// The stored path must stay a plain path in the same folder with the same
	// name; only the extension may change (a JPEG gets a full-size WebP copy).
	// An s3:// path here is the bug that damaged records on dev.
	$rae_strip    = static fn( $path ) => preg_replace( '/\.[^.\/]+$/', '', (string) $path );
	$rae_new_file = (string) ( $rae_new_meta['file'] ?? '' );
	if ( false !== strpos( $rae_new_file, '://' ) || $rae_strip( $rae_old_meta['file'] ?? '' ) !== $rae_strip( $rae_new_file ) ) {
		$rae_bad[] = 'file path changed';
	}
	foreach ( array_diff_key( $rae_old_meta['sizes'] ?? array(), $rae_new_meta['sizes'] ?? array() ) as $rae_size => $rae_unused ) {
		$rae_bad[] = $rae_size . ' (missing)';
	}
	foreach ( $rae_new_meta['sizes'] ?? array() as $rae_size => $rae_info ) {
		if ( 'image/webp' !== ( $rae_info['mime-type'] ?? '' ) || ! file_exists( $rae_dir . '/' . $rae_info['file'] ) ) {
			$rae_bad[] = $rae_size;
		}
	}
	if ( $rae_bad ) {
		// Keep what was there before; the new files stay on disk unused.
		// WordPress has already saved its new records by now, so put both back.
		update_post_meta( $rae_id, '_wp_attached_file', $rae_old_attached );
		if ( is_array( $rae_old_meta ) ) {
			wp_update_attachment_metadata( $rae_id, $rae_old_meta );
		}
		++$rae_counts['failed'];
		WP_CLI::warning( "Image $rae_id: sizes not written as WebP (" . implode( ', ', $rae_bad ) . '); left as they were.' );
		continue;
	}

	wp_update_attachment_metadata( $rae_id, $rae_new_meta );
	update_post_meta( $rae_id, RAE_REENCODE_META, (string) $rae_quality );
	++$rae_counts['converted'];
}

WP_CLI::log(
	sprintf(
		'%s%d images: %d already done, %d %s, %d skipped (other format or no original), %d failed.',
		$rae_dry_run ? '[dry run] ' : '',
		count( $rae_ids ),
		$rae_counts['skipped_done'],
		$rae_counts['converted'],
		$rae_dry_run ? 'would be re-encoded' : 're-encoded',
		$rae_counts['skipped_other'],
		$rae_counts['failed']
	)
);

if ( $rae_counts['failed'] > 0 ) {
	WP_CLI::halt( 1 );
}
