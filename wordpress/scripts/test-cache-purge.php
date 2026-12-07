<?php
/**
 * Tests for RAE_Cache_Purge: which saves ask for a purge.
 *
 * Standalone: needs only PHP, no WordPress and no AWS.
 *
 *   php wordpress/scripts/test-cache-purge.php
 */

define( 'RAE_CACHE_PURGE_STANDALONE', true );

require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/theme/class-rae-cache-purge.php';

$rae_failed = 0;

function check( string $label, bool $ok ): void {
	global $rae_failed;
	echo ( $ok ? '  ok    ' : '  FAIL  ' ) . $label . "\n";
	$rae_failed += $ok ? 0 : 1;
}

/** Whether a post of this type going from $old to $new status asks for a purge. */
function post_change( string $type, string $new_status, string $old_status ): bool {
	$purge = new RAE_Cache_Purge();
	$purge->on_post_status( $new_status, $old_status, (object) array( 'post_type' => $type ) );
	return $purge->pending;
}

/** Whether saving this option asks for a purge. */
function option_saved( string $option ): bool {
	$purge = new RAE_Cache_Purge();
	$purge->on_option_saved( $option );
	return $purge->pending;
}

foreach ( RAE_Cache_Purge::POST_TYPES as $type ) {
	check( "editing a published $type", post_change( $type, 'publish', 'publish' ) );
}
check( 'first publish of a draft', post_change( 'skill', 'publish', 'draft' ) );
check( 'unpublishing', post_change( 'skill', 'draft', 'publish' ) );
check( 'moving a published post to the trash', post_change( 'resume', 'trash', 'publish' ) );
check( 'saving a draft does not', ! post_change( 'skill', 'draft', 'draft' ) );
check( 'a revision or autosave does not', ! post_change( 'revision', 'inherit', 'new' ) );
check( 'a page (not served by the API) does not', ! post_change( 'page', 'publish', 'publish' ) );

foreach ( RAE_Cache_Purge::OPTIONS as $option ) {
	check( "saving the $option setting", option_saved( $option ) );
}
check( 'saving another setting does not', ! option_saved( 'blogname' ) );

// Without the wp-config.php constants nothing is sent, and nothing breaks.
$purge = new RAE_Cache_Purge();
$purge->on_option_saved( 'rae_social_links' );
$purge->flush();
check( 'flush without the constants does nothing', true === $purge->pending );

echo $rae_failed > 0 ? "\n$rae_failed failed\n" : "\nall passed\n";
exit( $rae_failed > 0 ? 1 : 0 );
