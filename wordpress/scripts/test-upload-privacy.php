<?php
/**
 * Tests for RAE_Upload_Privacy: an image whose metadata cannot be removed
 * is refused (fails closed), everything else passes through unchanged.
 *
 * Standalone: needs only PHP, no WordPress.
 *
 *   php wordpress/scripts/test-upload-privacy.php
 */

define( 'RAE_STRIPPER_STANDALONE', true );
define( 'RAE_UPLOAD_PRIVACY_STANDALONE', true );

// Tiny stand-ins for the WordPress functions the classes use.
function add_filter( ...$args ): void {}
function __( string $text, string $domain = 'default' ): string {
	return $text;
}
function wp_basename( string $path ): string {
	return basename( $path );
}
function wp_delete_file( string $path ): void {
	unlink( $path );
}
function wp_check_filetype( string $name ): array {
	return array( 'type' => false );
}

$theme = __DIR__ . '/../wp-content/themes/rae-portfolio/includes';
require $theme . '/utilities/class-rae-image-metadata-stripper.php';
require $theme . '/theme/class-rae-upload-privacy.php';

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

$dir = sys_get_temp_dir() . '/rae-upload-privacy-' . bin2hex( random_bytes( 4 ) );
mkdir( $dir );

function upload_at( string $path, string $type ): array {
	return array(
		'file' => $path,
		'url'  => 'https://example.test/' . basename( $path ),
		'type' => $type,
	);
}

$privacy = new RAE_Upload_Privacy();

echo "outcome_for()\n";
$file = "$dir/a.jpg";
file_put_contents( $file, 'x' );
$upload = upload_at( $file, 'image/jpeg' );
$out    = RAE_Upload_Privacy::outcome_for( 'failed', $upload );
check( 'failed: an error is returned', isset( $out['error'] ) && '' !== $out['error'] );
check( 'failed: the message is human readable', false !== strpos( $out['error'], 'not uploaded' ) );
check( 'failed: no file or url is left to use', array( 'error' ) === array_keys( $out ) );
check( 'failed: the file is removed from disk', ! file_exists( $file ) );

foreach ( array( 'stripped', 'clean', 'unsupported' ) as $result ) {
	file_put_contents( $file, 'x' );
	$out = RAE_Upload_Privacy::outcome_for( $result, $upload );
	check( "$result: array unchanged", $out === $upload );
	check( "$result: file kept", file_exists( $file ) );
}

mkdir( "$dir/sub" );
$out = RAE_Upload_Privacy::outcome_for( 'failed', upload_at( "$dir/sub", 'image/jpeg' ) );
check( 'failed: a directory is never deleted, error still returned', is_dir( "$dir/sub" ) && isset( $out['error'] ) );
file_put_contents( "$dir/target.jpg", 'x' );
symlink( "$dir/target.jpg", "$dir/link.jpg" );
RAE_Upload_Privacy::outcome_for( 'failed', upload_at( "$dir/link.jpg", 'image/jpeg' ) );
check( 'failed: a symlink is not followed', file_exists( "$dir/target.jpg" ) );

echo "\nThrough the real strip_file()\n";
$cases = array(
	'truncated JPEG'     => array( "\xFF\xD8\xFF\xE1\x10\x00Exif\x00\x00II", 'image/jpeg' ),
	'zero-byte JPEG'     => array( '', 'image/jpeg' ),
	'garbage JPEG'       => array( 'this is not an image', 'image/jpeg' ),
	'garbage PNG'        => array( 'this is not an image', 'image/png' ),
	'truncated WebP'     => array( 'RIFF', 'image/webp' ),
);
foreach ( $cases as $label => list( $bytes, $mime ) ) {
	$path = "$dir/case.bin";
	file_put_contents( $path, $bytes );
	$out = $privacy->strip_uploaded_image( upload_at( $path, $mime ) );
	check( "$label: refused", isset( $out['error'] ) && ! isset( $out['file'] ) );
	check( "$label: file deleted", ! file_exists( $path ) );
}

$missing = "$dir/missing.jpg";
$out     = $privacy->strip_uploaded_image( upload_at( $missing, 'image/jpeg' ) );
check( 'missing path: refused', isset( $out['error'] ) );

if ( function_exists( 'posix_geteuid' ) && 0 !== posix_geteuid() ) {
	$path = "$dir/locked.jpg";
	file_put_contents( $path, "\xFF\xD8\xFF\xD9" );
	chmod( $path, 0000 );
	$out = $privacy->strip_uploaded_image( upload_at( $path, 'image/jpeg' ) );
	check( 'unreadable file: refused', isset( $out['error'] ) );
	check( 'unreadable file: removed', ! file_exists( $path ) );
}

$path = "$dir/doc.pdf";
file_put_contents( $path, '%PDF-1.4' );
$upload = upload_at( $path, 'application/pdf' );
check( 'unsupported type (PDF): passes through, kept', $privacy->strip_uploaded_image( $upload ) === $upload && file_exists( $path ) );

// A clean minimal JPEG (SOI, EOI) is not an error.
$path = "$dir/ok.jpg";
file_put_contents( $path, "\xFF\xD8\xFF\xD9" );
$upload = upload_at( $path, 'image/jpeg' );
$out    = $privacy->strip_uploaded_image( $upload );
check( 'valid JPEG: not refused', ! isset( $out['error'] ) && file_exists( $path ) );

array_map( 'unlink', glob( "$dir/*.*" ) );
@rmdir( "$dir/sub" );
@rmdir( $dir );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
