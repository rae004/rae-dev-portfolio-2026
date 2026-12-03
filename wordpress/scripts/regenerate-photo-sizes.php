<?php
/**
 * Create the image sizes the Photos pages use for photos uploaded before
 * those sizes existed.
 *
 * Run through regenerate-photo-sizes.sh (wp eval-file). Pass "dry-run" to
 * report without changing anything.
 *
 * Covers every photo and cover of every photo collection. For each one,
 * WordPress creates whichever registered sizes are missing
 * (wp_update_image_subsizes), which also hands the new files to the media
 * offload plugin. Existing files are left alone, so a re-run does nothing.
 *
 * @package RAE_Portfolio
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

require_once ABSPATH . 'wp-admin/includes/image.php';

$rae_dry_run = in_array( 'dry-run', $args ?? array(), true );

$rae_ids = array();
foreach ( get_posts(
	array(
		'post_type'      => 'photo-collection',
		'post_status'    => 'any',
		'posts_per_page' => 500,
		'fields'         => 'ids',
	)
) as $rae_collection_id ) {
	$rae_cover = (int) get_post_thumbnail_id( $rae_collection_id );
	if ( $rae_cover ) {
		$rae_ids[ $rae_cover ] = true;
	}
	foreach ( RAE_Media_Gallery_Meta_Box::get_gallery_ids( $rae_collection_id, RAE_Media_Gallery_Meta_Box::PHOTO_COLLECTION_META_KEY ) as $rae_photo_id ) {
		$rae_ids[ $rae_photo_id ] = true;
	}
}
$rae_ids = array_keys( $rae_ids );

$rae_counts = array(
	'complete' => 0,
	'updated'  => 0,
	'failed'   => 0,
);

foreach ( $rae_ids as $rae_id ) {
	$rae_missing = array_keys( wp_get_missing_image_subsizes( $rae_id ) );
	if ( ! $rae_missing ) {
		++$rae_counts['complete'];
		continue;
	}

	if ( $rae_dry_run ) {
		++$rae_counts['updated'];
		continue;
	}

	$rae_result = wp_update_image_subsizes( $rae_id );
	if ( is_wp_error( $rae_result ) ) {
		++$rae_counts['failed'];
		WP_CLI::warning( "Photo $rae_id: " . $rae_result->get_error_message() );
		continue;
	}
	++$rae_counts['updated'];
}

WP_CLI::log(
	sprintf(
		'%s%d photos: %d already complete, %d %s, %d failed.',
		$rae_dry_run ? '[dry run] ' : '',
		count( $rae_ids ),
		$rae_counts['complete'],
		$rae_counts['updated'],
		$rae_dry_run ? 'would get new sizes' : 'given new sizes',
		$rae_counts['failed']
	)
);

if ( $rae_counts['failed'] > 0 ) {
	WP_CLI::halt( 1 );
}
