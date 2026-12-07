<?php
/**
 * Tests for RAE_Resume_Order.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-resume-order.php
 */

define( 'RAE_RESUME_ORDER_STANDALONE', true );

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/utilities/class-rae-resume-order.php';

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

function entry( int $id, string $start, string $end, bool $current = false ): array {
	return array(
		'id'      => $id,
		'current' => $current,
		'start'   => $start,
		'end'     => $end,
	);
}

function ids( array $entries ): array {
	return array_column( RAE_Resume_Order::sort( $entries ), 'id' );
}

echo "order\n";
check( 'empty list', ids( array() ), array() );
check(
	'current role first, then most recently ended',
	ids(
		array(
			entry( 1, '2003-01-01', '2007-06-30' ),
			entry( 2, '2026-01-05', '', true ),
			entry( 3, '2021-06-01', '2023-04-30' ),
			entry( 4, '2024-10-01', '2025-12-31' ),
		)
	),
	array( 2, 4, 3, 1 )
);
check(
	'a current role comes first whatever its dates',
	ids(
		array(
			entry( 1, '2024-10-01', '2025-12-31' ),
			entry( 2, '2010-01-01', '', true ),
		)
	),
	array( 2, 1 )
);
check(
	'two current roles: the one started most recently first',
	ids(
		array(
			entry( 1, '2020-01-01', '', true ),
			entry( 2, '2026-01-05', '', true ),
		)
	),
	array( 2, 1 )
);
check(
	'a current role with a stale end date still sorts as current',
	ids(
		array(
			entry( 1, '2024-10-01', '2025-12-31' ),
			entry( 2, '2020-01-01', '2021-01-01', true ),
		)
	),
	array( 2, 1 )
);
check(
	'the same end date: the one started most recently first',
	ids(
		array(
			entry( 1, '2015-10-01', '2021-05-31' ),
			entry( 2, '2017-03-01', '2021-05-31' ),
		)
	),
	array( 2, 1 )
);
check(
	'a past role with no end date comes last',
	ids(
		array(
			entry( 1, '2001-01-01', '' ),
			entry( 2, '2003-01-01', '2007-06-30' ),
		)
	),
	array( 2, 1 )
);

echo "stable across requests\n";
$same = array(
	entry( 5, '2020-01-01', '2021-01-01' ),
	entry( 9, '2020-01-01', '2021-01-01' ),
	entry( 7, '2020-01-01', '2021-01-01' ),
);
check( 'equal dates fall back to the newest ID', ids( $same ), array( 9, 7, 5 ) );
check( 'the input order does not matter', ids( array_reverse( $same ) ), array( 9, 7, 5 ) );

echo "pages cut from the order\n";
$eleven = array();
for ( $i = 1; $i <= 11; $i++ ) {
	$eleven[] = entry( $i, sprintf( '20%02d-01-01', $i ), sprintf( '20%02d-12-31', $i ) );
}
$eleven[10]['current'] = true;
$ordered               = ids( $eleven );
check( 'the current role is first on page one', array_slice( $ordered, 0, 10 )[0], 11 );
check( 'page one holds the ten most recent', array_slice( $ordered, 0, 10 ), array( 11, 10, 9, 8, 7, 6, 5, 4, 3, 2 ) );
check( 'page two holds the oldest', array_slice( $ordered, 10, 10 ), array( 1 ) );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
