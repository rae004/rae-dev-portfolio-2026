<?php
/**
 * Photo collections importer.
 *
 * Creates or updates photo collections from a folder of image files and a
 * collections.json that says which files go in which collection:
 *
 *   {
 *     "collections": [
 *       {
 *         "title":  "Studio Years",
 *         "slug":   "studio-years",
 *         "order":  1,
 *         "status": "draft",
 *         "cover":  "albums/07-studio-years/studio-years-004.jpg",
 *         "photos": [ "albums/07-studio-years/studio-years-001.jpg", ... ]
 *       }
 *     ]
 *   }
 *
 * Paths are relative to the folder. "cover" is optional (default: the first
 * photo) and "order" is the collection's position on the Photos page.
 * "status" is optional: "publish" shows the collection on the site and
 * "draft" keeps it off the site and out of the REST API. Left out, a new
 * collection is published and an existing one keeps the status it has, so a
 * re-run never republishes a collection that was set to Draft in the admin.
 *
 * Photos that are already in the media library (added there by hand, or by
 * an older upload) can be reused instead of uploaded again. List the folders
 * that hold your local copies of them at the top level:
 *
 *   { "match_existing": [ "albums/90-site-library/" ], "collections": [ ... ] }
 *
 * A file under one of those folders is matched to the attachment with the
 * same file name. One match: it is reused. None: the file is uploaded as
 * usual. More than one: the import stops before changing anything, because
 * it cannot tell which one is meant.
 *
 * Idempotent: each imported photo remembers the path it came from, so
 * re-running uploads nothing twice, and a photo used by two collections is
 * uploaded once. collections.json is the source of truth for a collection it
 * names: the collection's title, order, cover and photo list are replaced by
 * what the file says. Collections the file does not name are left alone, and
 * a photo dropped from the file is removed from the collection but stays in
 * the media library.
 *
 * Run via: ./wordpress/scripts/import-photos.sh [local|dev|prod] <folder> [dry-run]
 * Direct:  wp eval-file import-photo-collections.php dir=<folder> [dry-run]
 *
 * (Plain words, not --flags: wp eval-file rejects options it does not know.)
 */

if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) {
	fwrite( STDERR, "Must run via wp eval-file.\n" );
	exit( 1 );
}

const RAE_IMPORT_SOURCE_META   = '_rae_photo_import_source';
const RAE_IMPORT_POST_TYPE     = 'photo-collection';
const RAE_IMPORT_IDS_META_KEY  = '_photo_collection_photos';
const RAE_IMPORT_ALLOWED_TYPES = array( 'jpg', 'jpeg', 'png', 'webp' );
const RAE_IMPORT_STATUSES      = array( 'publish', 'draft' );

if ( ! post_type_exists( RAE_IMPORT_POST_TYPE ) ) {
	WP_CLI::error( 'The photo-collection post type is not registered. Is the rae-portfolio theme active and up to date?' );
}

require_once ABSPATH . 'wp-admin/includes/image.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';

// wp eval-file passes extra arguments through as $args.
$rae_import_args    = isset( $args ) && is_array( $args ) ? $args : array();
$rae_import_dry_run = in_array( 'dry-run', $rae_import_args, true );
$rae_import_dir     = '';
foreach ( $rae_import_args as $rae_import_arg ) {
	if ( 0 === strpos( $rae_import_arg, 'dir=' ) ) {
		$rae_import_dir = rtrim( substr( $rae_import_arg, 4 ), '/' );
	}
}

if ( '' === $rae_import_dir || ! is_dir( $rae_import_dir ) ) {
	WP_CLI::error( 'Pass the folder that holds collections.json: dir=<folder>' );
}
$rae_import_dir  = realpath( $rae_import_dir );
$rae_import_file = $rae_import_dir . '/collections.json';
if ( ! is_readable( $rae_import_file ) ) {
	WP_CLI::error( "No collections.json in $rae_import_dir" );
}

// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- a local file.
$rae_import_data = json_decode( (string) file_get_contents( $rae_import_file ), true );
if ( ! is_array( $rae_import_data ) || empty( $rae_import_data['collections'] ) || ! is_array( $rae_import_data['collections'] ) ) {
	WP_CLI::error( 'collections.json must be an object with a non-empty "collections" list.' );
}

