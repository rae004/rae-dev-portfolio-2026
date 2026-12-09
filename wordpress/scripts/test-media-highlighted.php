<?php
/**
 * Tests for the media project highlight flag (RAE_Meta_Utilities::get_flag_meta).
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-media-highlighted.php
 */

define( 'ABSPATH', __DIR__ . '/' );

// Post meta, keyed by post ID then meta key; stands in for the database.
$rae_meta = array();
function get_post_meta( $post_id, $key = '', $single = false ) {
	global $rae_meta;
	return $rae_meta[ $post_id ][ $key ] ?? '';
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

$rae_meta = array(
	1 => array( '_media_highlighted' => '1' ),
	2 => array( '_media_highlighted' => '0' ),
	3 => array(),
	4 => array( '_media_highlighted' => '' ),
);

echo "highlight flag\n";
check( 'checked box reads as true', RAE_Meta_Utilities::get_flag_meta( 1, '_media_highlighted' ), true );
check( 'unchecked box reads as false', RAE_Meta_Utilities::get_flag_meta( 2, '_media_highlighted' ), false );
check( 'a project that never saved the flag reads as false', RAE_Meta_Utilities::get_flag_meta( 3, '_media_highlighted' ), false );
check( 'an empty value reads as false', RAE_Meta_Utilities::get_flag_meta( 4, '_media_highlighted' ), false );
check( 'the result is a boolean, as the API returns it', is_bool( RAE_Meta_Utilities::get_flag_meta( 1, '_media_highlighted' ) ), true );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
