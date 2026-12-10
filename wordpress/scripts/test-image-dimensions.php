<?php
/**
 * Tests for RAE_Meta_Utilities::get_image_dimensions (the featured image size
 * the REST API sends so the frontend can hold the image's space).
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-image-dimensions.php
 */

define( 'ABSPATH', __DIR__ . '/' );

// Attachments by ID: array( url, width, height ), as WordPress returns them.
$rae_images = array();
function wp_get_attachment_image_src( $attachment_id, $size = 'thumbnail' ) {
	global $rae_images;
	return $rae_images[ $attachment_id ] ?? false;
}

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/utilities/class-rae-meta-utilities.php';

$rae_passed = 0;
$rae_failed = 0;

function check( string $label, $actual, $expected ): void {
	global $rae_passed, $rae_failed;
	if ( $actual === $expected ) {
		++$rae_passed;
		echo "  ok    $label\n";
	} else {
		++$rae_failed;
		echo "  FAIL  $label (got " . json_encode( $actual ) . ', want ' . json_encode( $expected ) . ")\n";
	}
}

$rae_images = array(
	10 => array( 'https://x.test/a.jpg', 1600, 900, false ),
	11 => array( 'https://x.test/b.jpg', '640', '360', false ),
	12 => array( 'https://x.test/c.jpg', 0, 0, false ),
);
$unknown    = array(
	'width'  => null,
	'height' => null,
);

echo "image dimensions\n";
check( 'reads width and height of the full size', RAE_Meta_Utilities::get_image_dimensions( 10 ), array( 'width' => 1600, 'height' => 900 ) );
check( 'returns integers even when WordPress hands back strings', RAE_Meta_Utilities::get_image_dimensions( 11 ), array( 'width' => 640, 'height' => 360 ) );
check( 'no featured image (ID 0) is unknown', RAE_Meta_Utilities::get_image_dimensions( 0 ), $unknown );
check( 'an attachment WordPress cannot find is unknown', RAE_Meta_Utilities::get_image_dimensions( 99 ), $unknown );
check( 'a zero size is unknown, not 0 x 0', RAE_Meta_Utilities::get_image_dimensions( 12 ), $unknown );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
