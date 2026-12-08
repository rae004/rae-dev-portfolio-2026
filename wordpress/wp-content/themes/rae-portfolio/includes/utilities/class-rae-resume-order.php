<?php
/**
 * Resume order
 *
 * Puts resume entries in job-date order: current roles first, then the role
 * that ended most recently. Free of WordPress so it can be tested standalone.
 *
 * @package RAE_Portfolio
 * @since 0.30.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_RESUME_ORDER_STANDALONE' ) ) {
	exit;
}

/**
 * RAE resume order
 *
 * An entry is an array with:
 *   id      int    The post ID.
 *   current bool   Whether the role is held now.
 *   start   string Start date as YYYY-MM-DD, or '' when not set.
 *   end     string End date as YYYY-MM-DD, or '' when not set.
 *
 * @package RAE_Portfolio
 * @since 0.30.0
 */
class RAE_Resume_Order {

	/**
	 * Sort entries into job-date order.
	 *
	 * @param array[] $entries Entries as described on the class.
	 *
	 * @return array[] The same entries, ordered.
	 */
	public static function sort( array $entries ): array {
		usort( $entries, array( self::class, 'compare' ) );
		return $entries;
	}

	/**
	 * Compare two entries.
	 *
	 * Current roles come first, the one started most recently at the top.
	 * Past roles follow by end date, most recent first. Equal dates fall back
	 * to the start date and then the ID, so the order never depends on the
	 * order the entries arrived in: a list served a page at a time must be
	 * the same list on every request.
	 *
	 * @param array $a First entry.
	 * @param array $b Second entry.
	 *
	 * @return int Negative when $a comes first, positive when $b does.
	 */
	public static function compare( array $a, array $b ): int {
		if ( $a['current'] !== $b['current'] ) {
			return $a['current'] ? -1 : 1;
		}

		if ( ! $a['current'] ) {
			$by_end = strcmp( $b['end'], $a['end'] );
			if ( 0 !== $by_end ) {
				return $by_end;
			}
		}

		$by_start = strcmp( $b['start'], $a['start'] );
		if ( 0 !== $by_start ) {
			return $by_start;
		}

		return $b['id'] <=> $a['id'];
	}
}
