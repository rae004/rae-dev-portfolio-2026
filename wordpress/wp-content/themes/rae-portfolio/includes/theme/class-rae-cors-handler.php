<?php
/**
 * CORS Handler
 * Manages Cross-Origin Resource Sharing for REST API
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_CORS_STANDALONE' ) ) {
	exit;
}

/**
 * RAE CORS Handler
 *
 * Manages CORS headers for REST API responses. Only origins in the allow-list
 * get any CORS header. WordPress core's own handler, which echoes whatever
 * Origin the caller sends, is replaced.
 *
 * @package RAE_Portfolio
 * @since 1.0.0
 */
class RAE_CORS_Handler {

	/**
	 * Origins allowed to call the REST API from a browser.
	 * Matches the origins in the CloudFront CORS policy.
	 */
	const DEFAULT_ORIGINS = array(
		'http://localhost:5173',     // Vite dev server.
		'http://localhost:3000',     // Alternative dev server.
		'https://dev.rae-dev.com',   // Development environment.
		'https://rae-dev.com',       // Production environment.
		'https://www.rae-dev.com',   // Production, www host.
	);

	/**
	 * Constructor
	 */
	public function __construct() {
		add_action( 'rest_api_init', array( $this, 'add_cors_headers' ) );
	}

	/**
	 * Decide which origin, if any, may be echoed back.
	 *
	 * Exact string match against the list: a look-alike host, another scheme
	 * or port, an empty value or the literal "null" never matches.
	 *
	 * @param mixed    $origin  The request's Origin header value.
	 * @param string[] $allowed Allowed origins.
	 *
	 * @return string|null The origin to allow, or null for no CORS headers.
	 */
	public static function allowed_origin( $origin, array $allowed ): ?string {
		if ( ! is_string( $origin ) || '' === $origin ) {
			return null;
		}
		return in_array( $origin, $allowed, true ) ? $origin : null;
	}

	/**
	 * Replace core's CORS handling and answer preflight requests.
	 */
	public function add_cors_headers(): void {
		// Core echoes any Origin (with credentials) on every REST response.
		remove_filter( 'rest_pre_serve_request', 'rest_send_cors_headers' );
		add_filter( 'rest_pre_serve_request', array( $this, 'filter_serve_request' ) );

		$request_method = isset( $_SERVER['REQUEST_METHOD'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) : '';
		if ( 'OPTIONS' === $request_method ) {
			$this->send_headers( true );
			exit( 0 );
		}
	}

	/**
	 * Send CORS headers for a response; the value is passed through.
	 *
	 * @param mixed $served Whether the request has already been served.
	 *
	 * @return mixed
	 */
	public function filter_serve_request( $served ) {
		$this->send_headers( false );
		return $served;
	}

	/**
	 * Send the CORS headers for an allowed origin; nothing otherwise.
	 *
	 * @param bool $preflight Whether this answers an OPTIONS request.
	 */
	private function send_headers( bool $preflight ): void {
		$allowed = (array) apply_filters( 'rae_cors_allowed_origins', self::DEFAULT_ORIGINS );
		$origin  = isset( $_SERVER['HTTP_ORIGIN'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_ORIGIN'] ) ) : '';

		header( 'Vary: Origin', false );

		$match = self::allowed_origin( $origin, $allowed );
		if ( null === $match ) {
			return;
		}

		header( 'Access-Control-Allow-Origin: ' . $match );
		header( 'Access-Control-Allow-Methods: GET, POST, OPTIONS' );
		header( 'Access-Control-Allow-Headers: Content-Type, Authorization' );
		header( 'Access-Control-Allow-Credentials: true' );
		if ( $preflight ) {
			header( 'Access-Control-Max-Age: 86400' ); // 24 hours.
		}
	}
}
