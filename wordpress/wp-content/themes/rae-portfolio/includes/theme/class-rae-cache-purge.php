<?php
/**
 * Cache purge on save
 *
 * Clears the cached REST API responses in CloudFront when content is saved,
 * so an edit shows on the site in seconds instead of after the 3-minute cache
 * time (documentation/api_caching_plan.md).
 *
 * One invalidation of every path is sent to this environment's WordPress
 * distribution, at the end of the request, with AWS's own PHP library. The
 * key belongs to an IAM user that may do nothing else, and is read from three
 * constants in wp-config.php:
 *
 *   RAE_CACHE_PURGE_KEY_ID           access key ID
 *   RAE_CACHE_PURGE_SECRET           secret access key
 *   RAE_CACHE_PURGE_DISTRIBUTION_ID  the WordPress CloudFront distribution
 *
 * Without them (local Docker, or a server where they are not set yet) nothing
 * is sent and the edit shows when the cache time runs out, as before. A call
 * that fails is logged and never interrupts the save.
 *
 * Design: GitHub issue #408.
 *
 * @package RAE_Portfolio
 * @since 1.12.0
 */

// Prevent direct access. The standalone test loads this file without WordPress.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_CACHE_PURGE_STANDALONE' ) ) {
	exit;
}

/**
 * Cache purge on save
 *
 * @package RAE_Portfolio
 * @since 1.12.0
 */
class RAE_Cache_Purge {

	/**
	 * Post types whose content the REST API serves.
	 */
	const POST_TYPES = array( 'resume', 'skill', 'software-project', 'media-project', 'photo-collection', 'post' );

	/**
	 * Settings the REST API serves (Social Links, reCAPTCHA).
	 */
	const OPTIONS = array( 'rae_social_links', 'rae_recaptcha_settings' );

	/**
	 * Whether something that visitors can see changed during this request.
	 *
	 * @var bool
	 */
	private bool $pending = false;

	/**
	 * Returns the key and distribution, or null when they are not set. Replaceable for tests.
	 *
	 * @var callable
	 */
	private $read_config;

	/**
	 * Sends the invalidation. Receives the configuration. Replaceable for tests.
	 *
	 * @var callable
	 */
	private $send;

	/**
	 * Constructor
	 *
	 * @param callable|null $read_config Returns array{key_id:string,secret:string,distribution_id:string}|null.
	 * @param callable|null $send        Receives that array and sends the invalidation.
	 */
	public function __construct( ?callable $read_config = null, ?callable $send = null ) {
		$this->read_config = $read_config ?? array( self::class, 'config_from_constants' );
		$this->send        = $send ?? array( self::class, 'send_invalidation' );

		if ( function_exists( 'add_action' ) ) {
			add_action( 'transition_post_status', array( $this, 'on_post_status' ), 10, 3 );
			add_action( 'deleted_post', array( $this, 'on_post_deleted' ), 10, 2 );
			add_action( 'updated_option', array( $this, 'on_option_saved' ), 10, 1 );
			add_action( 'added_option', array( $this, 'on_option_saved' ), 10, 1 );
			// After every save handler has run, so one request sends one purge.
			add_action( 'shutdown', array( $this, 'flush' ) );
		}
	}

	/**
	 * Whether a change to a post changes what the REST API serves.
	 *
	 * Only published content is public, so the change counts when the post is
	 * published before it, after it, or both (an edit, a first publish, an
	 * unpublish, a move to the trash). Drafts, autosaves and revisions never
	 * count: a revision has its own post type and a draft is not published.
	 *
	 * @param mixed $post_type  The post's type.
	 * @param mixed $new_status Status after the change.
	 * @param mixed $old_status Status before the change.
	 */
	public static function post_change_is_public( $post_type, $new_status, $old_status ): bool {
		if ( ! in_array( $post_type, self::POST_TYPES, true ) ) {
			return false;
		}
		return 'publish' === $new_status || 'publish' === $old_status;
	}

