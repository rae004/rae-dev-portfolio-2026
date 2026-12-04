<?php
/**
 * Tests for RAE_API_Params.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-api-params.php
 */

define( 'RAE_API_PARAMS_STANDALONE', true );

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/utilities/class-rae-api-params.php';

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

function s( $per_page, $page = null, $orderby = null, $order = null, array $defaults = array(), ?array $allowed = null ): array {
	return null === $allowed
		? RAE_API_Params::sanitize( $per_page, $page, $orderby, $order, $defaults )
		: RAE_API_Params::sanitize( $per_page, $page, $orderby, $order, $defaults, $allowed );
}

echo "per_page\n";
check( 'missing: default 10', s( null )['per_page'], 10 );
check( 'missing: caller default', s( null, null, null, null, array( 'per_page' => 50 ) )['per_page'], 50 );
check( 'a default above the cap is capped', s( null, null, null, null, array( 'per_page' => 500 ) )['per_page'], 100 );
check( '20', s( '20' )['per_page'], 20 );
check( 'int 20', s( 20 )['per_page'], 20 );
check( '100', s( '100' )['per_page'], 100 );
check( '101 is capped', s( '101' )['per_page'], 100 );
check( '500 is capped', s( '500' )['per_page'], 100 );
check( 'huge number is capped or defaulted, never above 100', s( '99999999999999999999' )['per_page'] <= 100, true );
check( '0 gives the default', s( '0' )['per_page'], 10 );
check( '-5 gives the default', s( '-5' )['per_page'], 10 );
check( 'non-numeric gives the default', s( 'abc' )['per_page'], 10 );
check( 'float text gives the default', s( '1.5' )['per_page'], 10 );
check( 'array gives the default', s( array( 5 ) )['per_page'], 10 );

echo "page\n";
check( 'missing', s( null )['page'], 1 );
check( '3', s( null, '3' )['page'], 3 );
check( '0', s( null, '0' )['page'], 1 );
check( '-2', s( null, '-2' )['page'], 1 );
check( 'junk', s( null, 'x' )['page'], 1 );

echo "order\n";
check( 'missing: desc', s( null )['order'], 'desc' );
check( 'asc', s( null, null, null, 'asc' )['order'], 'asc' );
check( 'ASC', s( null, null, null, 'ASC' )['order'], 'asc' );
check( 'Desc', s( null, null, null, 'Desc' )['order'], 'desc' );
check( 'junk gives the default', s( null, null, null, 'asc; DROP' )['order'], 'desc' );
check( 'junk gives a caller default', s( null, null, null, 'x', array( 'order' => 'ASC' ) )['order'], 'asc' );
check( 'bad caller default gives desc', s( null, null, null, 'x', array( 'order' => 'sideways' ) )['order'], 'desc' );

echo "orderby\n";
check( 'missing: date', s( null )['orderby'], 'date' );
foreach ( RAE_API_Params::DEFAULT_ORDERBY as $field ) {
	check( "allowed: $field", s( null, null, $field )['orderby'], $field );
}
foreach ( array( 'rand', 'meta_value', 'post__in', 'author', 'comment_count', 'title, rand()', 'DATE', '', 'date title' ) as $field ) {
	check( "refused: $field", s( null, null, $field )['orderby'], 'date' );
}
check( 'array refused', s( null, null, array( 'rand' ) )['orderby'], 'date' );
check( 'caller default used', s( null, null, 'rand', null, array( 'orderby' => 'title' ) )['orderby'], 'title' );
check( 'caller default not in the list falls back', s( null, null, null, null, array( 'orderby' => 'rand' ) )['orderby'], 'date' );
check( 'controller list extends', s( null, null, 'meta_value', null, array(), array( 'date', 'meta_value' ) )['orderby'], 'meta_value' );
check( 'controller list narrows', s( null, null, 'title', null, array(), array( 'date' ) )['orderby'], 'date' );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
