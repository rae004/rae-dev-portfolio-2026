<?php
/**
 * Tests for RAE_User_Privacy.
 *
 * Standalone: needs only PHP, no WordPress and no web server.
 *
 *   php wordpress/scripts/test-user-privacy.php
 */

define( 'RAE_USER_PRIVACY_STANDALONE', true );

// The WordPress functions the constructor calls; hooks are recorded.
$rae_hooks = array();
function add_filter( $hook, $callback, $priority = 10, $args = 1 ) {
	global $rae_hooks;
	$rae_hooks[ $hook ] = $priority;
}
function add_action( $hook, $callback, $priority = 10, $args = 1 ) {
	add_filter( $hook, $callback, $priority, $args );
}

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/theme/class-rae-user-privacy.php';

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

$routes = array(
	'/'                                    => 1,
	'/wp/v2'                               => 1,
	'/wp/v2/users'                         => 1,
	'/wp/v2/users/(?P<id>[\d]+)'           => 1,
	'/wp/v2/users/me'                      => 1,
	'/wp/v2/users/(?P<user_id>(?:[\d]+|me))/application-passwords' => 1,
	'/wp/v2/users-extra'                   => 1,
	'/wp/v2/skills'                        => 1,
	'/wp/v2/posts'                         => 1,
);

echo "Anonymous request\n";
$anon = RAE_User_Privacy::filter_endpoints( $routes, false );
check( 'users collection removed', ! isset( $anon['/wp/v2/users'] ) );
check( 'single user removed', ! isset( $anon['/wp/v2/users/(?P<id>[\d]+)'] ) );
check( 'users/me removed', ! isset( $anon['/wp/v2/users/me'] ) );
check( 'application passwords removed', ! isset( $anon['/wp/v2/users/(?P<user_id>(?:[\d]+|me))/application-passwords'] ) );
check( 'a route that only starts with the same letters is kept', isset( $anon['/wp/v2/users-extra'] ) );
check( 'other routes kept', isset( $anon['/wp/v2/skills'], $anon['/wp/v2/posts'], $anon['/'], $anon['/wp/v2'] ) );
check( 'exactly the four users routes removed', count( $anon ) === count( $routes ) - 4 );

echo "Signed-in request\n";
check( 'nothing removed', RAE_User_Privacy::filter_endpoints( $routes, true ) === $routes );

echo "Sitemap and hooks\n";
$privacy = new RAE_User_Privacy();
check( 'users sitemap provider dropped', false === $privacy->drop_users_sitemap( 'provider', 'users' ) );
check( 'other sitemap providers kept', 'provider' === $privacy->drop_users_sitemap( 'provider', 'posts' ) );
check( 'REST filter registered', isset( $rae_hooks['rest_endpoints'] ) );
check( 'author archives handled before redirect_canonical', 1 === ( $rae_hooks['template_redirect'] ?? null ) );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
