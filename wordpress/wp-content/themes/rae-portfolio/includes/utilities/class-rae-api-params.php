<?php
/**
 * REST list parameters
 *
 * Bounds the paging and ordering parameters of the list endpoints. Free of
 * WordPress so it can be tested standalone.
 *
 * @package RAE_Portfolio
 * @since 1.13.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_API_PARAMS_STANDALONE' ) ) {
	exit;
}

/**
 * RAE API params
 *
 * @package RAE_Portfolio
 * @since 1.13.0
 */
class RAE_API_Params {

	/**
	 * Largest page a list endpoint serves (the photo endpoints cap the same).
	 */
	const MAX_PER_PAGE = 100;

	/**
	 * Fields a list may be ordered by unless a controller says otherwise.
	 */
	const DEFAULT_ORDERBY = array( 'date', 'modified', 'title', 'menu_order', 'id', 'ID' );

	/**
	 * Clean the common list parameters.
	 *
	 * @param mixed    $per_page        Requested page size.
	 * @param mixed    $page            Requested page number.
	 * @param mixed    $orderby         Requested sort field.
	 * @param mixed    $order           Requested direction.
	 * @param array    $defaults        Defaults: per_page, page, orderby, order.
	 * @param string[] $allowed_orderby Sort fields that may be used.
	 *
	 * @return array{per_page: int, page: int, orderby: string, order: string}
	 */
	public static function sanitize(
		$per_page,
		$page,
		$orderby,
		$order,
		array $defaults = array(),
		array $allowed_orderby = self::DEFAULT_ORDERBY
	): array {
		$default_per_page = self::positive_int( $defaults['per_page'] ?? null ) ?? 10;
		$default_per_page = min( $default_per_page, self::MAX_PER_PAGE );

		$default_orderby = $defaults['orderby'] ?? 'date';
		if ( ! in_array( $default_orderby, $allowed_orderby, true ) ) {
			$default_orderby = $allowed_orderby[0] ?? 'date';
		}

		$default_order = strtolower( (string) ( $defaults['order'] ?? 'desc' ) );
		if ( ! in_array( $default_order, array( 'asc', 'desc' ), true ) ) {
			$default_order = 'desc';
		}

		$order = is_string( $order ) ? strtolower( $order ) : '';

		return array(
			'per_page' => min( self::positive_int( $per_page ) ?? $default_per_page, self::MAX_PER_PAGE ),
			'page'     => self::positive_int( $page ) ?? ( self::positive_int( $defaults['page'] ?? null ) ?? 1 ),
			'orderby'  => is_string( $orderby ) && in_array( $orderby, $allowed_orderby, true ) ? $orderby : $default_orderby,
			'order'    => in_array( $order, array( 'asc', 'desc' ), true ) ? $order : $default_order,
		);
	}

	/**
	 * A whole number of at least 1, or null (missing, zero, negative, not numeric).
	 *
	 * @param mixed $value Value to read.
	 */
	private static function positive_int( $value ): ?int {
		if ( is_int( $value ) ) {
			return $value >= 1 ? $value : null;
		}
		if ( is_string( $value ) && 1 === preg_match( '/^\d{1,9}$/', $value ) && (int) $value >= 1 ) {
			return (int) $value;
		}
		return null;
	}
}
