<?php
/**
 * Client IP
 *
 * Works out which address a REST request came from, for rate limiting.
 *
 * Every request reaches this server through CloudFront, which appends the
 * address it accepted the connection from to X-Forwarded-For. That last
 * entry is the only one a caller cannot choose: anything before it, and
 * every other "real IP" header, is whatever the caller typed.
 *
 * The contact form does not call WordPress from the visitor's browser. The
 * contact Lambda does, so all visitors would share the Lambda's address and
 * one rate-limit bucket. The Lambda therefore names the visitor in the
 * request body (`client_ip`; CloudFront does not pass custom headers on the
 * API path), and the bucket is the pair (caller, named visitor). A caller
 * can only ever split its own bucket this way, never fill someone else's.
 *
 * @package RAE_Portfolio
 * @since 1.12.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_CLIENT_IP_STANDALONE' ) ) {
	exit;
}

/**
 * Client IP
 *
 * @package RAE_Portfolio
 * @since 1.12.0
 */
class RAE_Client_IP {

	/**
	 * The address that connected to CloudFront (or to this server, when
	 * there is no CloudFront in front, as in local development).
	 *
	 * @param array $server Request variables in the shape of $_SERVER.
	 *
	 * @return string
	 */
	public static function connecting_ip( array $server ): string {
		$forwarded = isset( $server['HTTP_X_FORWARDED_FOR'] ) ? (string) $server['HTTP_X_FORWARDED_FOR'] : '';
		if ( '' !== $forwarded ) {
			$entries = explode( ',', $forwarded );
			$last    = trim( (string) end( $entries ) );
			if ( false !== filter_var( $last, FILTER_VALIDATE_IP ) ) {
				return $last;
			}
		}

		$remote = isset( $server['REMOTE_ADDR'] ) ? trim( (string) $server['REMOTE_ADDR'] ) : '';
		if ( false !== filter_var( $remote, FILTER_VALIDATE_IP ) ) {
			return $remote;
		}

		return '127.0.0.1';
	}

	/**
	 * The visitor a relaying caller (the contact Lambda) says it is acting
	 * for, or an empty string when the value is not one IP address.
	 *
	 * @param mixed $relayed The `client_ip` request parameter.
	 *
	 * @return string
	 */
	public static function relayed_ip( $relayed ): string {
		$relayed = is_string( $relayed ) ? trim( $relayed ) : '';

		return false !== filter_var( $relayed, FILTER_VALIDATE_IP ) ? $relayed : '';
	}

	/**
	 * The identity to count rate-limit attempts against.
	 *
	 * @param array $server  Request variables in the shape of $_SERVER.
	 * @param mixed $relayed The `client_ip` request parameter, if any.
	 *
	 * @return string
	 */
	public static function rate_limit_identity( array $server, $relayed = '' ): string {
		$identity = self::connecting_ip( $server );
		$relayed  = self::relayed_ip( $relayed );

		return '' !== $relayed ? $identity . '|' . $relayed : $identity;
	}
}
