<?php
/**
 * Photo collections sample seeder.
 *
 * Creates placeholder photos (generated with GD: no real photographs, nothing
 * downloaded) and three sample photo collections to build and test the Photos
 * pages against:
 *
 *   - "Sample: Large"  a wall-sized collection of mixed portrait, landscape
 *                      and square photos (60 by default)
 *   - "Sample: Small"  a handful of photos
 *   - "Sample: Empty"  no photos, to exercise the empty state
 *
 * Idempotent: placeholders are found again by a marker in post meta and
 * collections by slug, so re-running adds nothing new. Pass `reset` to delete
 * the sample collections and placeholder photos instead.
 *
 * Run via: ./wordpress/scripts/seed.sh [local|dev] photos [reset] [large=60]
 * Direct:  wp eval-file seed-photo-collections.php [reset] [large=60]
 *
 * (Plain words, not --flags: wp eval-file rejects options it does not know.)
 *
 * Not for prod: these are placeholders. Real collections are created by hand
 * in the WordPress admin.
 */

if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) {
	fwrite( STDERR, "Must run via wp eval-file.\n" );
	exit( 1 );
}

const RAE_SAMPLE_PHOTO_META  = '_rae_sample_photo';
const RAE_PHOTO_POST_TYPE    = 'photo-collection';
const RAE_PHOTO_IDS_META_KEY = '_photo_collection_photos';

if ( ! post_type_exists( RAE_PHOTO_POST_TYPE ) ) {
	WP_CLI::error( 'The photo-collection post type is not registered. Is the rae-portfolio theme active and up to date?' );
}
if ( ! function_exists( 'imagecreatetruecolor' ) ) {
	WP_CLI::error( 'PHP GD is required to generate the placeholder photos.' );
}

require_once ABSPATH . 'wp-admin/includes/image.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';

// wp eval-file passes extra arguments through as $args.
$rae_seed_args  = isset( $args ) && is_array( $args ) ? $args : array();
$rae_seed_reset = in_array( 'reset', $rae_seed_args, true );
$rae_seed_large = 60;
foreach ( $rae_seed_args as $rae_seed_arg ) {
	if ( preg_match( '/^large=(\d+)$/', $rae_seed_arg, $rae_seed_match ) ) {
		$rae_seed_large = max( 1, min( 400, (int) $rae_seed_match[1] ) );
	}
}

$rae_sample_collections = array(
	'sample-large' => array(
		'title' => 'Sample: Large',
		'order' => 1,
		'count' => $rae_seed_large,
	),
	'sample-small' => array(
		'title' => 'Sample: Small',
		'order' => 2,
		'count' => 5,
	),
	'sample-empty' => array(
		'title' => 'Sample: Empty',
		'order' => 3,
		'count' => 0,
	),
);

/**
 * Existing placeholder photos, keyed by their sample number.
 *
 * @return array<int, int> Sample number => attachment ID.
 */
function rae_sample_photos(): array {
	$ids = get_posts(
		array(
			'post_type'      => 'attachment',
			'post_status'    => 'inherit',
			'posts_per_page' => -1,
			'fields'         => 'ids',
			'meta_key'       => RAE_SAMPLE_PHOTO_META, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key
		)
	);

	$by_number = array();
	foreach ( $ids as $id ) {
		$by_number[ (int) get_post_meta( $id, RAE_SAMPLE_PHOTO_META, true ) ] = (int) $id;
	}
	return $by_number;
}

/**
 * Draw one placeholder photo: a two-colour gradient with a soft disc and the
 * sample number, so photos are easy to tell apart and to count on screen.
 *
 * @param int $number Sample number (1-based).
 *
 * @return string Path to a temporary JPEG.
 */
