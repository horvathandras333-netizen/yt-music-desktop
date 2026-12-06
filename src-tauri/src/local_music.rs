use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

use lofty::{
    file::{AudioFile, TaggedFileExt},
    probe::Probe,
    tag::Accessor,
};
use serde::Serialize;
use tauri::http::{header, Request, Response, StatusCode};

const AUDIO_EXTS: &[&str] = &["mp3", "flac", "wav", "m4a", "ogg", "opus", "aac", "webm"];
const MAX_SCAN_DEPTH: usize = 8;
const MAX_RANGE_CHUNK: u64 = 4 * 1024 * 1024; // 4 MiB per range slice for instant seeking

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalTrack {
    pub id: String,
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_sec: f64,
    pub duration: String,
    pub has_art: bool,
    pub format: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalLibraryResponse {
    pub folders: Vec<String>,
    pub tracks: Vec<LocalTrack>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub picked_ids: Vec<String>,
}

#[derive(Default)]
pub struct LocalMusicIndex {
    pub tracks_by_id: HashMap<String, PathBuf>,
}

pub fn is_audio_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| {
            let lower = ext.to_ascii_lowercase();
            AUDIO_EXTS.contains(&lower.as_str())
        })
        .unwrap_or(false)
}

fn fnv1a_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in input.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

fn format_duration(sec: f64) -> String {
    if !sec.is_finite() || sec <= 0.0 {
        return String::new();
    }
    let total = sec.floor() as u64;
    let m = total / 60;
    let s = total % 60;
    format!("{m}:{s:02}")
}

fn mime_for_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp3") => "audio/mpeg",
        Some("flac") => "audio/flac",
        Some("wav") => "audio/wav",
        Some("m4a") => "audio/mp4",
        Some("ogg") => "audio/ogg",
        Some("opus") => "audio/opus",
        Some("aac") => "audio/aac",
        Some("webm") => "audio/webm",
        _ => "application/octet-stream",
    }
}

pub fn read_local_track(path: &Path) -> Option<(String, PathBuf, LocalTrack)> {
    if !path.is_file() || !is_audio_file(path) {
        return None;
    }
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let path_str = canonical.to_string_lossy().to_string();
    let clean_display_path = path_str.strip_prefix(r"\\?\").unwrap_or(&path_str).to_string();
    let id = fnv1a_hex(&clean_display_path.to_ascii_lowercase());

    let fallback_title = canonical
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unknown Track")
        .trim()
        .to_string();
    let parent_name = canonical
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let format = canonical
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("AUDIO")
        .to_ascii_uppercase();

    let mut title = fallback_title;
    let mut artist = String::new();
    let mut album = String::new();
    let mut duration_sec = 0.0;
    let mut has_art = false;

    if let Ok(tagged) = Probe::open(&canonical).and_then(|p| p.read()) {
        duration_sec = tagged.properties().duration().as_secs_f64();
        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(t) = tag.title() {
                let trimmed = t.trim();
                if !trimmed.is_empty() {
                    title = trimmed.to_string();
                }
            }
            if let Some(a) = tag.artist() {
                let trimmed = a.trim();
                if !trimmed.is_empty() {
                    artist = trimmed.to_string();
                }
            }
            if let Some(al) = tag.album() {
                let trimmed = al.trim();
                if !trimmed.is_empty() {
                    album = trimmed.to_string();
                }
            }
            has_art = !tag.pictures().is_empty();
        }
    }

    if artist.is_empty() {
        artist = if !parent_name.is_empty() {
            parent_name.clone()
        } else {
            "Local File".to_string()
        };
    }

    let track = LocalTrack {
        id: id.clone(),
        path: clean_display_path,
        title,
        artist,
        album,
        duration_sec,
        duration: format_duration(duration_sec),
        has_art,
        format,
    };

    Some((id, canonical, track))
}

fn walk_dir(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > MAX_SCAN_DEPTH {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.file_type() else {
            continue;
        };
        if meta.is_dir() {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if name.starts_with('.')
                    || name.eq_ignore_ascii_case("node_modules")
                    || name.eq_ignore_ascii_case("$RECYCLE.BIN")
                    || name.eq_ignore_ascii_case("System Volume Information")
                {
                    continue;
                }
            }
            walk_dir(&path, depth + 1, out);
        } else if meta.is_file() && is_audio_file(&path) {
            out.push(path);
        }
    }
}

