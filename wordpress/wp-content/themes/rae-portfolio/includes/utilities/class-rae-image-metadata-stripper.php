<?php
/**
 * Image Metadata Stripper
 *
 * Removes embedded metadata from an image file without touching its pixels.
 * Phone photos carry GPS coordinates, the camera model and capture time in
 * EXIF, and sometimes a location in XMP or IPTC. WordPress strips metadata
 * from the resized copies it generates but leaves the uploaded original
 * alone, and the original stays reachable on the media CDN.
 *
 * This works on the file's container structure, so it is lossless: the
 * compressed image data is copied through byte for byte. That is why it is
 * not done by re-saving with GD, which would recompress every photo (and is
 * the only image library on the instances; there is no Imagick).
 *
 * What is removed and kept:
 *
 * - JPEG: EXIF, XMP, IPTC/Photoshop blocks and comments are removed, as is
 *   anything after the end-of-image marker (some phones append a video for
 *   "motion photos", or extra images indexed by an MPF block, which goes
 *   too). The ICC colour profile is kept. If the photo is stored
 *   rotated, a minimal EXIF block holding only the orientation is written
 *   back so it still displays upright.
 * - WebP: EXIF and XMP chunks are removed, with orientation preserved the
 *   same way. The ICC profile is kept.
 * - PNG: the eXIf chunk and text chunks (which can hold XMP) are removed.
 *
 * Pure PHP with no WordPress dependencies, so it can be tested on its own:
 * wordpress/scripts/test-strip-image-metadata.php.
 *
 * @package RAE_Portfolio
 * @since 1.10.0
 */

// Loaded by WordPress or directly by the standalone test.
if ( ! defined( 'ABSPATH' ) && ! defined( 'RAE_STRIPPER_STANDALONE' ) ) {
	exit;
}

/**
 * Image Metadata Stripper
 *
 * @package RAE_Portfolio
 * @since 1.10.0
 */
class RAE_Image_Metadata_Stripper {

	/**
	 * MIME types this class can clean.
	 */
	public const SUPPORTED_TYPES = array( 'image/jpeg', 'image/webp', 'image/png' );