function rae_draw_sample_photo( int $number ): string {
	// Cycle through shapes a photo library really has: landscape, portrait,
	// square and panorama, at sizes large enough to produce every WordPress
	// sub-size and the "-scaled" variant.
	$shapes = array(
		array( 3000, 2000 ),
		array( 2000, 3000 ),
		array( 2800, 2100 ),
		array( 2400, 2400 ),
		array( 2100, 2800 ),
		array( 3200, 1800 ),
		array( 3600, 1500 ),
		array( 1800, 2700 ),
	);
	list( $width, $height ) = $shapes[ ( $number - 1 ) % count( $shapes ) ];

	$image = imagecreatetruecolor( $width, $height );

	// Deterministic colours from the number, spread around the hue wheel.
	$hue_a = ( $number * 47 ) % 360;
	$hue_b = ( $hue_a + 40 + ( $number * 13 ) % 80 ) % 360;
	$from  = rae_hsl_to_rgb( $hue_a, 0.55, 0.42 );
	$to    = rae_hsl_to_rgb( $hue_b, 0.60, 0.68 );

	for ( $y = 0; $y < $height; $y++ ) {
		$t     = $y / max( 1, $height - 1 );
		$color = imagecolorallocate(
			$image,
			(int) round( $from[0] + ( $to[0] - $from[0] ) * $t ),
			(int) round( $from[1] + ( $to[1] - $from[1] ) * $t ),
			(int) round( $from[2] + ( $to[2] - $from[2] ) * $t )
		);
		imageline( $image, 0, $y, $width, $y, $color );
	}

	// A translucent disc, off-centre, so cropping and scaling are visible.
	imagealphablending( $image, true );
	$disc   = imagecolorallocatealpha( $image, 255, 255, 255, 96 );
	$radius = (int) ( min( $width, $height ) * 0.55 );
	imagefilledellipse( $image, (int) ( $width * 0.62 ), (int) ( $height * 0.42 ), $radius, $radius, $disc );

	// The number, drawn large with the built-in font scaled up.
	$label      = (string) $number;
	$font       = 5;
	$glyph_w    = imagefontwidth( $font ) * strlen( $label );
	$glyph_h    = imagefontheight( $font );
	$scale      = max( 1, (int) ( min( $width, $height ) / 6 / $glyph_h ) );
	$stamp      = imagecreatetruecolor( $glyph_w, $glyph_h );
	$stamp_bg   = imagecolorallocate( $stamp, 0, 0, 0 );
	$stamp_text = imagecolorallocate( $stamp, 255, 255, 255 );
	imagefill( $stamp, 0, 0, $stamp_bg );
	imagecolortransparent( $stamp, $stamp_bg );
	imagestring( $stamp, $font, 0, 0, $label, $stamp_text );
	imagecopyresized(
		$image,
		$stamp,
		(int) ( ( $width - $glyph_w * $scale ) / 2 ),
		(int) ( ( $height - $glyph_h * $scale ) / 2 ),
		0,
		0,
		$glyph_w * $scale,
		$glyph_h * $scale,
		$glyph_w,
		$glyph_h
	);
	imagedestroy( $stamp );

	$path = wp_tempnam( 'rae-sample-photo' ) . '.jpg';
	imagejpeg( $image, $path, 82 );
	imagedestroy( $image );

	return $path;
}

/**
 * Convert HSL to RGB.
 *
 * @param float $h Hue in degrees.
 * @param float $s Saturation 0-1.
 * @param float $l Lightness 0-1.
 *
 * @return int[] Red, green, blue (0-255).
 */
function rae_hsl_to_rgb( float $h, float $s, float $l ): array {
	$c = ( 1 - abs( 2 * $l - 1 ) ) * $s;
	$x = $c * ( 1 - abs( fmod( $h / 60, 2 ) - 1 ) );
	$m = $l - $c / 2;

	if ( $h < 60 ) {
		$rgb = array( $c, $x, 0 );
	} elseif ( $h < 120 ) {
		$rgb = array( $x, $c, 0 );
	} elseif ( $h < 180 ) {
		$rgb = array( 0, $c, $x );
	} elseif ( $h < 240 ) {
		$rgb = array( 0, $x, $c );
	} elseif ( $h < 300 ) {
		$rgb = array( $x, 0, $c );
	} else {
		$rgb = array( $c, 0, $x );
	}

	return array(
		(int) round( ( $rgb[0] + $m ) * 255 ),
		(int) round( ( $rgb[1] + $m ) * 255 ),
		(int) round( ( $rgb[2] + $m ) * 255 ),
	);
}