pub fn scan_sources(
    folders: &[String],
    loose_files: &[String],
) -> (Vec<LocalTrack>, HashMap<String, PathBuf>) {
    let mut candidate_paths: Vec<PathBuf> = Vec::new();
    for folder in folders {
        let p = PathBuf::from(folder);
        if p.is_dir() {
            walk_dir(&p, 0, &mut candidate_paths);
        }
    }
    for file in loose_files {
        let p = PathBuf::from(file);
        if p.is_file() && is_audio_file(&p) {
            candidate_paths.push(p);
        }
    }

    let mut seen_ids = HashSet::new();
    let mut tracks = Vec::new();
    let mut index = HashMap::new();

    for path in candidate_paths {
        if let Some((id, canonical, track)) = read_local_track(&path) {
            if seen_ids.insert(id.clone()) {
                index.insert(id, canonical);
                tracks.push(track);
            }
        }
    }

    tracks.sort_by(|a, b| {
        a.artist
            .to_ascii_lowercase()
            .cmp(&b.artist.to_ascii_lowercase())
            .then_with(|| a.album.to_ascii_lowercase().cmp(&b.album.to_ascii_lowercase()))
            .then_with(|| a.title.to_ascii_lowercase().cmp(&b.title.to_ascii_lowercase()))
    });

    (tracks, index)
}

fn empty_response(status: StatusCode) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(Vec::new())
        .unwrap()
}

fn parse_byte_range(range_hdr: &str, total_len: u64) -> Option<(u64, u64)> {
    let raw = range_hdr.trim().strip_prefix("bytes=")?;
    let first_part = raw.split(',').next()?.trim();
    let (start_s, end_s) = first_part.split_once('-')?;

    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 || total_len == 0 {
            return None;
        }
        let start = total_len.saturating_sub(suffix);
        return Some((start, total_len - 1));
    }

    let start: u64 = start_s.parse().ok()?;
    if start >= total_len {
        return None;
    }
    let end = if end_s.is_empty() {
        (start + MAX_RANGE_CHUNK - 1).min(total_len - 1)
    } else {
        end_s.parse::<u64>().ok()?.min(total_len - 1)
    };
    if end < start {
        return None;
    }
    Some((start, end))
}

pub fn handle_protocol_request(
    request: &Request<Vec<u8>>,
    index: &HashMap<String, PathBuf>,
) -> Response<Vec<u8>> {
    let uri_path = request.uri().path();
    let trimmed = uri_path.trim_start_matches('/');
    let Some((kind, raw_id)) = trimmed.split_once('/') else {
        return empty_response(StatusCode::NOT_FOUND);
    };
    let id = raw_id.trim_matches('/');
    let Some(file_path) = index.get(id) else {
        return empty_response(StatusCode::NOT_FOUND);
    };

    if kind == "art" {
        if let Ok(tagged) = Probe::open(file_path).and_then(|p| p.read()) {
            if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
                if let Some(pic) = tag.pictures().first() {
                    let mime = pic
                        .mime_type()
                        .map(|m| m.as_str())
                        .unwrap_or("image/jpeg");
                    return Response::builder()
                        .status(StatusCode::OK)
                        .header(header::CONTENT_TYPE, mime)
                        .header(header::CACHE_CONTROL, "public, max-age=3600")
                        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                        .body(pic.data().to_vec())
                        .unwrap();
                }
            }
        }
        return empty_response(StatusCode::NOT_FOUND);
    }

    if kind != "track" {
        return empty_response(StatusCode::NOT_FOUND);
    }

    let Ok(mut file) = File::open(file_path) else {
        return empty_response(StatusCode::NOT_FOUND);
    };
    let Ok(meta) = file.metadata() else {
        return empty_response(StatusCode::INTERNAL_SERVER_ERROR);
    };
    let total_len = meta.len();
    let mime = mime_for_path(file_path);

    if let Some(range_val) = request.headers().get(header::RANGE).and_then(|v| v.to_str().ok()) {
        let Some((start, end)) = parse_byte_range(range_val, total_len) else {
            return Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{total_len}"))
                .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                .body(Vec::new())
                .unwrap();
        };

        let chunk_len = (end - start + 1) as usize;
        if file.seek(SeekFrom::Start(start)).is_err() {
            return empty_response(StatusCode::INTERNAL_SERVER_ERROR);
        }
        let mut buf = vec![0u8; chunk_len];
        if file.read_exact(&mut buf).is_err() {
            return empty_response(StatusCode::INTERNAL_SERVER_ERROR);
        }

        return Response::builder()
            .status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_TYPE, mime)
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_LENGTH, chunk_len.to_string())
            .header(
                header::CONTENT_RANGE,
                format!("bytes {start}-{end}/{total_len}"),
            )
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .body(buf)
            .unwrap();
    }

    let mut buf = Vec::with_capacity(total_len.min(64 * 1024 * 1024) as usize);
    if file.read_to_end(&mut buf).is_err() {
        return empty_response(StatusCode::INTERNAL_SERVER_ERROR);
    }
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, buf.len().to_string())
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(buf)
        .unwrap()
}
