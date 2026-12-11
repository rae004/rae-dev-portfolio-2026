<?php
/**
 * Tests for RAE_Image_Output: resized copies of a JPEG are written as WebP at
 * quality 75, other formats and qualities are left to WordPress, and a WebP
 * made from a JPEG that carried GPS data carries none.
 *
 * Standalone: needs only PHP with the gd extension, no WordPress.
 *
 *   php wordpress/scripts/test-image-output.php
 */

foreach ( array( 'gd' ) as $rae_ext ) {
	if ( ! extension_loaded( $rae_ext ) ) {
		fwrite( STDERR, "The $rae_ext extension is required.\n" );
		exit( 2 );
	}
}

define( 'RAE_IMAGE_OUTPUT_STANDALONE', true );

// Tiny stand-ins for the WordPress functions the class uses.
$rae_filters = array();
function add_filter( string $hook, callable $callback ): void {
	global $rae_filters;
	$rae_filters[ $hook ] = $callback;
}

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/theme/class-rae-image-output.php';

$rae_passed = 0;
$rae_failed = 0;

function check( string $label, bool $ok ): void {
	global $rae_passed, $rae_failed;
	if ( $ok ) {
		++$rae_passed;
		echo "  ok    $label\n";
	} else {
		++$rae_failed;
		echo "  FAIL  $label\n";
	}
}

new RAE_Image_Output();

echo "registration\n";
check( 'hooks the output format', isset( $rae_filters['image_editor_output_format'] ) );
check( 'hooks the quality', isset( $rae_filters['wp_editor_set_quality'] ) );

$format  = $rae_filters['image_editor_output_format'];
$quality = $rae_filters['wp_editor_set_quality'];

echo "output format\n";
$out = $format( array() );
check( 'a JPEG is written as WebP', ( $out['image/jpeg'] ?? '' ) === 'image/webp' );

$out = $format( array( 'image/png' => 'image/png' ) );
check( 'a PNG is written as WebP', 'image/webp' === $out['image/png'] && 'image/webp' === $out['image/jpeg'] );
check( 'an AVIF is written as WebP', 'image/webp' === ( $out['image/avif'] ?? '' ) );
check( 'a GIF is left alone', ! isset( $out['image/gif'] ) );

check( 'a non-array value is tolerated', 'image/webp' === ( $format( null )['image/jpeg'] ?? '' ) );

echo "quality\n";
check( 'WebP is written at 75', 75 === $quality( 82, 'image/webp' ) );
check( 'JPEG keeps what WordPress asks for', 82 === $quality( 82, 'image/jpeg' ) );
check( 'PNG keeps what WordPress asks for', 90 === $quality( 90, 'image/png' ) );
check( 'no type keeps what WordPress asks for', 60 === $quality( 60 ) );

echo "no location data in the WebP\n";
// A JPEG carrying an APP1 (EXIF) segment with a GPS marker, as a phone writes it.
$img = imagecreatetruecolor( 48, 48 );
imagefill( $img, 0, 0, imagecolorallocate( $img, 200, 120, 40 ) );
ob_start();
imagejpeg( $img, null, 90 );
$jpeg    = (string) ob_get_clean();
$payload = "Exif\x00\x00MM\x00\x2a\x00\x00\x00\x08GPSLatitude 41.25N GPSLongitude 87.62W";
$app1    = "\xFF\xE1" . pack( 'n', strlen( $payload ) + 2 ) . $payload;
$tagged  = substr( $jpeg, 0, 2 ) . $app1 . substr( $jpeg, 2 );
check( 'the test JPEG carries the GPS text', false !== strpos( $tagged, 'GPSLatitude' ) );

$decoded = imagecreatefromstring( $tagged );
ob_start();
imagewebp( $decoded, null, RAE_Image_Output::WEBP_QUALITY );
$webp = (string) ob_get_clean();
check( 'the WebP is valid', 'RIFF' === substr( $webp, 0, 4 ) && 'WEBP' === substr( $webp, 8, 4 ) );
check( 'the WebP has no EXIF chunk', false === strpos( $webp, 'EXIF' ) );
check( 'the WebP has no XMP chunk', false === strpos( $webp, 'XMP ' ) );
check( 'the WebP has no GPS text', false === strpos( $webp, 'GPS' ) );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