	/**
	 * A post was created or its status or content changed.
	 *
	 * @param mixed $new_status Status after the change.
	 * @param mixed $old_status Status before the change.
	 * @param mixed $post       The post (WP_Post).
	 */
	public function on_post_status( $new_status, $old_status, $post ): void {
		$post_type = is_object( $post ) && isset( $post->post_type ) ? $post->post_type : '';
		if ( self::post_change_is_public( $post_type, $new_status, $old_status ) ) {
			$this->pending = true;
		}
	}

	/**
	 * A post was deleted for good.
	 *
	 * @param mixed $post_id The post's ID (unused).
	 * @param mixed $post    The post as it was (WP_Post).
	 */
	public function on_post_deleted( $post_id, $post = null ): void {
		unset( $post_id );
		$post_type = is_object( $post ) && isset( $post->post_type ) ? $post->post_type : '';
		$status    = is_object( $post ) && isset( $post->post_status ) ? $post->post_status : '';
		if ( self::post_change_is_public( $post_type, '', $status ) ) {
			$this->pending = true;
		}
	}

	/**
	 * A setting was saved.
	 *
	 * @param mixed $option The option's name.
	 */
	public function on_option_saved( $option ): void {
		if ( in_array( $option, self::OPTIONS, true ) ) {
			$this->pending = true;
		}
	}

	/**
	 * Whether a purge is waiting to be sent.
	 */
	public function is_pending(): bool {
		return $this->pending;
	}

	/**
	 * End of the request: send one purge if anything public changed.
	 */
	public function flush(): void {
		if ( ! $this->pending ) {
			return;
		}
		$this->pending = false;

		$config = ( $this->read_config )();
		if ( null === $config ) {
			return;
		}

		try {
			( $this->send )( $config );
		} catch ( \Throwable $error ) {
			// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- the only record of a failed purge.
			error_log( 'RAE cache purge failed: ' . $error->getMessage() );
		}
	}

	/**
	 * Read the key and distribution from wp-config.php.
	 *
	 * @return array{key_id:string,secret:string,distribution_id:string}|null Null unless all three are set.
	 */
	public static function config_from_constants(): ?array {
		$values = array();
		foreach ( array(
			'key_id'          => 'RAE_CACHE_PURGE_KEY_ID',
			'secret'          => 'RAE_CACHE_PURGE_SECRET',
			'distribution_id' => 'RAE_CACHE_PURGE_DISTRIBUTION_ID',
		) as $name => $constant ) {
			$value = defined( $constant ) ? constant( $constant ) : '';
			if ( ! is_string( $value ) || '' === $value ) {
				return null;
			}
			$values[ $name ] = $value;
		}
		return $values;
	}

	/**
	 * Ask CloudFront to drop every cached path of the distribution.
	 *
	 * @param array{key_id:string,secret:string,distribution_id:string} $config Key and distribution.
	 *
	 * @throws \RuntimeException When AWS's PHP library is not installed.
	 */
	public static function send_invalidation( array $config ): void {
		$autoload = dirname( __DIR__, 2 ) . '/vendor/autoload.php';
		if ( ! class_exists( '\Aws\CloudFront\CloudFrontClient' ) && is_readable( $autoload ) ) {
			require_once $autoload;
		}
		if ( ! class_exists( '\Aws\CloudFront\CloudFrontClient' ) ) {
			throw new \RuntimeException( 'the AWS library is not installed (vendor/ is missing from the theme)' );
		}

		$client = new \Aws\CloudFront\CloudFrontClient(
			array(
				'version'     => '2020-05-31',
				// CloudFront is a global service; its API is signed for us-east-1.
				'region'      => 'us-east-1',
				'credentials' => array(
					'key'    => $config['key_id'],
					'secret' => $config['secret'],
				),
				// The save is waiting on this call: give up quickly.
				'http'        => array(
					'connect_timeout' => 3,
					'timeout'         => 5,
				),
				'retries'     => 0,
			)
		);

		$client->createInvalidation(
			array(
				'DistributionId'    => $config['distribution_id'],
				'InvalidationBatch' => array(
					'CallerReference' => uniqid( 'rae-save-', true ),
					'Paths'           => array(
						'Quantity' => 1,
						'Items'    => array( '/*' ),
					),
				),
			)
		);
	}
}
