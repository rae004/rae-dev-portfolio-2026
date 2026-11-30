<?php
/**
 * Tests for RAE_Image_Metadata_Stripper.
 *
 * Standalone: needs only PHP with the gd and exif extensions, no WordPress.
 *
 *   php wordpress/scripts/test-strip-image-metadata.php
 *
 * Fixtures are built here in code: a small image from GD with hand-assembled
 * metadata (EXIF with a GPS block, XMP, IPTC, a comment, an ICC profile, and
 * trailing data) spliced in. Each test then checks three things: the
 * metadata is gone, what should survive did, and the pixels are unchanged.
 */

define( 'RAE_STRIPPER_STANDALONE', true );
require __DIR__ . '/../wp-content/themes/rae-portfolio/includes/utilities/class-rae-image-metadata-stripper.php';

foreach ( array( 'gd', 'exif' ) as $rae_ext ) {
	if ( ! extension_loaded( $rae_ext ) ) {
		fwrite( STDERR, "The $rae_ext extension is required.\n" );
		exit( 2 );
	}
}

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
	echo "$title\n";
}

// ---------------------------------------------------------------------
// Fixture builders
// ---------------------------------------------------------------------

/** A small, non-uniform image so a pixel comparison means something. */
function make_image(): GdImage {
	$image = imagecreatetruecolor( 64, 48 );
	for ( $x = 0; $x < 64; $x++ ) {
		for ( $y = 0; $y < 48; $y++ ) {
			imagesetpixel( $image, $x, $y, imagecolorallocate( $image, $x * 4, $y * 5, ( $x + $y ) * 2 ) );
		}
	}
	return $image;
}

function encode_jpeg( bool $progressive = false ): string {
	$image = make_image();
	imageinterlace( $image, $progressive );
	ob_start();
	imagejpeg( $image, null, 90 );
	return (string) ob_get_clean();
}

/** A fingerprint of every decoded pixel. */
function pixels( string $bytes ): string {
	$image = imagecreatefromstring( $bytes );
	if ( ! $image ) {
		return 'undecodable';
	}
	$hash = hash_init( 'sha256' );
	for ( $y = 0; $y < imagesy( $image ); $y++ ) {
		for ( $x = 0; $x < imagesx( $image ); $x++ ) {
			hash_update( $hash, pack( 'N', imagecolorat( $image, $x, $y ) ) );
		}
	}
	return imagesx( $image ) . 'x' . imagesy( $image ) . ':' . hash_final( $hash );
}

/**
 * A TIFF structure as a phone would write it: camera make, orientation and a
 * GPS block with a latitude and longitude.
 */
function tiff_with_gps( int $orientation, bool $big_endian = false ): string {
	$s = $big_endian ? 'n' : 'v';
	$l = $big_endian ? 'N' : 'V';

	$entry = function ( int $tag, int $type, int $count, string $value ) use ( $s, $l ): string {
		return pack( $s, $tag ) . pack( $s, $type ) . pack( $l, $count ) . str_pad( $value, 4, "\x00" );
	};
	$rational = function ( array $pairs ) use ( $l ): string {
		$out = '';
		foreach ( $pairs as list( $num, $den ) ) {
			$out .= pack( $l, $num ) . pack( $l, $den );
		}
		return $out;
	};

	// Layout: header (8) | IFD0 (42) | make (6) | GPS IFD (54) | lat (24) | lon (24).
	$make_at = 50;
	$gps_at  = 56;
	$lat_at  = 110;
	$lon_at  = 134;

	$ifd0 = pack( $s, 3 )
		. $entry( 0x010F, 2, 5, pack( $l, $make_at ) )        // Make -> "Test\0".
		. $entry( 0x0112, 3, 1, pack( $s, $orientation ) )    // Orientation.
		. $entry( 0x8825, 4, 1, pack( $l, $gps_at ) )         // GPS IFD pointer.
		. pack( $l, 0 );

	$gps = pack( $s, 4 )
		. $entry( 0x0001, 2, 2, "N\x00" )                     // GPSLatitudeRef.
		. $entry( 0x0002, 5, 3, pack( $l, $lat_at ) )         // GPSLatitude.
		. $entry( 0x0003, 2, 2, "W\x00" )                     // GPSLongitudeRef.
		. $entry( 0x0004, 5, 3, pack( $l, $lon_at ) )         // GPSLongitude.
		. pack( $l, 0 );

	return ( $big_endian ? "MM\x00\x2A" : "II\x2A\x00" ) . pack( $l, 8 )
		. $ifd0
		. "Test\x00\x00"
		. $gps
		. $rational( array( array( 41, 1 ), array( 15, 1 ), array( 3069, 100 ) ) )
		. $rational( array( array( 95, 1 ), array( 56, 1 ), array( 1561, 100 ) ) );
}

