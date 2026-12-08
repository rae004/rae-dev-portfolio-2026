<?php
/**
 * Cache purge on save
 *
 * When published content is saved, asks CloudFront to drop the cached REST API
 * responses (one invalidation of every path, at the end of the request), so
 * the edit shows in seconds instead of after the 3-minute cache time.
 *
 * Uses AWS's PHP library and the key of an IAM user that may do nothing else,
 * set in wp-config.php as RAE_CACHE_PURGE_KEY_ID, RAE_CACHE_PURGE_SECRET and
 * RAE_CACHE_PURGE_DISTRIBUTION_ID. Without all three, nothing is sent.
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
 */
class RAE_Cache_Purge {

	const POST_TYPES = array( 'resume', 'skill', 'software-project', 'media-project', 'photo-collection', 'post' );
	const OPTIONS    = array( 'rae_social_links', 'rae_recaptcha_settings' );

	/**
	 * Whether something visitors can see changed during this request.
	 *
	 * @var bool
	 */
	public bool $pending = false;

	/**
	 * Constructor
	 */
	public function __construct() {
		if ( function_exists( 'add_action' ) ) {
			add_action( 'transition_post_status', array( $this, 'on_post_status' ), 10, 3 );
			add_action( 'updated_option', array( $this, 'on_option_saved' ) );
			add_action( 'added_option', array( $this, 'on_option_saved' ) );
			add_action( 'shutdown', array( $this, 'flush' ) );
		}
	}

	/**
	 * A post changed. It is public if it is published before or after the change
	 * (an edit, a publish, an unpublish, a move to the trash). Drafts and
	 * revisions are not.
	 *
	 * @param mixed $new_status Status after the change.
	 * @param mixed $old_status Status before the change.
	 * @param mixed $post       The post.
	 */
	public function on_post_status( $new_status, $old_status, $post ): void {
		$is_served = is_object( $post ) && in_array( $post->post_type ?? '', self::POST_TYPES, true );
		if ( $is_served && ( 'publish' === $new_status || 'publish' === $old_status ) ) {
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
	 * End of the request: send one purge if anything public changed. A failed
	 * call is logged and never interrupts the save.
	 */
	public function flush(): void {
		$configured = defined( 'RAE_CACHE_PURGE_KEY_ID' ) && defined( 'RAE_CACHE_PURGE_SECRET' ) && defined( 'RAE_CACHE_PURGE_DISTRIBUTION_ID' );
		if ( ! $this->pending || ! $configured ) {
			return;
		}
		$this->pending = false;

		try {
			require_once dirname( __DIR__, 2 ) . '/vendor/autoload.php';
			$client = new \Aws\CloudFront\CloudFrontClient(
				array(
					'version'     => '2020-05-31',
					'region'      => 'us-east-1',
					'credentials' => array(
						'key'    => RAE_CACHE_PURGE_KEY_ID,
						'secret' => RAE_CACHE_PURGE_SECRET,
					),
					'http'        => array( 'timeout' => 5 ),
				)
			);
			$client->createInvalidation(
				array(
					'DistributionId'    => RAE_CACHE_PURGE_DISTRIBUTION_ID,
					'InvalidationBatch' => array(
						'CallerReference' => uniqid( 'rae-save-', true ),
						'Paths'           => array(
							'Quantity' => 1,
							'Items'    => array( '/*' ),
						),
					),
				)
			);
		} catch ( \Throwable $error ) {
			// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- the only record of a failed purge.
			error_log( 'RAE cache purge failed: ' . $error->getMessage() );
		}
	}
}
