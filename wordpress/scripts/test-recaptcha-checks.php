<?php
/**
 * Tests for RAE_ReCaptcha_Checks.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-recaptcha-checks.php
 */

define( 'RAE_RECAPTCHA_CHECKS_STANDALONE', true );

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/utilities/class-rae-recaptcha-checks.php';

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

$hosts = RAE_ReCaptcha_Checks::DEFAULT_HOSTNAMES;

echo "Action\n";
check( 'same action', RAE_ReCaptcha_Checks::action_matches( 'page_view', 'page_view' ), true );
check( 'contact_form', RAE_ReCaptcha_Checks::action_matches( 'contact_form', 'contact_form' ), true );
check( 'different action', RAE_ReCaptcha_Checks::action_matches( 'page_view', 'contact_form' ), false );
check( 'case differs', RAE_ReCaptcha_Checks::action_matches( 'Page_View', 'page_view' ), false );
check( 'missing in the response', RAE_ReCaptcha_Checks::action_matches( null, 'page_view' ), false );
check( 'empty in the response', RAE_ReCaptcha_Checks::action_matches( '', 'page_view' ), false );
check( 'empty requested', RAE_ReCaptcha_Checks::action_matches( '', '' ), false );
check( 'not a string', RAE_ReCaptcha_Checks::action_matches( array( 'page_view' ), 'page_view' ), false );

echo "Hostname\n";
foreach ( array( 'rae-dev.com', 'www.rae-dev.com', 'dev.rae-dev.com', 'localhost', 'RAE-DEV.com' ) as $h ) {
	check( "allowed: $h", RAE_ReCaptcha_Checks::hostname_allowed( $h, $hosts ), true );
}
foreach ( array( 'rae-dev.com.evil.example', 'evilrae-dev.com', 'evil.example', 'api-dev.rae-dev.com', 'rae-dev.com:443', 'localhost.evil.example', ' rae-dev.com' ) as $h ) {
	check( "refused: $h", RAE_ReCaptcha_Checks::hostname_allowed( $h, $hosts ), false );
}
check( 'missing', RAE_ReCaptcha_Checks::hostname_allowed( null, $hosts ), false );
check( 'empty', RAE_ReCaptcha_Checks::hostname_allowed( '', $hosts ), false );
check( 'empty allow-list', RAE_ReCaptcha_Checks::hostname_allowed( 'rae-dev.com', array() ), false );
check( 'empty entry in the list never matches', RAE_ReCaptcha_Checks::hostname_allowed( '', array( '' ) ), false );
check( 'extra host from a filter', RAE_ReCaptcha_Checks::hostname_allowed( 'x.example', array( 'x.example' ) ), true );

echo "Whole response\n";
$ok = array( 'success' => true, 'score' => 0.9, 'action' => 'page_view', 'hostname' => 'dev.rae-dev.com' );
check( 'matching', RAE_ReCaptcha_Checks::response_matches( $ok, 'page_view', $hosts ), true );
check( 'wrong action', RAE_ReCaptcha_Checks::response_matches( $ok, 'contact_form', $hosts ), false );
check( 'wrong host', RAE_ReCaptcha_Checks::response_matches( array_merge( $ok, array( 'hostname' => 'evil.example' ) ), 'page_view', $hosts ), false );
check( 'no action key', RAE_ReCaptcha_Checks::response_matches( array( 'hostname' => 'rae-dev.com' ), 'page_view', $hosts ), false );
check( 'no hostname key', RAE_ReCaptcha_Checks::response_matches( array( 'action' => 'page_view' ), 'page_view', $hosts ), false );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