function jpeg_segment( int $marker, string $payload ): string {
	return "\xFF" . chr( $marker ) . pack( 'n', strlen( $payload ) + 2 ) . $payload;
}

const XMP_PACKET = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:Description exif:GPSLatitude="41,15.5N"/></x:xmpmeta>';

/** A JPEG carrying every kind of metadata the stripper deals with. */
function jpeg_with_metadata( int $orientation, bool $progressive = false, bool $big_endian = false ): string {
	$jpeg = encode_jpeg( $progressive );

	// GD writes SOI then a JFIF APP0 header; splice the rest in after it.
	$app0_length = unpack( 'n', substr( $jpeg, 4, 2 ) )[1];
	$head        = substr( $jpeg, 0, 4 + $app0_length );
	$rest        = substr( $jpeg, 4 + $app0_length );

	$meta = jpeg_segment( 0xE1, "Exif\x00\x00" . tiff_with_gps( $orientation, $big_endian ) )
		. jpeg_segment( 0xE1, "http://ns.adobe.com/xap/1.0/\x00" . XMP_PACKET )
		. jpeg_segment( 0xE2, "ICC_PROFILE\x00\x01\x01" . str_repeat( 'icc-profile-bytes;', 8 ) )
		. jpeg_segment( 0xE2, "MPF\x00" . str_repeat( "\x00", 32 ) )
		. jpeg_segment( 0xED, "Photoshop 3.0\x008BIM\x04\x04\x00\x00\x00\x00\x00\x10City: Omaha, NE" )
		. jpeg_segment( 0xFE, 'Taken at home' );

	return $head . $meta . $rest . 'TRAILING-MOTION-PHOTO-VIDEO-BYTES';
}

function read_exif( string $bytes ): array {
	$tmp = tempnam( sys_get_temp_dir(), 'rae-exif' );
	file_put_contents( $tmp, $bytes );
	// phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
	$exif = @exif_read_data( $tmp, null, true );
	unlink( $tmp );
	return is_array( $exif ) ? $exif : array();
}

function riff_chunk( string $type, string $payload ): string {
	return $type . pack( 'V', strlen( $payload ) ) . $payload . ( strlen( $payload ) % 2 ? "\x00" : '' );
}

/** Chunk types in a WebP file, in order. */
function webp_chunks( string $bytes ): array {
	$types = array();
	$pos   = 12;
	while ( $pos + 8 <= strlen( $bytes ) ) {
		$size    = unpack( 'V', substr( $bytes, $pos + 4, 4 ) )[1];
		$types[] = substr( $bytes, $pos, 4 );
		$pos    += 8 + $size + ( $size % 2 );
	}
	return $types;
}

function webp_chunk_payload( string $bytes, string $wanted ): ?string {
	$pos = 12;
	while ( $pos + 8 <= strlen( $bytes ) ) {
		$size = unpack( 'V', substr( $bytes, $pos + 4, 4 ) )[1];
		if ( substr( $bytes, $pos, 4 ) === $wanted ) {
			return substr( $bytes, $pos + 8, $size );
		}
		$pos += 8 + $size + ( $size % 2 );
	}
	return null;
}