/**
 * Resolve a path from collections.json to a real image file inside the
 * import folder, or explain why it cannot be used.
 *
 * @param string $dir      The import folder (already a real path).
 * @param mixed  $relative The path as written in collections.json.
 *
 * @return string|WP_Error Absolute path.
 */
function rae_import_resolve( string $dir, $relative ) {
	if ( ! is_string( $relative ) || '' === $relative ) {
		return new WP_Error( 'bad_path', 'a photo path is empty or not text' );
	}
	$path = realpath( $dir . '/' . $relative );
	if ( false === $path || ! is_file( $path ) ) {
		return new WP_Error( 'missing', "file not found: $relative" );
	}
	// Nothing outside the import folder, whatever the JSON says.
	if ( 0 !== strpos( $path, $dir . '/' ) ) {
		return new WP_Error( 'outside', "path leaves the import folder: $relative" );
	}
	if ( ! in_array( strtolower( pathinfo( $path, PATHINFO_EXTENSION ) ), RAE_IMPORT_ALLOWED_TYPES, true ) ) {
		return new WP_Error( 'type', "not a JPEG, PNG or WebP: $relative" );
	}
	return $path;
}

/**
 * Photos imported on earlier runs, keyed by the path they came from.
 *
 * @return array<string, int> Relative path => attachment ID.
 */
function rae_import_existing(): array {
	$ids = get_posts(
		array(
			'post_type'      => 'attachment',
			'post_status'    => 'inherit',
			'posts_per_page' => -1,
			'fields'         => 'ids',
			'meta_key'       => RAE_IMPORT_SOURCE_META, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key
		)
	);

	$by_source = array();
	foreach ( $ids as $id ) {
		$by_source[ (string) get_post_meta( $id, RAE_IMPORT_SOURCE_META, true ) ] = (int) $id;
	}
	return $by_source;
}

/**
 * Attachments already in the media library whose file has this name.
 *
 * @param string $filename File name with extension, no folder.
 *
 * @return int[] Attachment IDs.
 */
function rae_import_find_by_filename( string $filename ): array {
	global $wpdb;

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- a one-off lookup in a CLI script.
	$ids = $wpdb->get_col(
		$wpdb->prepare(
			"SELECT pm.post_id FROM {$wpdb->postmeta} pm
			JOIN {$wpdb->posts} p ON p.ID = pm.post_id AND p.post_type = 'attachment'
			WHERE pm.meta_key = '_wp_attached_file' AND ( pm.meta_value = %s OR pm.meta_value LIKE %s )",
			$filename,
			'%/' . $wpdb->esc_like( $filename )
		)
	);
	return array_map( 'intval', $ids );
}

/**
 * Whether a path from collections.json is under a "match_existing" folder.
 *
 * @param string   $relative The path as written in collections.json.
 * @param string[] $prefixes The match_existing folders.
 *
 * @return bool
 */
function rae_import_should_match( string $relative, array $prefixes ): bool {
	foreach ( $prefixes as $prefix ) {
		if ( 0 === strpos( $relative, rtrim( $prefix, '/' ) . '/' ) ) {
			return true;
		}
	}
	return false;
}

/**
 * Find a collection by slug whatever its status. A draft has to be found
 * too, or a re-run would create a second copy of it.
 *
 * @param string $slug The collection slug.
 *
 * @return WP_Post|null
 */
function rae_import_find_collection( string $slug ): ?WP_Post {
	$posts = get_posts(
		array(
			'post_type'      => RAE_IMPORT_POST_TYPE,
			'name'           => $slug,
			'post_status'    => array( 'publish', 'draft', 'pending', 'private', 'future' ),
			'posts_per_page' => 1,
		)
	);
	return $posts ? $posts[0] : null;
}

/**
 * Add one photo to the media library.
 *
 * @param string $path     Absolute path of the file to import.
 * @param string $relative Its path in collections.json, remembered on the attachment.
 *
 * @return int|WP_Error Attachment ID.
 */
