// `media://` — serves byte ranges of local media files off the main thread.
//
// Tauri's built-in `asset://` protocol is registered as a *synchronous* URI
// scheme handler. On macOS, WKWebView calls scheme handlers on the main thread,
// so every file read the asset protocol does — each <video> range request, and
// worse, a whole-file fetch() — blocks the main thread until the disk answers.
// On a slow external drive that froze the whole app for seconds on every mode
// switch and track change, and starved the <video> element's own loads until
// WebKit gave up on them ("Can't display this video", while the spectrogram,
// which Rust decodes on its own threads, loaded fine).
//
// This handler is registered as an *asynchronous* scheme: the main thread only
// hands the request to a blocking-pool thread, which reads the bytes and
// responds from there.
//
// Every response is a bounded slice of the file. wry needs the whole body in
// memory, so an open-ended range (`bytes=N-`, which media elements send) gets at
// most MAX_CHUNK back — a 206 whose Content-Range says so, which media elements
// and VideoFrameSource's reader both follow up on.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};

use http::{header::*, Request, Response, StatusCode};
use http_range::HttpRange;

/// Largest body served per request.
pub const MAX_CHUNK: u64 = 8 * 1024 * 1024;

/// The byte span `[start, end]` (inclusive) a request is answered with, or
/// None when the range can't be satisfied. No Range header means "from the
/// start", and every span is capped at `cap` bytes.
pub fn resolve_span(range_header: Option<&str>, len: u64, cap: u64) -> Option<(u64, u64)> {
    if len == 0 {
        return None;
    }
    let (start, end) = match range_header {
        None => (0, len - 1),
        Some(h) => {
            let ranges = HttpRange::parse(h, len).ok()?;
            let first = ranges.first()?;
            if first.length == 0 {
                return None;
            }
            (first.start, first.start + first.length - 1)
        }
    };
    if start >= len || end < start {
        return None;
    }
    let end = end.min(len - 1).min(start + cap - 1);
    Some((start, end))
}

fn cors(builder: http::response::Builder) -> http::response::Builder {
    builder
        .header(ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(ACCESS_CONTROL_ALLOW_HEADERS, "Range")
        .header(ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
        .header(ACCESS_CONTROL_EXPOSE_HEADERS, "Content-Range, Content-Length, Accept-Ranges")
}

fn empty(status: StatusCode) -> Response<Vec<u8>> {
    cors(Response::builder()).status(status).body(Vec::new()).unwrap()
}

/// Answers one request. Runs on a blocking-pool thread, never the main thread.
pub fn respond(request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    if request.method() == http::Method::OPTIONS {
        return empty(StatusCode::NO_CONTENT);
    }
    let raw = request.uri().path();
    let raw = raw.strip_prefix('/').unwrap_or(raw);
    let path = percent_encoding::percent_decode_str(raw).decode_utf8_lossy().to_string();

    let mut file = match File::open(&path) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return empty(StatusCode::NOT_FOUND),
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => return empty(StatusCode::FORBIDDEN),
        Err(_) => return empty(StatusCode::INTERNAL_SERVER_ERROR),
    };
    let len = match file.metadata() {
        Ok(m) => m.len(),
        Err(_) => return empty(StatusCode::INTERNAL_SERVER_ERROR),
    };
    let mime = mime_guess::from_path(&path).first_or_octet_stream().to_string();

    let range_header = request.headers().get(RANGE).and_then(|v| v.to_str().ok());
    let Some((start, end)) = resolve_span(range_header, len, MAX_CHUNK) else {
        return cors(Response::builder())
            .status(StatusCode::RANGE_NOT_SATISFIABLE)
            .header(CONTENT_RANGE, format!("bytes */{len}"))
            .body(Vec::new())
            .unwrap();
    };
    let whole = start == 0 && end == len - 1;

    let builder = cors(Response::builder())
        .header(CONTENT_TYPE, mime)
        .header(ACCEPT_RANGES, "bytes")
        .header(CONTENT_LENGTH, (end + 1 - start).to_string());
    // A request without a Range header that we can't answer in full still gets
    // a 206: claiming 200 with a truncated body would read as the whole file.
    let builder = if whole && range_header.is_none() {
        builder.status(StatusCode::OK)
    } else {
        builder
            .status(StatusCode::PARTIAL_CONTENT)
            .header(CONTENT_RANGE, format!("bytes {start}-{end}/{len}"))
    };
    if request.method() == http::Method::HEAD {
        return builder.body(Vec::new()).unwrap();
    }

    let n = (end + 1 - start) as usize;
    let mut buf = vec![0u8; n];
    let read = file
        .seek(SeekFrom::Start(start))
        .and_then(|_| file.read_exact(&mut buf));
    match read {
        Ok(()) => builder.body(buf).unwrap(),
        Err(_) => empty(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_range_is_whole_file_capped() {
        assert_eq!(resolve_span(None, 100, 1000), Some((0, 99)));
        assert_eq!(resolve_span(None, 100, 10), Some((0, 9)));
    }

    #[test]
    fn bounded_range_is_honored() {
        assert_eq!(resolve_span(Some("bytes=10-19"), 100, 1000), Some((10, 19)));
    }

    #[test]
    fn open_range_is_capped() {
        assert_eq!(resolve_span(Some("bytes=10-"), 100, 1000), Some((10, 99)));
        assert_eq!(resolve_span(Some("bytes=10-"), 100, 5), Some((10, 14)));
    }

    #[test]
    fn range_past_end_is_clamped_or_refused() {
        assert_eq!(resolve_span(Some("bytes=90-200"), 100, 1000), Some((90, 99)));
        assert_eq!(resolve_span(Some("bytes=100-200"), 100, 1000), None);
        assert_eq!(resolve_span(None, 0, 1000), None);
    }
}
