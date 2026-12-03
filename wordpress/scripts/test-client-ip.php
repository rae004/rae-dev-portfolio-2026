<?php
/**
 * Tests for RAE_Client_IP.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-client-ip.php
 */

define( 'RAE_CLIENT_IP_STANDALONE', true );

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/utilities/class-rae-client-ip.php';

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

$edge = '130.176.0.10'; // A CloudFront edge: what REMOTE_ADDR is in production.

echo "Connecting address\n";
check(
	'through CloudFront: the entry CloudFront appended',
	RAE_Client_IP::connecting_ip( array( 'HTTP_X_FORWARDED_FOR' => '203.0.113.7', 'REMOTE_ADDR' => $edge ) ),
	'203.0.113.7'
);
check(
	'a caller-supplied X-Forwarded-For entry is ignored',
	RAE_Client_IP::connecting_ip( array( 'HTTP_X_FORWARDED_FOR' => '1.2.3.4, 203.0.113.7', 'REMOTE_ADDR' => $edge ) ),
	'203.0.113.7'
);
check(
	'other "real IP" headers are ignored',
	RAE_Client_IP::connecting_ip(
		array(
			'HTTP_CF_CONNECTING_IP' => '1.2.3.4',
			'HTTP_X_REAL_IP'        => '1.2.3.4',
			'HTTP_X_FORWARDED_FOR'  => '203.0.113.7',
			'REMOTE_ADDR'           => $edge,
		)
	),
	'203.0.113.7'
);
check( 'IPv6', RAE_Client_IP::connecting_ip( array( 'HTTP_X_FORWARDED_FOR' => '2001:db8::1' ) ), '2001:db8::1' );
check( 'no X-Forwarded-For (local development)', RAE_Client_IP::connecting_ip( array( 'REMOTE_ADDR' => '172.18.0.1' ) ), '172.18.0.1' );
check(
	'a last entry that is not an address falls back to REMOTE_ADDR',
	RAE_Client_IP::connecting_ip( array( 'HTTP_X_FORWARDED_FOR' => '203.0.113.7, junk', 'REMOTE_ADDR' => $edge ) ),
	$edge
);
check( 'nothing usable', RAE_Client_IP::connecting_ip( array() ), '127.0.0.1' );

echo "Relayed visitor\n";
check( 'a valid address is accepted', RAE_Client_IP::relayed_ip( ' 198.51.100.9 ' ), '198.51.100.9' );
check( 'anything else is dropped', RAE_Client_IP::relayed_ip( '198.51.100.9, 1.1.1.1' ), '' );
check( 'absent', RAE_Client_IP::relayed_ip( null ), '' );
check( 'not a string', RAE_Client_IP::relayed_ip( array( '198.51.100.9' ) ), '' );

echo "Rate-limit identity\n";
$lambda    = array( 'HTTP_X_FORWARDED_FOR' => '54.0.0.1', 'REMOTE_ADDR' => $edge );
$visitor_a = RAE_Client_IP::rate_limit_identity( $lambda, '198.51.100.9' );
$visitor_b = RAE_Client_IP::rate_limit_identity( $lambda, '198.51.100.10' );
check( 'two visitors relayed by the same Lambda get different buckets', $visitor_a !== $visitor_b, true );
check( 'the same visitor gets the same bucket each time', $visitor_a, RAE_Client_IP::rate_limit_identity( $lambda, '198.51.100.9' ) );
check( 'a browser request is its connecting address', RAE_Client_IP::rate_limit_identity( array( 'HTTP_X_FORWARDED_FOR' => '203.0.113.7' ) ), '203.0.113.7' );
check(
	'someone else naming a visitor cannot reach that visitor\'s bucket',
	RAE_Client_IP::rate_limit_identity( array( 'HTTP_X_FORWARDED_FOR' => '203.0.113.66' ), '198.51.100.9' ) !== $visitor_a,
	true
);

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