function rae_import_photo( string $path, string $relative ) {
	// media_handle_sideload() moves the file it is given, so hand it a copy.
	$tmp = wp_tempnam( basename( $path ) );
	if ( ! copy( $path, $tmp ) ) {
		return new WP_Error( 'copy', "could not read $relative" );
	}

	$id = media_handle_sideload(
		array(
			'name'     => basename( $path ),
			'tmp_name' => $tmp,
		),
		0
	);
	if ( is_wp_error( $id ) ) {
		wp_delete_file( $tmp );
		return $id;
	}

	update_post_meta( $id, RAE_IMPORT_SOURCE_META, $relative );
	return (int) $id;
}

// =====================================================================
// Check everything before changing anything
// =====================================================================

$rae_import_problems = array();
$rae_import_slugs    = array();
$rae_import_known    = rae_import_existing();
$rae_import_matched  = array();

$rae_import_match = $rae_import_data['match_existing'] ?? array();
if ( ! is_array( $rae_import_match ) || array_filter( $rae_import_match, 'is_string' ) !== $rae_import_match ) {
	WP_CLI::error( '"match_existing" must be a list of folder paths.' );
}
foreach ( $rae_import_data['collections'] as $rae_i => $rae_collection ) {
	$rae_label = isset( $rae_collection['slug'] ) && is_string( $rae_collection['slug'] ) ? $rae_collection['slug'] : 'collection #' . ( $rae_i + 1 );

	if ( empty( $rae_collection['title'] ) || ! is_string( $rae_collection['title'] ) ) {
		$rae_import_problems[] = "$rae_label: missing title";
	}
	if ( empty( $rae_collection['slug'] ) || ! is_string( $rae_collection['slug'] ) || sanitize_title( $rae_collection['slug'] ) !== $rae_collection['slug'] ) {
		$rae_import_problems[] = "$rae_label: slug must be lowercase letters, numbers and hyphens";
	} elseif ( isset( $rae_import_slugs[ $rae_collection['slug'] ] ) ) {
		$rae_import_problems[] = "$rae_label: slug is used twice";
	} else {
		$rae_import_slugs[ $rae_collection['slug'] ] = true;
	}
	if ( isset( $rae_collection['status'] ) && ! in_array( $rae_collection['status'], RAE_IMPORT_STATUSES, true ) ) {
		$rae_import_problems[] = "$rae_label: status must be \"publish\" or \"draft\"";
	}
	if ( empty( $rae_collection['photos'] ) || ! is_array( $rae_collection['photos'] ) ) {
		$rae_import_problems[] = "$rae_label: no photos";
		continue;
	}

	$rae_paths = $rae_collection['photos'];
	if ( ! empty( $rae_collection['cover'] ) ) {
		$rae_paths[] = $rae_collection['cover'];
	}
	foreach ( $rae_paths as $rae_relative ) {
		$rae_resolved = rae_import_resolve( $rae_import_dir, $rae_relative );
		if ( is_wp_error( $rae_resolved ) ) {
			$rae_import_problems[] = "$rae_label: " . $rae_resolved->get_error_message();
			continue;
		}

		// Reuse a photo that is already in the media library, if asked to.
		if ( isset( $rae_import_known[ $rae_relative ] ) || ! rae_import_should_match( $rae_relative, $rae_import_match ) ) {
			continue;
		}
		$rae_matches = rae_import_find_by_filename( basename( $rae_relative ) );
		if ( 1 === count( $rae_matches ) ) {
			$rae_import_known[ $rae_relative ] = $rae_matches[0];
			$rae_import_matched[ $rae_relative ] = $rae_matches[0];
		} elseif ( count( $rae_matches ) > 1 ) {
			$rae_import_problems[] = sprintf( '%s: %d media library items are named %s (IDs %s); cannot tell which to reuse', $rae_label, count( $rae_matches ), basename( $rae_relative ), implode( ', ', $rae_matches ) );
		}
	}
}

if ( $rae_import_problems ) {
	foreach ( $rae_import_problems as $rae_problem ) {
		WP_CLI::warning( $rae_problem );
	}
	WP_CLI::error( sprintf( '%d problem(s) in collections.json. Nothing was imported.', count( $rae_import_problems ) ) );
}

// =====================================================================
// Import
// =====================================================================

$rae_import_added = 0;