	/**
	 * Strip metadata from a file in place.
	 *
	 * The cleaned bytes are written to a temporary file and renamed over the
	 * original, so a failure part-way never leaves a truncated image.
	 *
	 * @param string $path Path to the image.
	 * @param string $mime Its MIME type.
	 *
	 * @return string 'stripped', 'clean' (nothing to remove), 'unsupported'
	 *                (not a type handled here) or 'failed' (could not be
	 *                parsed or written; the file is left as it was).
	 */
	public static function strip_file( string $path, string $mime ): string {
		if ( ! in_array( $mime, self::SUPPORTED_TYPES, true ) ) {
			return 'unsupported';
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local file, and this class runs without WordPress in its tests.
		$original = is_readable( $path ) ? file_get_contents( $path ) : false;
		if ( false === $original || '' === $original ) {
			return 'failed';
		}

		switch ( $mime ) {
			case 'image/jpeg':
				$cleaned = self::strip_jpeg( $original );
				break;
			case 'image/webp':
				$cleaned = self::strip_webp( $original );
				break;
			default:
				$cleaned = self::strip_png( $original );
		}

		if ( null === $cleaned ) {
			return 'failed';
		}
		if ( $cleaned === $original ) {
			return 'clean';
		}

		$tmp = $path . '.rae-strip-' . bin2hex( random_bytes( 4 ) );
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- see above.
		if ( strlen( $cleaned ) !== file_put_contents( $tmp, $cleaned ) ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.unlink_unlink, WordPress.PHP.NoSilencedErrors.Discouraged
			@unlink( $tmp );
			return 'failed';
		}

		$mode = fileperms( $path );
		if ( false !== $mode ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_chmod
			chmod( $tmp, $mode & 0777 );
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.rename_rename
		if ( ! rename( $tmp, $path ) ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.unlink_unlink, WordPress.PHP.NoSilencedErrors.Discouraged
			@unlink( $tmp );
			return 'failed';
		}

		return 'stripped';
	}

	/**
	 * Strip metadata from JPEG bytes.
	 *
	 * @param string $data The JPEG file contents.
	 *
	 * @return string|null The cleaned JPEG, or null if it is not a JPEG this
	 *                     can walk to its end-of-image marker.
	 */
	public static function strip_jpeg( string $data ): ?string {
		$length = strlen( $data );
		if ( $length < 4 || "\xFF\xD8" !== substr( $data, 0, 2 ) ) {
			return null;
		}

		$out         = "\xFF\xD8";
		$orientation = 1;
		$pos         = 2;
		// Where to put a replacement orientation block: straight after the
		// start-of-image marker, or after a leading JFIF header if there is one.
		$insert_at = 2;
		$first     = true;

		while ( $pos < $length ) {
			if ( "\xFF" !== $data[ $pos ] ) {
				return null;
			}
			// Markers may be preceded by any number of 0xFF fill bytes.
			while ( $pos < $length && "\xFF" === $data[ $pos ] ) {
				++$pos;
			}
			if ( $pos >= $length ) {
				return null;
			}
			$marker = ord( $data[ $pos ] );
			++$pos;

			// End of image: stop here and drop whatever follows it.
			if ( 0xD9 === $marker ) {
				$out .= "\xFF\xD9";
				return self::with_orientation( $out, $insert_at, $orientation );
			}

			// Standalone markers carry no length or payload.
			if ( 0x01 === $marker || ( $marker >= 0xD0 && $marker <= 0xD7 ) ) {
				$out  .= "\xFF" . chr( $marker );
				$first = false;
				continue;
			}

			if ( $pos + 2 > $length ) {
				return null;
			}
			$segment_length = ( ord( $data[ $pos ] ) << 8 ) | ord( $data[ $pos + 1 ] );
			if ( $segment_length < 2 || $pos + $segment_length > $length ) {
				return null;
			}
			$payload = substr( $data, $pos + 2, $segment_length - 2 );
			$segment = "\xFF" . chr( $marker ) . substr( $data, $pos, $segment_length );
			$pos    += $segment_length;

			$keep = true;
			if ( 0xE1 === $marker ) {
				if ( 0 === strncmp( $payload, "Exif\x00\x00", 6 ) ) {
					$orientation = self::read_tiff_orientation( substr( $payload, 6 ) ) ?? $orientation;
					$keep        = false;
				} elseif ( 0 === strncmp( $payload, 'http://ns.adobe.com/', 20 ) ) {
					// XMP and extended XMP.
					$keep = false;
				}
			} elseif ( 0xE2 === $marker && 0 === strncmp( $payload, "MPF\x00", 4 ) ) {
				// Multi-picture index: it points at extra images stored after
				// the end-of-image marker, which are dropped below.
				$keep = false;
			} elseif ( 0xED === $marker || 0xFE === $marker ) {
				// Photoshop/IPTC resource block, or a comment.
				$keep = false;
			}

			if ( $keep ) {
				$out .= $segment;
				if ( $first && 0xE0 === $marker ) {
					$insert_at = strlen( $out );
				}
			}
			$first = false;

			// Start of scan: the entropy-coded image data follows, up to the
			// next real marker. Copy it through untouched.
			if ( 0xDA === $marker ) {
				$scan_end = self::find_scan_end( $data, $pos );
				if ( null === $scan_end ) {
					return null;
				}
				$out .= substr( $data, $pos, $scan_end - $pos );
				$pos  = $scan_end;
			}
		}

		// Ran off the end without an end-of-image marker.
		return null;
	}

	/**
	 * Find where a JPEG scan's entropy-coded data ends.
	 *
	 * Inside a scan, 0xFF is only ever followed by 0x00 (a stuffed byte) or
	 * a restart marker (0xD0-0xD7). Anything else is the next real marker.
	 *
	 * @param string $data The JPEG file contents.
	 * @param int    $pos  Offset of the first byte of scan data.
	 *
	 * @return int|null Offset of the 0xFF that starts the next marker.
	 */
	private static function find_scan_end( string $data, int $pos ): ?int {
		$length = strlen( $data );

		while ( true ) {
			$pos = strpos( $data, "\xFF", $pos );
			if ( false === $pos || $pos + 1 >= $length ) {
				return null;
			}
			$next = ord( $data[ $pos + 1 ] );
			if ( 0x00 === $next || ( $next >= 0xD0 && $next <= 0xD7 ) ) {
				$pos += 2;
				continue;
			}
			if ( 0xFF === $next ) {
				// Fill byte; the marker code is further on.
				++$pos;
				continue;
			}
			return $pos;
		}
	}

	/**
	 * Insert a minimal EXIF segment carrying only the orientation, if the
	 * image needs one to display the right way up.
	 *
	 * @param string $jpeg        The cleaned JPEG so far.
	 * @param int    $insert_at   Byte offset to insert at.
	 * @param int    $orientation EXIF orientation, 1-8.
	 *
	 * @return string
	 */
	private static function with_orientation( string $jpeg, int $insert_at, int $orientation ): string {
		if ( $orientation < 2 || $orientation > 8 ) {
			return $jpeg;
		}

		$payload = "Exif\x00\x00" . self::build_orientation_tiff( $orientation );
		$segment = "\xFF\xE1" . pack( 'n', strlen( $payload ) + 2 ) . $payload;

		return substr( $jpeg, 0, $insert_at ) . $segment . substr( $jpeg, $insert_at );
	}

	/**
	 * A TIFF structure holding a single tag: Orientation.
	 *
	 * @param int $orientation EXIF orientation, 1-8.
	 *
	 * @return string
	 */
	private static function build_orientation_tiff( int $orientation ): string {
		return "MM\x00\x2A\x00\x00\x00\x08" // Big-endian TIFF header, first IFD at offset 8.
			. "\x00\x01"                    // One entry.
			. "\x01\x12\x00\x03\x00\x00\x00\x01" . pack( 'n', $orientation ) . "\x00\x00" // Orientation, SHORT, count 1.
			. "\x00\x00\x00\x00";           // No further IFDs.
	}

	/**
	 * Read the Orientation tag from the first IFD of a TIFF structure.
	 *
	 * @param string $tiff TIFF bytes (an EXIF payload without its "Exif\0\0" prefix).
	 *
	 * @return int|null The orientation (1-8), or null if absent or unreadable.
	 */
	private static function read_tiff_orientation( string $tiff ): ?int {
		$length = strlen( $tiff );
		if ( $length < 14 ) {
			return null;
		}

		$order = substr( $tiff, 0, 2 );
		if ( 'II' === $order ) {
			$short = 'v';
			$long  = 'V';
		} elseif ( 'MM' === $order ) {
			$short = 'n';
			$long  = 'N';
		} else {
			return null;
		}

		if ( 42 !== unpack( $short, substr( $tiff, 2, 2 ) )[1] ) {
			return null;
		}
		$ifd = unpack( $long, substr( $tiff, 4, 4 ) )[1];
		if ( $ifd < 8 || $ifd + 2 > $length ) {
			return null;
		}

		$count = unpack( $short, substr( $tiff, $ifd, 2 ) )[1];
		for ( $i = 0; $i < $count; $i++ ) {
			$entry = $ifd + 2 + $i * 12;
			if ( $entry + 12 > $length ) {
				return null;
			}
			if ( 0x0112 === unpack( $short, substr( $tiff, $entry, 2 ) )[1] ) {
				$value = unpack( $short, substr( $tiff, $entry + 8, 2 ) )[1];
				return ( $value >= 1 && $value <= 8 ) ? $value : null;
			}
		}

		return null;
	}

	/**
	 * Strip metadata from WebP bytes.
	 *
	 * @param string $data The WebP file contents.
	 *
	 * @return string|null The cleaned WebP, or null if it cannot be parsed.
	 */
	public static function strip_webp( string $data ): ?string {
		$length = strlen( $data );
		if ( $length < 12 || 'RIFF' !== substr( $data, 0, 4 ) || 'WEBP' !== substr( $data, 8, 4 ) ) {
			return null;
		}

		$chunks      = array();
		$orientation = 1;
		$pos         = 12;

		while ( $pos + 8 <= $length ) {
			$type = substr( $data, $pos, 4 );
			$size = unpack( 'V', substr( $data, $pos + 4, 4 ) )[1];
			if ( $pos + 8 + $size > $length ) {
				return null;
			}
			$payload = substr( $data, $pos + 8, $size );
			$pos    += 8 + $size + ( $size % 2 ); // Chunks are padded to an even length.

			if ( 'EXIF' === $type ) {
				// Some writers include the JPEG-style "Exif\0\0" prefix.
				$tiff        = 0 === strncmp( $payload, "Exif\x00\x00", 6 ) ? substr( $payload, 6 ) : $payload;
				$orientation = self::read_tiff_orientation( $tiff ) ?? $orientation;
				continue;
			}
			if ( 'XMP ' === $type ) {
				continue;
			}

			$chunks[] = array( $type, $payload );
		}

		$keep_orientation = $orientation >= 2 && $orientation <= 8;

		$body = '';
		foreach ( $chunks as list( $type, $payload ) ) {
			if ( 'VP8X' === $type && strlen( $payload ) >= 1 ) {
				// Clear the "has XMP" flag, and "has EXIF" unless we are writing one back.
				$flags      = ord( $payload[0] ) & ~0x04;
				$flags      = $keep_orientation ? ( $flags | 0x08 ) : ( $flags & ~0x08 );
				$payload[0] = chr( $flags );
			}
			$body .= self::riff_chunk( $type, $payload );
		}

		// Only the extended format (with a VP8X header) can carry an EXIF
		// chunk. A simple-format file has no metadata to begin with.
		if ( $keep_orientation && $chunks && 'VP8X' === $chunks[0][0] ) {
			$body .= self::riff_chunk( 'EXIF', self::build_orientation_tiff( $orientation ) );
		}

		return 'RIFF' . pack( 'V', strlen( $body ) + 4 ) . 'WEBP' . $body;
	}

	/**
	 * Encode one RIFF chunk, padded to an even length.
	 *
	 * @param string $type    Four-character chunk type.
	 * @param string $payload Chunk data.
	 *
	 * @return string
	 */
	private static function riff_chunk( string $type, string $payload ): string {
		$size = strlen( $payload );
		return $type . pack( 'V', $size ) . $payload . ( $size % 2 ? "\x00" : '' );
	}

	/**
	 * Strip metadata from PNG bytes.
	 *
	 * @param string $data The PNG file contents.
	 *
	 * @return string|null The cleaned PNG, or null if it cannot be parsed.
	 */
	public static function strip_png( string $data ): ?string {
		$signature = "\x89PNG\r\n\x1A\n";
		$length    = strlen( $data );
		if ( 0 !== strncmp( $data, $signature, 8 ) ) {
			return null;
		}

		$out = $signature;
		$pos = 8;

		while ( $pos + 12 <= $length ) {
			$size = unpack( 'N', substr( $data, $pos, 4 ) )[1];
			$type = substr( $data, $pos + 4, 4 );
			$end  = $pos + 12 + $size; // Length, type, data, CRC.
			if ( $end > $length ) {
				return null;
			}

			// eXIf holds EXIF; the text chunks can hold XMP or other notes.
			if ( ! in_array( $type, array( 'eXIf', 'tEXt', 'zTXt', 'iTXt' ), true ) ) {
				$out .= substr( $data, $pos, $end - $pos );
			}
			$pos = $end;

			if ( 'IEND' === $type ) {
				return $out;
			}
		}

		// No IEND chunk.
		return null;
	}
}
