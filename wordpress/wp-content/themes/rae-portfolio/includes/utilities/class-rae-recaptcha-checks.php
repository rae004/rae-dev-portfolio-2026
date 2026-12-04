<?php
/**
 * reCAPTCHA response checks
 *
 * Pure comparisons applied to Google's siteverify answer, kept free of
 * WordPress so they can be tested standalone.
 *
 * A v3 token is minted in the visitor's browser on a frontend host and is
 * bound to one action. Google reports both back, so a token minted for a
 * different action, or on a page served from some other host, is refused.
 *
 * @package RAE_Portfolio
 * @since 1.13.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_RECAPTCHA_CHECKS_STANDALONE' ) ) {
	exit;
}

/**
 * RAE reCAPTCHA checks
 *
 * @package RAE_Portfolio
 * @since 1.13.0
 */
class RAE_ReCaptcha_Checks {

	/**
	 * Hosts the frontend is served from, plus localhost for development.
	 * Matches the frontend origins in the CloudFront CORS policy.
	 */
	const DEFAULT_HOSTNAMES = array(
		'rae-dev.com',
		'www.rae-dev.com',
		'dev.rae-dev.com',
		'localhost',
	);

	/**
	 * Whether Google's action equals the requested one (exact, case-sensitive).
	 *
	 * @param mixed $returned  The `action` in Google's response.
	 * @param mixed $requested The action the caller asked to verify.
	 */
	public static function action_matches( $returned, $requested ): bool {
		return is_string( $returned ) && is_string( $requested )
			&& '' !== $requested && hash_equals( $requested, $returned );
	}

	/**
	 * Whether Google's hostname is one of the allowed hosts. A missing or
	 * empty hostname is refused. Compared exactly (case-insensitive), so a
	 * look-alike host never matches.
	 *
	 * @param mixed    $returned The `hostname` in Google's response.
	 * @param string[] $allowed  Allowed hostnames.
	 */
	public static function hostname_allowed( $returned, array $allowed ): bool {
		if ( ! is_string( $returned ) || '' === $returned ) {
			return false;
		}
		$returned = strtolower( $returned );
		foreach ( $allowed as $host ) {
			if ( is_string( $host ) && '' !== $host && strtolower( $host ) === $returned ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Whether the siteverify answer is for the requested action and an
	 * allowed host.
	 *
	 * @param array    $result    Decoded siteverify response.
	 * @param string   $requested The action the caller asked to verify.
	 * @param string[] $allowed   Allowed hostnames.
	 */
	public static function response_matches( array $result, string $requested, array $allowed ): bool {
		return self::action_matches( $result['action'] ?? null, $requested )
			&& self::hostname_allowed( $result['hostname'] ?? null, $allowed );
	}
}