/**
 * Add one placeholder photo to the media library.
 *
 * Every third photo is left without alt text on purpose, so the frontend's
 * fallback naming gets exercised.
 *
 * @param int $number Sample number (1-based).
 *
 * @return int Attachment ID.
 */
function rae_create_sample_photo( int $number ): int {
	$tmp  = rae_draw_sample_photo( $number );
	$file = array(
		'name'     => sprintf( 'sample-photo-%03d.jpg', $number ),
		'tmp_name' => $tmp,
	);

	$id = media_handle_sideload( $file, 0, sprintf( 'Sample photo %d', $number ) );
	if ( is_wp_error( $id ) ) {
		wp_delete_file( $tmp );
		WP_CLI::error( sprintf( 'Could not add sample photo %d: %s', $number, $id->get_error_message() ) );
	}

	update_post_meta( $id, RAE_SAMPLE_PHOTO_META, $number );
	if ( 0 !== $number % 3 ) {
		update_post_meta( $id, '_wp_attachment_image_alt', sprintf( 'Placeholder photo number %d', $number ) );
	}

	return (int) $id;
}

// =====================================================================
// Reset
// =====================================================================

if ( $rae_seed_reset ) {
	foreach ( array_keys( $rae_sample_collections ) as $slug ) {
		$post = get_page_by_path( $slug, OBJECT, RAE_PHOTO_POST_TYPE );
		if ( $post ) {
			wp_delete_post( $post->ID, true );
			WP_CLI::log( "Deleted collection: $slug" );
		}
	}
	$photos = rae_sample_photos();
	foreach ( $photos as $id ) {
		wp_delete_attachment( $id, true );
	}
	WP_CLI::success( sprintf( 'Removed %d placeholder photos and the sample collections.', count( $photos ) ) );
	return;
}

// =====================================================================
// Seed
// =====================================================================

$rae_needed = 0;
foreach ( $rae_sample_collections as $rae_collection ) {
	$rae_needed += $rae_collection['count'];
}

$rae_photos = rae_sample_photos();
$rae_made   = 0;
for ( $rae_n = 1; $rae_n <= $rae_needed; $rae_n++ ) {
	if ( isset( $rae_photos[ $rae_n ] ) ) {
		continue;
	}
	$rae_photos[ $rae_n ] = rae_create_sample_photo( $rae_n );
	++$rae_made;
	if ( 0 === $rae_made % 10 ) {
		WP_CLI::log( "  …$rae_made photos added" );
	}
}
ksort( $rae_photos );
WP_CLI::log( sprintf( 'Placeholder photos: %d added, %d already present.', $rae_made, count( $rae_photos ) - $rae_made ) );

$rae_next = 1;
foreach ( $rae_sample_collections as $slug => $rae_collection ) {
	$ids = array();
	for ( $i = 0; $i < $rae_collection['count']; $i++ ) {
		$ids[] = $rae_photos[ $rae_next++ ];
	}

	$existing = get_page_by_path( $slug, OBJECT, RAE_PHOTO_POST_TYPE );
	$post_id  = wp_insert_post(
		array(
			'ID'          => $existing ? $existing->ID : 0,
			'post_type'   => RAE_PHOTO_POST_TYPE,
			'post_name'   => $slug,
			'post_title'  => $rae_collection['title'],
			'post_status' => 'publish',
			'menu_order'  => $rae_collection['order'],
		),
		true
	);
	if ( is_wp_error( $post_id ) ) {
		WP_CLI::error( sprintf( 'Could not save collection %s: %s', $slug, $post_id->get_error_message() ) );
	}

	if ( $ids ) {
		update_post_meta( $post_id, RAE_PHOTO_IDS_META_KEY, $ids );
		// The second photo, so a cover that differs from the first photo is exercised.
		set_post_thumbnail( $post_id, $ids[ min( 1, count( $ids ) - 1 ) ] );
	} else {
		delete_post_meta( $post_id, RAE_PHOTO_IDS_META_KEY );
		delete_post_thumbnail( $post_id );
	}

	WP_CLI::log( sprintf( '%s collection: %s (%d photos)', $existing ? 'Updated' : 'Created', $slug, count( $ids ) ) );
}

WP_CLI::success( 'Sample photo collections are in place.' );