if ( $rae_import_matched ) {
	WP_CLI::log( sprintf( '%s %d photos already in the media library.', $rae_import_dry_run ? 'Would reuse' : 'Reusing', count( $rae_import_matched ) ) );
	if ( ! $rae_import_dry_run ) {
		// Remember the match, so later runs find these the quick way.
		foreach ( $rae_import_matched as $rae_relative => $rae_id ) {
			if ( '' === (string) get_post_meta( $rae_id, RAE_IMPORT_SOURCE_META, true ) ) {
				update_post_meta( $rae_id, RAE_IMPORT_SOURCE_META, $rae_relative );
			}
		}
	}
}

foreach ( $rae_import_data['collections'] as $rae_collection ) {
	$rae_slug   = $rae_collection['slug'];
	$rae_photos = array_values( array_unique( $rae_collection['photos'] ) );
	$rae_cover  = ! empty( $rae_collection['cover'] ) ? $rae_collection['cover'] : $rae_photos[0];
	$rae_post   = rae_import_find_collection( $rae_slug );
	$rae_status = $rae_collection['status'] ?? ( $rae_post ? $rae_post->post_status : 'publish' );

	// The cover does not have to be one of the collection's photos.
	$rae_wanted = array_values( array_unique( array_merge( $rae_photos, array( $rae_cover ) ) ) );
	$rae_new    = array_values( array_diff( $rae_wanted, array_keys( $rae_import_known ) ) );

	if ( $rae_import_dry_run ) {
		WP_CLI::log(
			sprintf(
				'Would %s "%s" (%s, %s): %d photos, %d to upload.',
				$rae_post ? 'update' : 'create',
				$rae_collection['title'],
				$rae_slug,
				$rae_status,
				count( $rae_photos ),
				count( $rae_new )
			)
		);
		// Count each new file once across collections, as the real run would.
		foreach ( $rae_new as $rae_relative ) {
			$rae_import_known[ $rae_relative ] = 0;
		}
		$rae_import_added += count( $rae_new );
		continue;
	}

	foreach ( $rae_new as $rae_n => $rae_relative ) {
		$rae_id = rae_import_photo( rae_import_resolve( $rae_import_dir, $rae_relative ), $rae_relative );
		if ( is_wp_error( $rae_id ) ) {
			WP_CLI::error( sprintf( '%s: could not import %s: %s. Fix or remove that photo, then run again to continue from here.', $rae_slug, $rae_relative, $rae_id->get_error_message() ) );
		}
		$rae_import_known[ $rae_relative ] = $rae_id;
		++$rae_import_added;
		if ( 0 === ( $rae_n + 1 ) % 20 ) {
			WP_CLI::log( sprintf( '  %s: %d of %d uploaded', $rae_slug, $rae_n + 1, count( $rae_new ) ) );
		}
	}

	$rae_post_id = wp_insert_post(
		array(
			'ID'          => $rae_post ? $rae_post->ID : 0,
			'post_type'   => RAE_IMPORT_POST_TYPE,
			'post_name'   => $rae_slug,
			'post_title'  => $rae_collection['title'],
			'post_status' => $rae_status,
			'menu_order'  => isset( $rae_collection['order'] ) ? (int) $rae_collection['order'] : 0,
		),
		true
	);
	if ( is_wp_error( $rae_post_id ) ) {
		WP_CLI::error( sprintf( 'Could not save collection %s: %s', $rae_slug, $rae_post_id->get_error_message() ) );
	}

	$rae_ids = array();
	foreach ( $rae_photos as $rae_relative ) {
		$rae_ids[] = $rae_import_known[ $rae_relative ];
	}
	update_post_meta( $rae_post_id, RAE_IMPORT_IDS_META_KEY, $rae_ids );
	set_post_thumbnail( $rae_post_id, $rae_import_known[ $rae_cover ] );

	WP_CLI::log(
		sprintf(
			'%s "%s" (%s, %s): %d photos, %d uploaded.',
			$rae_post ? 'Updated' : 'Created',
			$rae_collection['title'],
			$rae_slug,
			$rae_status,
			count( $rae_ids ),
			count( $rae_new )
		)
	);
}

if ( $rae_import_dry_run ) {
	WP_CLI::success( sprintf( 'Dry run: %d photos would be uploaded. Nothing was changed.', $rae_import_added ) );
} else {
	WP_CLI::success( sprintf( 'Imported %d collections; %d photos uploaded.', count( $rae_import_data['collections'] ), $rae_import_added ) );
}
