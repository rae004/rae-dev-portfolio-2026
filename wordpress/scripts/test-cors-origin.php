<?php
/**
 * Tests for the CORS origin decision in RAE_CORS_Handler.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-cors-origin.php
 */

define( 'RAE_CORS_STANDALONE', true );

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/theme/class-rae-cors-handler.php';

$rae_passed = 0;
$rae_failed = 0;

function check( string $label, $actual, $expected ): void {
	global $rae_passed, $rae_failed;
	if ( $actual === $expected ) {
		++$rae_passed;
		echo "  ok    $label\n";
	} else {
		++$rae_failed;
		echo "  FAIL  $label (got " . var_export( $actual, true ) . ', want ' . var_export( $expected, true ) . ")\n";
	}
}

$list = RAE_CORS_Handler::DEFAULT_ORIGINS;

echo "Allowed\n";
foreach ( $list as $origin ) {
	check( $origin, RAE_CORS_Handler::allowed_origin( $origin, $list ), $origin );
}

echo "Refused\n";
$refused = array(
	'missing (empty)'          => '',
	'literal null'             => 'null',
	'unrelated'                => 'https://evil.example',
	'suffix look-alike'        => 'https://rae-dev.com.evil.example',
	'prefix look-alike'        => 'https://evilrae-dev.com',
	'subdomain not listed'     => 'https://api-dev.rae-dev.com',
	'http instead of https'    => 'http://rae-dev.com',
	'https instead of http'    => 'https://localhost:5173',
	'other port'               => 'http://localhost:5174',
	'trailing slash'           => 'https://rae-dev.com/',
	'with path'                => 'https://rae-dev.com/x',
	'upper-case host'          => 'https://RAE-DEV.com',
	'userinfo trick'           => 'https://rae-dev.com@evil.example',
	'leading space'            => ' https://rae-dev.com',
);
foreach ( $refused as $label => $origin ) {
	check( $label, RAE_CORS_Handler::allowed_origin( $origin, $list ), null );
}
check( 'not a string', RAE_CORS_Handler::allowed_origin( null, $list ), null );
check( 'array', RAE_CORS_Handler::allowed_origin( array( 'https://rae-dev.com' ), $list ), null );
check( 'empty allow-list', RAE_CORS_Handler::allowed_origin( 'https://rae-dev.com', array() ), null );
check( 'extra origin from a filter', RAE_CORS_Handler::allowed_origin( 'https://x.example', array( 'https://x.example' ) ), 'https://x.example' );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
