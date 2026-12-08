<?php
/**
 * REST Content-Length
 *
 * Sends a Content-Length header on REST API GET responses.
 *
 * PHP streams REST responses to Apache, which sends them chunked with no
 * Content-Length. CloudFront only compresses a response whose Content-Length
 * it can read, so without this header every API response travels
 * uncompressed (a 115 KB resume list that would be 8 KB gzipped).
 *
 * The response is held in an output buffer until it is complete, measured,
 * and then released with the header set.
 *
 * Plan: documentation/archive/api_caching_plan.md (task 2.1).
 *
 * @package RAE_Portfolio
 * @since 1.11.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_REST_CONTENT_LENGTH_STANDALONE' ) ) {
	exit;
}

/**
 * REST Content-Length
 *
 * @package RAE_Portfolio
 * @since 1.11.0
 */
class RAE_REST_Content_Length {

	/**
	 * Sends one header line. Replaceable so the logic can be tested without a web server.
	 *
	 * @var callable
	 */
	private $send_header;

	/**
	 * Reports whether headers have already gone out. Replaceable for tests.
	 *
	 * @var callable
	 */
	private $headers_sent;

	/**
	 * Constructor
	 *
	 * @param callable|null $send_header  Receives a header line. Defaults to header().
	 * @param callable|null $headers_sent Returns true once headers are sent. Defaults to headers_sent().
	 */
	public function __construct( ?callable $send_header = null, ?callable $headers_sent = null ) {
		$this->send_header  = $send_header ?? 'header';
		$this->headers_sent = $headers_sent ?? 'headers_sent';

		if ( function_exists( 'add_filter' ) ) {
			// Early, so the buffer also holds output from filters that serve the response themselves.
			add_filter( 'rest_pre_serve_request', array( $this, 'start_buffer' ), 0 );
		}
	}

	/**
	 * Start buffering the response body when its length can be reported.
	 *
	 * @param bool $served Whether the request has already been served. Passed through unchanged.
	 *
	 * @return bool
	 */
	public function start_buffer( $served ) {
		$method = isset( $_SERVER['REQUEST_METHOD'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) : '';

		if ( $this->should_buffer( $method, (bool) ini_get( 'zlib.output_compression' ) ) ) {
			ob_start( array( $this, 'measure' ) );
		}

		return $served;
	}

	/**
	 * Decide whether a response should be buffered and measured.
	 *
	 * @param string $method           The HTTP request method.
	 * @param bool   $zlib_compression Whether PHP compresses output itself. If it does,
	 *                                 the length measured here would not be the length sent.
	 *
	 * @return bool
	 */
	public function should_buffer( string $method, bool $zlib_compression ): bool {
		if ( 'GET' !== strtoupper( $method ) ) {
			return false;
		}

		if ( $zlib_compression ) {
			return false;
		}

		return ! call_user_func( $this->headers_sent );
	}

	/**
	 * Output buffer callback: set Content-Length for the complete body, then release it.
	 *
	 * PHP calls this once, when the buffer is flushed at the end of the request.
	 *
	 * @param string $buffer The complete response body.
	 *
	 * @return string The body, unchanged.
	 */
	public function measure( $buffer ) {
		$buffer = (string) $buffer;

		if ( '' !== $buffer && ! call_user_func( $this->headers_sent ) ) {
			call_user_func( $this->send_header, 'Content-Length: ' . strlen( $buffer ) );
		}

		return $buffer;
	}
}
