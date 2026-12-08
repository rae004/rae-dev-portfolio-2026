<?php
/**
 * Tests for RAE_REST_Content_Length.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-rest-content-length.php
 *
 * The class takes the two things it cannot do on the command line (send a
 * header, ask whether headers are sent) as callables, so the tests record
 * what it would have sent.
 */

define( 'RAE_REST_CONTENT_LENGTH_STANDALONE', true );

// The two WordPress functions start_buffer() calls.
function wp_unslash( $value ) {
	return $value;
}
function sanitize_text_field( $value ) {
	return trim( (string) $value );
}

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/theme/class-rae-rest-content-length.php';

$rae_passed = 0;
$rae_failed = 0;

function check( string $label, bool $ok, string $detail = '' ): void {
	global $rae_passed, $rae_failed;
	if ( $ok ) {
		++$rae_passed;
		echo "  ok    $label\n";
	} else {
		++$rae_failed;
		echo "  FAIL  $label" . ( '' !== $detail ? " ($detail)" : '' ) . "\n";
	}
}

function section( string $title ): void {
	echo "$title\n";
}

/**
 * Build the class with recording stand-ins.
 *
 * @param array $sent         Receives every header line the class sends.
 * @param bool  $headers_sent What headers_sent() should report.
 */
function subject( array &$sent, bool $headers_sent = false ): RAE_REST_Content_Length {
	return new RAE_REST_Content_Length(
		function ( string $line ) use ( &$sent ): void {
			$sent[] = $line;
		},
		function () use ( $headers_sent ): bool {
			return $headers_sent;
		}
	);
}

section( 'Which responses are measured' );
$sent = array();
check( 'GET is measured', subject( $sent )->should_buffer( 'GET', false ) );
check( 'lower-case get is measured', subject( $sent )->should_buffer( 'get', false ) );
foreach ( array( 'POST', 'HEAD', 'OPTIONS', 'PUT', 'DELETE', '' ) as $rae_method ) {
	check( "'$rae_method' is left alone", ! subject( $sent )->should_buffer( $rae_method, false ) );
}
check( 'left alone when PHP compresses output itself', ! subject( $sent )->should_buffer( 'GET', true ) );
check( 'left alone when headers are already sent', ! subject( $sent, true )->should_buffer( 'GET', false ) );

section( 'Measuring a body' );
$sent = array();
$body = '{"title":"Café ☕","n":1}';
$out  = subject( $sent )->measure( $body );
check( 'body is returned unchanged', $out === $body );
check( 'one header is sent', 1 === count( $sent ), (string) count( $sent ) );
check( 'length is counted in bytes, not characters', array( 'Content-Length: ' . strlen( $body ) ) === $sent && strlen( $body ) > mb_strlen( $body ), implode( ',', $sent ) );

$sent = array();
check( 'empty body is returned', '' === subject( $sent )->measure( '' ) );
check( 'no header for an empty body', array() === $sent );

$sent = array();
check( 'body is returned when headers are already sent', $body === subject( $sent, true )->measure( $body ) );
check( 'no header when headers are already sent', array() === $sent );

section( 'A whole request' );
$sent                      = array();
$_SERVER['REQUEST_METHOD'] = 'GET';
$level                     = ob_get_level();
ob_start(); // Stands in for the web server, and keeps the body out of the test output.
$returned = subject( $sent )->start_buffer( false );
$started  = ob_get_level() === $level + 2;
echo '[{"id":1},';
echo '{"id":2}]';
ob_end_flush(); // PHP does this at the end of a real request.
$received = ob_get_clean();
check( 'the "served" value is passed through', false === $returned );
check( 'a buffer is started for GET', $started );
check( 'the whole body reaches the server', '[{"id":1},{"id":2}]' === $received, $received );
check( 'Content-Length covers every echo', array( 'Content-Length: 19' ) === $sent, implode( ',', $sent ) );

$sent                      = array();
$_SERVER['REQUEST_METHOD'] = 'POST';
$level                     = ob_get_level();
$returned                  = subject( $sent )->start_buffer( true );
check( 'no buffer is started for POST', ob_get_level() === $level );
check( 'the "served" value is passed through for POST', true === $returned );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
