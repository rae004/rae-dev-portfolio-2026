<?php
/**
 * Tests for RAE_Cache_Purge.
 *
 * Standalone: needs only PHP, no WordPress and no AWS.
 *
 *   php wordpress/scripts/test-cache-purge.php
 *
 * The class takes the two things that reach outside it (reading the key from
 * wp-config.php, calling CloudFront) as callables, so the tests record what it
 * would have sent.
 */

define( 'RAE_CACHE_PURGE_STANDALONE', true );

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/theme/class-rae-cache-purge.php';

$rae_passed = 0;
$rae_failed = 0;

function check( string $label, bool $ok, string $detail = '' ): void {
	global $rae_passed, $rae_failed;
	if ( $ok ) {
		++$rae_passed;
		echo "  ok    $label\n";
	} else {
		++$rae_failed;
		echo "  FAIL  $label" . ( '' !== $detail ? " ($detail)" : '' ) . "\n";
	}
}

function section( string $title ): void {
	echo "\n$title\n";
}

const RAE_TEST_CONFIG = array(
	'key_id'          => 'AKIAEXAMPLE',
	'secret'          => 'example-secret',
	'distribution_id' => 'E123EXAMPLE',
);

/**
 * A purge object whose sends are recorded in $sent.
 *
 * @param array      $sent   Receives the configuration of every send.
 * @param array|null $config What wp-config.php holds; null for "not set".
 */
function purge_recording( array &$sent, ?array $config = RAE_TEST_CONFIG ): RAE_Cache_Purge {
	return new RAE_Cache_Purge(
		static fn() => $config,
		static function ( array $given ) use ( &$sent ): void {
			$sent[] = $given;
		}
	);
}

function post( string $type, string $status = 'publish' ): object {
	return (object) array(
		'post_type'   => $type,
		'post_status' => $status,
	);
}

section( 'Which post changes are public' );

foreach ( RAE_Cache_Purge::POST_TYPES as $type ) {
	check( "editing a published $type", RAE_Cache_Purge::post_change_is_public( $type, 'publish', 'publish' ) );
}
check( 'first publish of a draft', RAE_Cache_Purge::post_change_is_public( 'skill', 'publish', 'draft' ) );
check( 'unpublishing', RAE_Cache_Purge::post_change_is_public( 'skill', 'draft', 'publish' ) );
check( 'moving a published post to the trash', RAE_Cache_Purge::post_change_is_public( 'resume', 'trash', 'publish' ) );
check( 'saving a draft is not public', ! RAE_Cache_Purge::post_change_is_public( 'skill', 'draft', 'draft' ) );
check( 'a new auto-draft is not public', ! RAE_Cache_Purge::post_change_is_public( 'skill', 'auto-draft', 'new' ) );
check( 'a revision or autosave is not public', ! RAE_Cache_Purge::post_change_is_public( 'revision', 'inherit', 'new' ) );
check( 'an uploaded file is not public by itself', ! RAE_Cache_Purge::post_change_is_public( 'attachment', 'inherit', 'new' ) );
check( 'a page is not served by the API', ! RAE_Cache_Purge::post_change_is_public( 'page', 'publish', 'publish' ) );
check( 'emptying the trash is not public', ! RAE_Cache_Purge::post_change_is_public( 'skill', '', 'trash' ) );

section( 'One purge per request' );

$sent  = array();
$purge = purge_recording( $sent );
$purge->flush();
check( 'nothing is sent when nothing changed', array() === $sent );

$sent  = array();
$purge = purge_recording( $sent );
$purge->on_post_status( 'publish', 'publish', post( 'skill' ) );
check( 'a public change waits for the end of the request', $purge->is_pending() && array() === $sent );
$purge->flush();
check( 'then one purge is sent', 1 === count( $sent ) );
check( 'with the key and distribution from wp-config.php', RAE_TEST_CONFIG === $sent[0] );
$purge->flush();
check( 'and not a second time', 1 === count( $sent ) );

$sent  = array();
$purge = purge_recording( $sent );
$purge->on_post_status( 'publish', 'publish', post( 'skill' ) );
$purge->on_post_status( 'publish', 'draft', post( 'resume' ) );
$purge->on_option_saved( 'rae_social_links' );
$purge->flush();
check( 'several saves in one request send one purge', 1 === count( $sent ) );

section( 'What triggers a purge' );

$sent  = array();
$purge = purge_recording( $sent );
$purge->on_post_status( 'draft', 'draft', post( 'skill', 'draft' ) );
$purge->on_post_status( 'inherit', 'new', post( 'revision', 'inherit' ) );
$purge->on_option_saved( 'blogname' );
$purge->on_post_deleted( 7, post( 'skill', 'trash' ) );
$purge->flush();
check( 'drafts, revisions, other settings and emptying the trash do not', array() === $sent );

foreach ( RAE_Cache_Purge::OPTIONS as $option ) {
	$sent  = array();
	$purge = purge_recording( $sent );
	$purge->on_option_saved( $option );
	$purge->flush();
	check( "saving the $option setting does", 1 === count( $sent ) );
}

$sent  = array();
$purge = purge_recording( $sent );
$purge->on_post_deleted( 7, post( 'media-project', 'publish' ) );
$purge->flush();
check( 'deleting a published post for good does', 1 === count( $sent ) );

$sent  = array();
$purge = purge_recording( $sent );
$purge->on_post_status( 'publish', 'publish', null );
$purge->on_post_deleted( 7 );
$purge->flush();
check( 'a hook called without a post is ignored', array() === $sent );

section( 'Not configured, or the call fails' );

$sent  = array();
$purge = purge_recording( $sent, null );
$purge->on_post_status( 'publish', 'publish', post( 'skill' ) );
$purge->flush();
check( 'nothing is sent without the wp-config.php constants', array() === $sent );
check( 'and the request is not left pending', ! $purge->is_pending() );

check( 'config_from_constants is null when nothing is defined', null === RAE_Cache_Purge::config_from_constants() );

$logged  = ini_set( 'error_log', '/dev/null' );
$failing = new RAE_Cache_Purge(
	static fn() => RAE_TEST_CONFIG,
	static function (): void {
		throw new RuntimeException( 'AccessDenied' );
	}
);
$failing->on_post_status( 'publish', 'publish', post( 'skill' ) );
$threw = false;
try {
	$failing->flush();
} catch ( Throwable $error ) {
	$threw = true;
}
ini_set( 'error_log', (string) $logged );
check( 'a failed call does not break the save', ! $threw );

$missing_library = false;
if ( ! class_exists( '\Aws\CloudFront\CloudFrontClient' ) && ! is_readable( __DIR__ . '/../wp-content/themes/rae-portfolio/vendor/autoload.php' ) ) {
	try {
		RAE_Cache_Purge::send_invalidation( RAE_TEST_CONFIG );
	} catch ( RuntimeException $error ) {
		$missing_library = str_contains( $error->getMessage(), 'not installed' );
	}
	check( 'without the AWS library the reason is reported, not a fatal error', $missing_library );
}

define( 'RAE_CACHE_PURGE_KEY_ID', 'AKIAEXAMPLE' );
define( 'RAE_CACHE_PURGE_SECRET', 'example-secret' );
check( 'config_from_constants is null while one constant is missing', null === RAE_Cache_Purge::config_from_constants() );
define( 'RAE_CACHE_PURGE_DISTRIBUTION_ID', 'E123EXAMPLE' );
check( 'config_from_constants returns all three once set', RAE_TEST_CONFIG === RAE_Cache_Purge::config_from_constants() );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