/** An extended-format WebP with EXIF (GPS) and XMP chunks. */
function webp_with_metadata( int $orientation, bool $exif_prefix = false ): string {
	$image = make_image();
	ob_start();
	imagewebp( $image, null, 80 );
	$simple = (string) ob_get_clean();

	// Everything after the 12-byte RIFF header is the image data chunk(s).
	$image_chunks = substr( $simple, 12 );
	$vp8x         = chr( 0x08 | 0x04 ) . "\x00\x00\x00"       // Flags: has EXIF, has XMP.
		. substr( pack( 'V', 64 - 1 ), 0, 3 )                 // Canvas width - 1.
		. substr( pack( 'V', 48 - 1 ), 0, 3 );                // Canvas height - 1.

	$body = riff_chunk( 'VP8X', $vp8x )
		. $image_chunks
		. riff_chunk( 'EXIF', ( $exif_prefix ? "Exif\x00\x00" : '' ) . tiff_with_gps( $orientation ) )
		. riff_chunk( 'XMP ', XMP_PACKET );

	return 'RIFF' . pack( 'V', strlen( $body ) + 4 ) . 'WEBP' . $body;
}

function png_chunk( string $type, string $data ): string {
	return pack( 'N', strlen( $data ) ) . $type . $data . pack( 'N', crc32( $type . $data ) );
}

function png_chunks( string $bytes ): array {
	$types = array();
	$pos   = 8;
	while ( $pos + 12 <= strlen( $bytes ) ) {
		$size    = unpack( 'N', substr( $bytes, $pos, 4 ) )[1];
		$types[] = substr( $bytes, $pos + 4, 4 );
		$pos    += 12 + $size;
	}
	return $types;
}

/** A PNG with an eXIf chunk and text chunks inserted after its header. */
function png_with_metadata(): string {
	$image = make_image();
	ob_start();
	imagepng( $image );
	$png = (string) ob_get_clean();

	// 8-byte signature, then IHDR (4 length + 4 type + 13 data + 4 CRC).
	$head = substr( $png, 0, 8 + 25 );
	$rest = substr( $png, 8 + 25 );

	return $head
		. png_chunk( 'eXIf', tiff_with_gps( 1 ) )
		. png_chunk( 'tEXt', "Comment\x00Taken at home" )
		. png_chunk( 'iTXt', "XML:com.adobe.xmp\x00\x00\x00\x00\x00" . XMP_PACKET )
		. $rest;
}

// ---------------------------------------------------------------------
// JPEG
// ---------------------------------------------------------------------

section( 'JPEG: the fixture really does carry location data' );
$fixture = jpeg_with_metadata( 6 );
$before  = read_exif( $fixture );
check( 'EXIF has a GPS latitude before stripping', isset( $before['GPS']['GPSLatitude'] ) );
check( 'EXIF names the camera before stripping', 'Test' === ( $before['IFD0']['Make'] ?? '' ) );
check( 'XMP, IPTC, comment and trailer are present', str_contains( $fixture, 'exif:GPSLatitude' ) && str_contains( $fixture, 'Omaha' ) && str_contains( $fixture, 'Taken at home' ) && str_contains( $fixture, 'TRAILING-MOTION' ) );

section( 'JPEG: a rotated phone photo' );
$stripped = RAE_Image_Metadata_Stripper::strip_jpeg( $fixture );
$after    = read_exif( (string) $stripped );
check( 'returns a JPEG', is_string( $stripped ) && false !== getimagesizefromstring( $stripped ) );
check( 'GPS block is gone', ! isset( $after['GPS'] ) );
check( 'camera make is gone', ! isset( $after['IFD0']['Make'] ) );
check( 'orientation is kept so the photo displays upright', 6 === ( $after['IFD0']['Orientation'] ?? null ) );
check( 'XMP is gone', ! str_contains( $stripped, 'ns.adobe.com' ) && ! str_contains( $stripped, 'GPSLatitude' ) );
check( 'IPTC/Photoshop block is gone', ! str_contains( $stripped, 'Photoshop' ) && ! str_contains( $stripped, 'Omaha' ) );
check( 'comment is gone', ! str_contains( $stripped, 'Taken at home' ) );
check( 'data after the end-of-image marker is gone', str_ends_with( $stripped, "\xFF\xD9" ) );
check( 'multi-picture index is gone', ! str_contains( $stripped, "MPF\x00" ) );
check( 'ICC colour profile is kept', str_contains( $stripped, 'ICC_PROFILE' ) && str_contains( $stripped, 'icc-profile-bytes;' ) );
check( 'JFIF header is still first', "\xFF\xE0" === substr( $stripped, 2, 2 ) );
check( 'pixels are identical', pixels( $fixture ) === pixels( $stripped ) && 'undecodable' !== pixels( $stripped ) );
check( 'no raw latitude bytes remain', ! str_contains( $stripped, pack( 'V', 3069 ) . pack( 'V', 100 ) ) );
check( 'stripping twice changes nothing more', RAE_Image_Metadata_Stripper::strip_jpeg( $stripped ) === $stripped );

