<?php
/**
 * Tests for RAE_Public_Surface.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-public-surface.php
 */

define( 'RAE_PUBLIC_SURFACE_STANDALONE', true );

// The WordPress functions the constructor calls; hooks are recorded.
$rae_hooks = array();
function add_filter( $hook, $callback, $priority = 10, $args = 1 ) {
	global $rae_hooks;
	$rae_hooks[ $hook ] = $priority;
}
function add_action( $hook, $callback, $priority = 10, $args = 1 ) {
	add_filter( $hook, $callback, $priority, $args );
}

// State for hide_attachment_pages(), set by each case below.
$rae_state = array();
function is_attachment() {
	return $GLOBALS['rae_state']['attachment'];
}
function is_404() {
	return $GLOBALS['wp_query']->is_404;
}
function is_user_logged_in() {
	return $GLOBALS['rae_state']['logged_in'];
}
function status_header( $code ) {
	$GLOBALS['rae_state']['status'] = $code;
}
function nocache_headers() {
	$GLOBALS['rae_state']['nocache'] = true;
}
function remove_action( $hook, $callback ) {
	$GLOBALS['rae_state']['removed'] = "$hook:$callback";
}
class Rae_Fake_Query {
	public $is_404 = false;
	public function set_404() {
		$this->is_404 = true;
	}
}
function rae_request( bool $attachment, bool $logged_in, bool $not_found = false ): array {
	$GLOBALS['rae_state'] = array(
		'attachment' => $attachment,
		'logged_in'  => $logged_in,
	);
	$GLOBALS['wp_query']         = new Rae_Fake_Query();
	$GLOBALS['wp_query']->is_404 = $not_found;
	( new RAE_Public_Surface() )->hide_attachment_pages();
	return $GLOBALS['rae_state'] + array( 'is_404' => $GLOBALS['wp_query']->is_404 );
}

$rae_theme = __DIR__ . '/../wp-content/themes/rae-portfolio';
require $rae_theme . '/includes/theme/class-rae-public-surface.php';

$rae_passed = 0;
$rae_failed = 0;

function check( string $label, bool $ok ): void {
	global $rae_passed, $rae_failed;
	if ( $ok ) {
		++$rae_passed;
		echo "  ok    $label\n";
	} else {
		++$rae_failed;
		echo "  FAIL  $label\n";
	}
}

$public = array(
	'/',
	'/wp/v2',
	'/wp/v2/resume',
	'/wp/v2/resume/(?P<id>\d+)',
	'/wp/v2/skills',
	'/wp/v2/skills/(?P<id>\d+)',
	'/wp/v2/software-projects',
	'/wp/v2/software-projects/(?P<id>\d+)',
	'/wp/v2/media-projects',
	'/wp/v2/media-projects/(?P<id>\d+)',
	'/wp/v2/photo-collections',
	'/wp/v2/photo-collections/(?P<id>\d+)',
	'/wp/v2/photo-collections/(?P<id>\d+)/photos',
	'/wp/v2/social-links',
	'/wp/v2/recaptcha/status',
	'/wp/v2/recaptcha/verify',
	'/wp/v2/posts',
	'/wp/v2/posts/(?P<id>[\d]+)',
);

$private = array(
	'/wp/v2/posts/(?P<parent>[\d]+)/revisions',
	'/wp/v2/posts/(?P<id>[\d]+)/autosaves',
	'/wp/v2/media',
	'/wp/v2/media/(?P<id>[\d]+)',
	'/wp/v2/media/(?P<id>[\d]+)/post-process',
	'/wp/v2/search',
	'/wp/v2/pages',
	'/wp/v2/comments',
	'/wp/v2/users',
	'/wp/v2/users/(?P<id>[\d]+)',
	'/wp/v2/types',
	'/wp/v2/taxonomies',
	'/wp/v2/settings',
	'/wp/v2/skills-extra',
	'/wp/v2/resumes',
	'/oembed/1.0',
	'/oembed/1.0/embed',
	'/batch/v1',
	'/wp-site-health/v1/tests/background-updates',
	'/wp-block-editor/v1/url-details',
);

$routes = array_fill_keys( array_merge( $public, $private ), 1 );

echo "Anonymous request\n";
$anon = RAE_Public_Surface::filter_endpoints( $routes, false );
foreach ( $public as $route ) {
	check( "kept     $route", isset( $anon[ $route ] ) );
}
foreach ( $private as $route ) {
	check( "removed  $route", ! isset( $anon[ $route ] ) );
}
check( 'nothing else changed', count( $anon ) === count( $public ) );

echo "Signed-in request\n";
check( 'nothing removed', RAE_Public_Surface::filter_endpoints( $routes, true ) === $routes );

// Every endpoint the theme registers must be on the public list, or the
// frontend loses it. Reads the route registrations from the API classes.
echo "Theme endpoints are all public\n";
$rae_found = 0;
foreach ( glob( $rae_theme . '/includes/api/class-rae-*-api.php' ) as $file ) {
	$source = file_get_contents( $file );
	if ( ! str_contains( $source, 'register_rest_route' ) ) {
		continue;
	}
	$endpoint = null;
	if ( preg_match( '/\$endpoint\s*=\s*\'([a-z-]+)\'/', $source, $m ) ) {
		$endpoint = $m[1];
	}
	preg_match_all( '/register_rest_route\(\s*[^,]+,\s*([^,]+),/', $source, $calls );
	foreach ( $calls[1] as $expression ) {
		if ( preg_match( '/^\'(\/[a-z-]+)/', trim( $expression ), $m ) ) {
			$base = $m[1];
		} elseif ( null !== $endpoint && str_contains( $expression, '$this->endpoint' ) ) {
			$base = '/' . $endpoint;
		} else {
			check( basename( $file ) . ": could not read route `$expression`", false );
			continue;
		}
		++$rae_found;
		check( basename( $file ) . ": /wp/v2$base is public", RAE_Public_Surface::is_public_route( '/wp/v2' . $base ) );
	}
}
check( 'found the theme\'s route registrations', $rae_found >= 10 );

echo "Upload pages\n";
$r = rae_request( true, false );
check( 'anonymous visitor gets a 404', $r['is_404'] && 404 === ( $r['status'] ?? null ) && ! empty( $r['nocache'] ) );
check( 'and no redirect to the upload\'s address', 'template_redirect:redirect_canonical' === ( $r['removed'] ?? null ) );
$r = rae_request( true, true );
check( 'signed-in user sees the page', ! $r['is_404'] && ! isset( $r['status'], $r['removed'] ) );
$r = rae_request( false, false );
check( 'other pages are left alone', ! $r['is_404'] && ! isset( $r['status'], $r['removed'] ) );
$r = rae_request( false, false, true );
check( 'a "not found" is not redirected to a guessed address', 'template_redirect:redirect_canonical' === ( $r['removed'] ?? null ) );
$r = rae_request( false, true, true );
check( 'signed-in "not found" keeps WordPress\'s behaviour', ! isset( $r['removed'] ) );

echo "Hooks\n";
$rae_surface = new RAE_Public_Surface();
check( 'REST filter registered', isset( $rae_hooks['rest_endpoints'] ) );
check( 'attachment pages handled before redirect_canonical', 1 === ( $rae_hooks['template_redirect'] ?? null ) );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