section( 'JPEG: an upright photo' );
$stripped = RAE_Image_Metadata_Stripper::strip_jpeg( jpeg_with_metadata( 1 ) );
check( 'no EXIF block is written back at all', ! str_contains( (string) $stripped, "Exif\x00\x00" ) );
check( 'pixels are identical', pixels( jpeg_with_metadata( 1 ) ) === pixels( (string) $stripped ) );

section( 'JPEG: every orientation value survives' );
foreach ( array( 2, 3, 4, 5, 6, 7, 8 ) as $orientation ) {
	$after = read_exif( (string) RAE_Image_Metadata_Stripper::strip_jpeg( jpeg_with_metadata( $orientation ) ) );
	check( "orientation $orientation", ( $after['IFD0']['Orientation'] ?? null ) === $orientation && ! isset( $after['GPS'] ) );
}

section( 'JPEG: big-endian EXIF (as some cameras write it)' );
$fixture = jpeg_with_metadata( 8, false, true );
check( 'fixture has GPS', isset( read_exif( $fixture )['GPS']['GPSLatitude'] ) );
$after = read_exif( (string) RAE_Image_Metadata_Stripper::strip_jpeg( $fixture ) );
check( 'orientation read and kept, GPS gone', 8 === ( $after['IFD0']['Orientation'] ?? null ) && ! isset( $after['GPS'] ) );

section( 'JPEG: progressive encoding (several scans)' );
$fixture  = jpeg_with_metadata( 6, true );
$stripped = RAE_Image_Metadata_Stripper::strip_jpeg( $fixture );
check( 'strips cleanly', is_string( $stripped ) && ! isset( read_exif( $stripped )['GPS'] ) && str_ends_with( $stripped, "\xFF\xD9" ) );
check( 'pixels are identical', pixels( $fixture ) === pixels( (string) $stripped ) );

section( 'JPEG: nothing to remove' );
// GD stamps a "CREATOR: gd-jpeg" comment into what it writes, so its output
// is not metadata-free; strip once to get a truly clean file.
$from_gd = encode_jpeg();
$clean   = (string) RAE_Image_Metadata_Stripper::strip_jpeg( $from_gd );
check( "GD's own comment is the only thing removed", str_contains( $from_gd, 'CREATOR: gd-jpeg' ) && ! str_contains( $clean, 'CREATOR' ) && pixels( $from_gd ) === pixels( $clean ) );
check( 'a clean JPEG comes back byte for byte', RAE_Image_Metadata_Stripper::strip_jpeg( $clean ) === $clean );

section( 'JPEG: input that cannot be trusted' );
check( 'not a JPEG', null === RAE_Image_Metadata_Stripper::strip_jpeg( 'GIF89a not a jpeg' ) );
check( 'empty input', null === RAE_Image_Metadata_Stripper::strip_jpeg( '' ) );
check( 'truncated before the end-of-image marker', null === RAE_Image_Metadata_Stripper::strip_jpeg( substr( encode_jpeg(), 0, -40 ) ) );
check( 'segment length running past the end of the file', null === RAE_Image_Metadata_Stripper::strip_jpeg( "\xFF\xD8\xFF\xE1\xFF\xFFshort" ) );
check( 'garbage where a marker should be', null === RAE_Image_Metadata_Stripper::strip_jpeg( "\xFF\xD8garbage" ) );
$odd_exif = substr( encode_jpeg(), 0, 2 ) . jpeg_segment( 0xE1, "Exif\x00\x00not-a-tiff" ) . substr( encode_jpeg(), 2 );
$stripped = RAE_Image_Metadata_Stripper::strip_jpeg( $odd_exif );
check( 'unreadable EXIF is still removed', is_string( $stripped ) && ! str_contains( $stripped, 'not-a-tiff' ) );

// ---------------------------------------------------------------------
// WebP
// ---------------------------------------------------------------------

if ( function_exists( 'imagewebp' ) ) {
	section( 'WebP: rotated, with EXIF and XMP' );
	$fixture  = webp_with_metadata( 6 );
	$stripped = (string) RAE_Image_Metadata_Stripper::strip_webp( $fixture );
	check( 'fixture has EXIF and XMP chunks', in_array( 'EXIF', webp_chunks( $fixture ), true ) && in_array( 'XMP ', webp_chunks( $fixture ), true ) );
	check( 'XMP chunk is gone', ! in_array( 'XMP ', webp_chunks( $stripped ), true ) && ! str_contains( $stripped, 'GPSLatitude' ) );
	check( 'no raw latitude bytes remain', ! str_contains( $stripped, pack( 'V', 3069 ) . pack( 'V', 100 ) ) );
	check( 'a minimal EXIF chunk keeps the orientation', strlen( (string) webp_chunk_payload( $stripped, 'EXIF' ) ) === 26 && str_contains( (string) webp_chunk_payload( $stripped, 'EXIF' ), "\x01\x12\x00\x03\x00\x00\x00\x01\x00\x06" ) );
	$flags = ord( (string) webp_chunk_payload( $stripped, 'VP8X' ) );
	check( 'header flags: EXIF still set, XMP cleared', 0x08 === ( $flags & 0x08 ) && 0 === ( $flags & 0x04 ) );
	check( 'RIFF size matches the file', unpack( 'V', substr( $stripped, 4, 4 ) )[1] === strlen( $stripped ) - 8 );
	check( 'pixels are identical', pixels( $fixture ) === pixels( $stripped ) && 'undecodable' !== pixels( $stripped ) );
	check( 'stripping twice changes nothing more', RAE_Image_Metadata_Stripper::strip_webp( $stripped ) === $stripped );

	section( 'WebP: upright' );
	$stripped = (string) RAE_Image_Metadata_Stripper::strip_webp( webp_with_metadata( 1 ) );
	check( 'no EXIF chunk remains', ! in_array( 'EXIF', webp_chunks( $stripped ), true ) );
	check( 'header flags: EXIF and XMP both cleared', 0 === ( ord( (string) webp_chunk_payload( $stripped, 'VP8X' ) ) & 0x0C ) );

	section( 'WebP: EXIF chunk with a JPEG-style prefix' );
	$stripped = (string) RAE_Image_Metadata_Stripper::strip_webp( webp_with_metadata( 3, true ) );
	check( 'orientation is still read', str_contains( (string) webp_chunk_payload( $stripped, 'EXIF' ), "\x01\x12\x00\x03\x00\x00\x00\x01\x00\x03" ) );

	section( 'WebP: nothing to remove, and bad input' );
	ob_start();
	imagewebp( make_image(), null, 80 );
	$simple = (string) ob_get_clean();
	check( 'a plain WebP comes back byte for byte', RAE_Image_Metadata_Stripper::strip_webp( $simple ) === $simple );
	check( 'not a WebP', null === RAE_Image_Metadata_Stripper::strip_webp( 'RIFFxxxxWAVEfmt ' ) );
	check( 'chunk size running past the end of the file', null === RAE_Image_Metadata_Stripper::strip_webp( 'RIFF' . pack( 'V', 100 ) . 'WEBP' . 'VP8 ' . pack( 'V', 9999 ) . 'x' ) );
} else {
	echo "WebP: skipped (GD has no WebP support here)\n";
}

// ---------------------------------------------------------------------
// PNG
// ---------------------------------------------------------------------

section( 'PNG' );
$fixture  = png_with_metadata();
$stripped = (string) RAE_Image_Metadata_Stripper::strip_png( $fixture );
check( 'fixture has eXIf and text chunks', count( array_intersect( array( 'eXIf', 'tEXt', 'iTXt' ), png_chunks( $fixture ) ) ) === 3 );
check( 'eXIf and text chunks are gone', array() === array_intersect( array( 'eXIf', 'tEXt', 'zTXt', 'iTXt' ), png_chunks( $stripped ) ) );
check( 'no location text remains', ! str_contains( $stripped, 'GPSLatitude' ) && ! str_contains( $stripped, 'Taken at home' ) );
check( 'still starts with IHDR and ends with IEND', 'IHDR' === png_chunks( $stripped )[0] && 'IEND' === png_chunks( $stripped )[ count( png_chunks( $stripped ) ) - 1 ] );
check( 'pixels are identical', pixels( $fixture ) === pixels( $stripped ) && 'undecodable' !== pixels( $stripped ) );
ob_start();
imagepng( make_image() );
$clean = (string) ob_get_clean();
check( 'a clean PNG comes back byte for byte', RAE_Image_Metadata_Stripper::strip_png( $clean ) === $clean );
check( 'not a PNG', null === RAE_Image_Metadata_Stripper::strip_png( 'not a png' ) );
check( 'missing IEND chunk', null === RAE_Image_Metadata_Stripper::strip_png( substr( $clean, 0, -12 ) ) );

// ---------------------------------------------------------------------
// strip_file()
// ---------------------------------------------------------------------

section( 'strip_file(): in place, on disk' );
$dir = sys_get_temp_dir() . '/rae-strip-test-' . bin2hex( random_bytes( 4 ) );
mkdir( $dir );

$path = "$dir/photo.jpg";
file_put_contents( $path, jpeg_with_metadata( 6 ) );
chmod( $path, 0640 );
check( "returns 'stripped' for a photo with metadata", 'stripped' === RAE_Image_Metadata_Stripper::strip_file( $path, 'image/jpeg' ) );
check( 'the file on disk no longer has GPS', ! isset( read_exif( (string) file_get_contents( $path ) )['GPS'] ) );
check( 'file permissions are preserved', 0640 === ( fileperms( $path ) & 0777 ) );
check( 'no temporary file is left behind', array( 'photo.jpg' ) === array_values( array_diff( scandir( $dir ), array( '.', '..' ) ) ) );
check( "returns 'clean' the second time", 'clean' === RAE_Image_Metadata_Stripper::strip_file( $path, 'image/jpeg' ) );

$broken = "$dir/broken.jpg";
file_put_contents( $broken, 'this is not a jpeg at all' );
check( "returns 'failed' for a file it cannot parse", 'failed' === RAE_Image_Metadata_Stripper::strip_file( $broken, 'image/jpeg' ) );
check( 'and leaves that file exactly as it was', 'this is not a jpeg at all' === file_get_contents( $broken ) );

check( "returns 'unsupported' for a type it does not handle", 'unsupported' === RAE_Image_Metadata_Stripper::strip_file( $path, 'image/gif' ) );
check( "returns 'failed' for a missing file", 'failed' === RAE_Image_Metadata_Stripper::strip_file( "$dir/nope.jpg", 'image/jpeg' ) );

$png_path = "$dir/shot.png";
file_put_contents( $png_path, png_with_metadata() );
check( 'dispatches PNG by MIME type', 'stripped' === RAE_Image_Metadata_Stripper::strip_file( $png_path, 'image/png' ) && ! in_array( 'eXIf', png_chunks( (string) file_get_contents( $png_path ) ), true ) );

array_map( 'unlink', glob( "$dir/*" ) );
rmdir( $dir );

echo "\n$rae_passed passed, $rae_failed failed\n";
exit( $rae_failed > 0 ? 1 : 0 );
