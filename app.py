import json
import mimetypes
import os
import re
import subprocess
from copy import deepcopy
from datetime import datetime
from pathlib import Path
from threading import Lock, Thread
from uuid import uuid4

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.datastructures import FileStorage
from werkzeug.utils import secure_filename


BASE_DIR = Path(__file__).resolve().parent
ASSETS_DIR = BASE_DIR / "assets"
OUTPUT_BASE_DIR = Path(os.environ.get("VIDEO_SPLITTER_OUTPUT_DIR", str(Path.home() / "Downloads")))
ALLOWED_VIDEO_MIMES = {"video/"}
ALLOWED_IMAGE_MIMES = {"image/"}
DEFAULT_CHROMA_KEY_COLOR = "#00FF00"
EXPORT_X264_PRESET = (os.environ.get("VIDEO_SPLITTER_X264_PRESET", "veryfast") or "veryfast").strip()
VIDEO_FRAME_WIDTH = 1920
VIDEO_FRAME_HEIGHT = 1080
EXPORT_JOBS: dict[str, dict] = {}
EXPORT_JOBS_LOCK = Lock()

app = Flask(__name__, static_folder=None)


def parse_time_input(value: str) -> int:
    raw = str(value or "").strip()
    if not raw:
        raise ValueError("Time value cannot be empty.")

    parts = raw.split(":")
    if len(parts) not in {2, 3}:
        raise ValueError("Use mm:ss or hh:mm:ss format.")

    if not all(part.isdigit() for part in parts):
        raise ValueError("Time must contain only numbers and colons.")

    numbers = [int(part) for part in parts]

    if len(numbers) == 2:
        minutes, seconds = numbers
        if seconds > 59:
            raise ValueError("Seconds must be between 00 and 59.")
        return (minutes * 60) + seconds

    hours, minutes, seconds = numbers
    if minutes > 59 or seconds > 59:
        raise ValueError("Minutes and seconds must be between 00 and 59.")

    return (hours * 3600) + (minutes * 60) + seconds


def format_clock_label(total_seconds: float) -> str:
    safe_value = max(0, int(round(total_seconds)))
    hours = safe_value // 3600
    minutes = (safe_value % 3600) // 60
    seconds = safe_value % 60
    if hours > 0:
        return f"{hours:02}:{minutes:02}:{seconds:02}"
    return f"{minutes:02}:{seconds:02}"


def parse_position_input(value: str, label: str) -> int:
    raw = str(value or "").strip()
    if not raw:
        return 0

    try:
        return int(round(float(raw)))
    except ValueError as error:
        raise ValueError(f"{label} must be a valid number.") from error


def parse_scale_input(value: str) -> float:
    raw = str(value or "").strip()
    if not raw:
        return 1.0

    try:
        scale = float(raw)
    except ValueError as error:
        raise ValueError("Scale must be a valid number.") from error

    if scale <= 0:
        raise ValueError("Scale must be greater than zero.")

    return scale


def parse_boolean_flag(value: str) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on"}


def format_ffmpeg_time(total_seconds: float) -> str:
    total_milliseconds = max(0, int(round(float(total_seconds) * 1000)))
    hours = total_milliseconds // 3_600_000
    minutes = (total_milliseconds % 3_600_000) // 60_000
    seconds = (total_milliseconds % 60_000) / 1000
    return f"{hours:02}:{minutes:02}:{seconds:06.3f}"


def get_video_duration(video_path: Path) -> float:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(video_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(result.stdout.strip())


def get_media_dimensions(media_path: Path) -> tuple[int, int]:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "json",
            str(media_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    payload = json.loads(result.stdout or "{}")
    streams = payload.get("streams") or []
    if not streams:
        raise ValueError("Could not read the uploaded media dimensions.")

    width = int(streams[0].get("width") or 0)
    height = int(streams[0].get("height") or 0)
    if width <= 0 or height <= 0:
        raise ValueError("Uploaded media must have valid width and height.")

    return width, height


def build_output_folder() -> Path:
    date_folder_name = datetime.now().strftime("%Y-%m-%d")
    target = OUTPUT_BASE_DIR / date_folder_name
    target.mkdir(parents=True, exist_ok=True)
    return target


def ensure_unique_path(path: Path) -> Path:
    if not path.exists():
        return path

    stem = path.stem
    suffix = path.suffix
    counter = 2
    while True:
        candidate = path.with_name(f"{stem}_{counter}{suffix}")
        if not candidate.exists():
            return candidate
        counter += 1


def normalize_hex_color(value: str) -> str:
    raw = str(value or "").strip()
    if not re.fullmatch(r"#?[0-9A-Fa-f]{6}", raw):
        raise ValueError("Chroma key color must be a 6-digit hex value.")
    return f"0x{raw.lstrip('#').upper()}"


def run_ffmpeg(command: list[str], context: str) -> None:
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        stderr = (result.stderr or "").strip()
        raise RuntimeError(f"{context}: {stderr or 'Unknown ffmpeg error'}")


def validate_uploaded_file_object(uploaded_file: FileStorage, allowed_prefixes: set[str], label: str) -> None:
    if not uploaded_file.filename:
        raise ValueError(f"No {label} file was selected.")

    mime_type = (uploaded_file.mimetype or "").lower()
    if mime_type and not any(mime_type.startswith(prefix) for prefix in allowed_prefixes):
        raise ValueError(f"Uploaded file is not recognized as a {label}.")


def get_required_uploaded_file(field_name: str, allowed_prefixes: set[str], label: str) -> FileStorage:
    if field_name not in request.files:
        raise ValueError(f"No {label} file was uploaded.")

    uploaded_file = request.files[field_name]
    validate_uploaded_file_object(uploaded_file, allowed_prefixes, label)
    return uploaded_file


def get_optional_uploaded_file(field_name: str, allowed_prefixes: set[str], label: str) -> FileStorage | None:
    uploaded_file = request.files.get(field_name)
    if not uploaded_file or not uploaded_file.filename:
        return None

    validate_uploaded_file_object(uploaded_file, allowed_prefixes, label)
    return uploaded_file


def build_temp_upload_path(prefix: str, original_name: str, mime_type: str, fallback_suffix: str) -> Path:
    extension = Path(original_name).suffix or mimetypes.guess_extension(mime_type or "") or fallback_suffix
    return BASE_DIR / f"{prefix}_{uuid4().hex}{extension}"


def save_upload(uploaded_file: FileStorage, prefix: str, fallback_suffix: str) -> tuple[Path, str]:
    original_name = secure_filename(uploaded_file.filename) or f"{prefix}_{uuid4().hex}{fallback_suffix}"
    temp_path = build_temp_upload_path(prefix, original_name, uploaded_file.mimetype or "", fallback_suffix)
    uploaded_file.save(temp_path)
    return temp_path, original_name


def parse_clips_payload(raw_value: str, require_non_empty: bool) -> list[dict]:
    raw = str(raw_value or "").strip()
    if not raw:
        if require_non_empty:
            raise ValueError("No clip ranges were provided.")
        return []

    clips = json.loads(raw)
    if not isinstance(clips, list):
        raise ValueError("Clip ranges must be provided as a list.")
    if require_non_empty and not clips:
        raise ValueError("Please add at least one clip range.")
    return clips


def validate_clip_ranges(clips: list[dict], video_duration: float, prefix: str) -> list[dict]:
    validated = []

    for index, clip in enumerate(clips, start=1):
        if not isinstance(clip, dict):
            raise ValueError(f"{prefix} {index} is invalid.")

        start_seconds = parse_time_input(clip.get("start", ""))
        end_seconds = parse_time_input(clip.get("end", ""))

        if end_seconds <= start_seconds:
            raise ValueError(f"{prefix} {index}: end time must be greater than start time.")
        if end_seconds > video_duration:
            raise ValueError(f"{prefix} {index}: end time is longer than the uploaded video duration.")

        duration_seconds = end_seconds - start_seconds
        validated.append(
            {
                "start_seconds": start_seconds,
                "end_seconds": end_seconds,
                "duration_seconds": duration_seconds,
                "start_label": format_clock_label(start_seconds),
                "end_label": format_clock_label(end_seconds),
                "duration_label": format_clock_label(duration_seconds),
            }
        )

    return validated


def build_video_output_path(output_folder: Path, index: int, suffix: str) -> Path:
    return ensure_unique_path(output_folder / f"video_{index}{suffix}")


def build_shorts_output_path(output_folder: Path, original_name: str, index: int, total_count: int) -> Path:
    source_stem = secure_filename(Path(original_name).stem) or f"shorts_{uuid4().hex}"
    if total_count == 1:
        filename = f"{source_stem}_shorts.mp4"
    else:
        filename = f"{source_stem}_shorts_{index}.mp4"
    return ensure_unique_path(output_folder / filename)


def copy_single_video_clip(
    video_path: Path,
    output_path: Path,
    start_seconds: float,
    duration_seconds: float,
    clip_index: int,
) -> None:
    command = [
        "ffmpeg",
        "-y",
        "-ss",
        format_ffmpeg_time(start_seconds),
        "-t",
        format_ffmpeg_time(duration_seconds),
        "-i",
        str(video_path),
        "-c",
        "copy",
        str(output_path),
    ]
    run_ffmpeg(command, f"ffmpeg failed for clip {clip_index}")


def render_single_framed_clip(
    video_path: Path,
    frame_path: Path,
    output_path: Path,
    output_width: int,
    output_height: int,
    start_seconds: float,
    duration_seconds: float,
    x_position: int,
    y_position: int,
    scale: float,
    chroma_key_enabled: bool,
    chroma_key_value: str,
    frame_preprocessed: bool,
    clip_index: int,
) -> None:
    safe_duration = max(0.1, float(duration_seconds))
    if frame_preprocessed or not chroma_key_enabled:
        frame_filter = "[1:v]format=rgba[frame];"
    else:
        frame_filter = f"[1:v]format=rgba,colorkey={chroma_key_value}:0.12:0.08[frame];"

    filter_complex = (
        f"[0:v]scale=trunc(iw*{scale}/2)*2:trunc(ih*{scale}/2)*2[video];"
        f"{frame_filter}"
        f"[2:v][video]overlay={x_position}:{y_position}[composite];"
        f"[composite][frame]overlay=0:0:shortest=1[outv]"
    )

    command = [
        "ffmpeg",
        "-y",
        "-ss",
        format_ffmpeg_time(start_seconds),
        "-t",
        format_ffmpeg_time(safe_duration),
        "-i",
        str(video_path),
        "-loop",
        "1",
        "-i",
        str(frame_path),
        "-f",
        "lavfi",
        "-i",
        f"color=c=black:s={output_width}x{output_height}:d={safe_duration:.3f}",
        "-filter_complex",
        filter_complex,
        "-map",
        "[outv]",
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-preset",
        EXPORT_X264_PRESET,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        "-shortest",
        str(output_path),
    ]
    run_ffmpeg(command, f"ffmpeg failed while rendering framed clip {clip_index}")


def build_job_clip_entries(clips: list[dict], prefix: str) -> list[dict]:
    return [
        {
            "index": index,
            "label": f"{prefix}_{index}",
            "start": clip["start_label"],
            "end": clip["end_label"],
            "duration": clip["duration_label"],
            "status": "queued",
            "status_text": "Queued",
            "file": None,
            "error": None,
        }
        for index, clip in enumerate(clips, start=1)
    ]


def create_export_job(
    kind: str,
    clips: list[dict],
    output_folder: Path,
    frame_enabled: bool,
    chroma_key_enabled: bool,
    chroma_key_color: str,
) -> str:
    job_id = uuid4().hex
    job = {
        "job_id": job_id,
        "kind": kind,
        "status": "queued",
        "message": "Queued for export.",
        "error": None,
        "output_folder": str(output_folder),
        "files": [],
        "frame_enabled": frame_enabled,
        "chroma_key_enabled": chroma_key_enabled,
        "chroma_key_color": chroma_key_color,
        "created_at": datetime.utcnow().isoformat() + "Z",
        "started_at": None,
        "completed_at": None,
        "clips": clips,
    }
    with EXPORT_JOBS_LOCK:
        EXPORT_JOBS[job_id] = job
    return job_id


def get_job_snapshot(job_id: str) -> dict | None:
    with EXPORT_JOBS_LOCK:
        job = EXPORT_JOBS.get(job_id)
        return deepcopy(job) if job else None


def update_job(job_id: str, **changes) -> None:
    with EXPORT_JOBS_LOCK:
        job = EXPORT_JOBS.get(job_id)
        if not job:
            return
        job.update(changes)


def update_job_clip(job_id: str, clip_index: int, **changes) -> None:
    with EXPORT_JOBS_LOCK:
        job = EXPORT_JOBS.get(job_id)
        if not job:
            return
        clips = job.get("clips") or []
        if 1 <= clip_index <= len(clips):
            clips[clip_index - 1].update(changes)


def mark_remaining_clips_skipped(job_id: str, start_index: int, reason: str) -> None:
    snapshot = get_job_snapshot(job_id)
    if not snapshot:
        return

    for clip in snapshot.get("clips", []):
        if clip["index"] < start_index:
            continue
        if clip["status"] in {"completed", "failed"}:
            continue
        update_job_clip(job_id, clip["index"], status="skipped", status_text=reason)


def finalize_job_success(job_id: str, files: list[str], message: str) -> None:
    update_job(
        job_id,
        status="completed",
        message=message,
        files=files,
        completed_at=datetime.utcnow().isoformat() + "Z",
    )


def finalize_job_failure(job_id: str, error_message: str) -> None:
    update_job(
        job_id,
        status="failed",
        message=error_message,
        error=error_message,
        completed_at=datetime.utcnow().isoformat() + "Z",
    )


def cleanup_paths(*paths: Path | None) -> None:
    for path in paths:
        if path and path.exists():
            path.unlink(missing_ok=True)


def run_video_export_job(
    job_id: str,
    video_path: Path,
    validated_clips: list[dict],
    output_folder: Path,
    frame_path: Path | None,
    frame_preprocessed: bool,
    chroma_key_enabled: bool,
    chroma_key_color: str,
    x_position: int,
    y_position: int,
    scale: float,
) -> None:
    current_index = 0
    saved_files: list[str] = []
    suffix = video_path.suffix or ".mp4"

    update_job(
        job_id,
        status="running",
        message="Preparing video export...",
        started_at=datetime.utcnow().isoformat() + "Z",
    )

    try:
        chroma_key_value = normalize_hex_color(chroma_key_color)
        for current_index, clip in enumerate(validated_clips, start=1):
            update_job(
                job_id,
                message=f"Exporting video clip {current_index} of {len(validated_clips)}...",
            )
            update_job_clip(job_id, current_index, status="exporting", status_text="Exporting now...")

            if frame_path:
                output_path = build_video_output_path(output_folder, current_index, ".mp4")
                render_single_framed_clip(
                    video_path=video_path,
                    frame_path=frame_path,
                    output_path=output_path,
                    output_width=VIDEO_FRAME_WIDTH,
                    output_height=VIDEO_FRAME_HEIGHT,
                    start_seconds=clip["start_seconds"],
                    duration_seconds=clip["duration_seconds"],
                    x_position=x_position,
                    y_position=y_position,
                    scale=scale,
                    chroma_key_enabled=chroma_key_enabled,
                    chroma_key_value=chroma_key_value,
                    frame_preprocessed=frame_preprocessed,
                    clip_index=current_index,
                )
            else:
                output_path = build_video_output_path(output_folder, current_index, suffix)
                copy_single_video_clip(
                    video_path=video_path,
                    output_path=output_path,
                    start_seconds=clip["start_seconds"],
                    duration_seconds=clip["duration_seconds"],
                    clip_index=current_index,
                )

            saved_files.append(output_path.name)
            update_job_clip(
                job_id,
                current_index,
                status="completed",
                status_text=f"Saved {output_path.name}",
                file=output_path.name,
            )
            update_job(job_id, files=saved_files)

        finalize_job_success(
            job_id,
            saved_files,
            f"Saved {len(saved_files)} video clip{'s' if len(saved_files) != 1 else ''}.",
        )
    except Exception as error:
        error_message = str(error)
        if current_index:
            update_job_clip(
                job_id,
                current_index,
                status="failed",
                status_text=error_message,
                error=error_message,
            )
            mark_remaining_clips_skipped(job_id, current_index + 1, "Skipped after export failure.")
        finalize_job_failure(job_id, f"Video export failed: {error_message}")
    finally:
        cleanup_paths(video_path, frame_path)


def run_shorts_export_job(
    job_id: str,
    video_path: Path,
    video_name: str,
    frame_path: Path,
    frame_width: int,
    frame_height: int,
    validated_clips: list[dict],
    output_folder: Path,
    frame_preprocessed: bool,
    chroma_key_enabled: bool,
    chroma_key_color: str,
    x_position: int,
    y_position: int,
    scale: float,
) -> None:
    current_index = 0
    saved_files: list[str] = []

    update_job(
        job_id,
        status="running",
        message="Preparing shorts export...",
        started_at=datetime.utcnow().isoformat() + "Z",
    )

    try:
        chroma_key_value = normalize_hex_color(chroma_key_color)
        for current_index, clip in enumerate(validated_clips, start=1):
            update_job(
                job_id,
                message=f"Rendering shorts clip {current_index} of {len(validated_clips)}...",
            )
            update_job_clip(job_id, current_index, status="exporting", status_text="Rendering now...")

            output_path = build_shorts_output_path(output_folder, video_name, current_index, len(validated_clips))
            render_single_framed_clip(
                video_path=video_path,
                frame_path=frame_path,
                output_path=output_path,
                output_width=frame_width,
                output_height=frame_height,
                start_seconds=clip["start_seconds"],
                duration_seconds=clip["duration_seconds"],
                x_position=x_position,
                y_position=y_position,
                scale=scale,
                chroma_key_enabled=chroma_key_enabled,
                chroma_key_value=chroma_key_value,
                frame_preprocessed=frame_preprocessed,
                clip_index=current_index,
            )

            saved_files.append(output_path.name)
            update_job_clip(
                job_id,
                current_index,
                status="completed",
                status_text=f"Saved {output_path.name}",
                file=output_path.name,
            )
            update_job(job_id, files=saved_files)

        finalize_job_success(
            job_id,
            saved_files,
            f"Saved {len(saved_files)} shorts clip{'s' if len(saved_files) != 1 else ''}.",
        )
    except Exception as error:
        error_message = str(error)
        if current_index:
            update_job_clip(
                job_id,
                current_index,
                status="failed",
                status_text=error_message,
                error=error_message,
            )
            mark_remaining_clips_skipped(job_id, current_index + 1, "Skipped after render failure.")
        finalize_job_failure(job_id, f"Shorts export failed: {error_message}")
    finally:
        cleanup_paths(video_path, frame_path)


def start_background_job(target, **kwargs) -> None:
    Thread(target=target, kwargs=kwargs, daemon=True).start()


@app.get("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/assets/<path:filename>")
def assets(filename: str):
    return send_from_directory(ASSETS_DIR, filename)


@app.get("/api/jobs/<job_id>")
def get_export_job(job_id: str):
    job = get_job_snapshot(job_id)
    if not job:
        return jsonify({"error": "Export job not found."}), 404
    return jsonify(job)


@app.post("/api/split")
def start_video_export():
    temp_video_path: Path | None = None
    temp_frame_path: Path | None = None

    try:
        uploaded_video = get_required_uploaded_file("video", ALLOWED_VIDEO_MIMES, "video")
        uploaded_frame = get_optional_uploaded_file("frame", ALLOWED_IMAGE_MIMES, "frame image")

        clips = parse_clips_payload(request.form.get("clips", ""), require_non_empty=True)
        temp_video_path, _ = save_upload(uploaded_video, "_upload", ".mp4")

        video_duration = get_video_duration(temp_video_path)
        validated_clips = validate_clip_ranges(clips, video_duration, "Clip")
        output_folder = build_output_folder()

        frame_enabled = uploaded_frame is not None
        frame_preprocessed = False
        chroma_key_enabled = False
        chroma_key_color = request.form.get("chroma_key_color", DEFAULT_CHROMA_KEY_COLOR) or DEFAULT_CHROMA_KEY_COLOR
        x_position = 0
        y_position = 0
        scale = 1.0

        if uploaded_frame is not None:
            temp_frame_path, _ = save_upload(uploaded_frame, "_video_frame", ".png")
            frame_width, frame_height = get_media_dimensions(temp_frame_path)
            if (frame_width, frame_height) != (VIDEO_FRAME_WIDTH, VIDEO_FRAME_HEIGHT):
                raise ValueError("Video frame overlay must be exactly 1920 x 1080.")

            x_position = parse_position_input(request.form.get("x_position", "0"), "X position")
            y_position = parse_position_input(request.form.get("y_position", "0"), "Y position")
            scale = parse_scale_input(request.form.get("scale", "1"))
            frame_preprocessed = parse_boolean_flag(request.form.get("frame_preprocessed", ""))
            chroma_key_enabled = parse_boolean_flag(request.form.get("enable_chroma_key", ""))

        job_id = create_export_job(
            kind="videos",
            clips=build_job_clip_entries(validated_clips, "video"),
            output_folder=output_folder,
            frame_enabled=frame_enabled,
            chroma_key_enabled=chroma_key_enabled,
            chroma_key_color=chroma_key_color,
        )

        start_background_job(
            run_video_export_job,
            job_id=job_id,
            video_path=temp_video_path,
            validated_clips=validated_clips,
            output_folder=output_folder,
            frame_path=temp_frame_path,
            frame_preprocessed=frame_preprocessed,
            chroma_key_enabled=chroma_key_enabled,
            chroma_key_color=chroma_key_color,
            x_position=x_position,
            y_position=y_position,
            scale=scale,
        )

        temp_video_path = None
        temp_frame_path = None

        return jsonify(
            {
                "success": True,
                "job_id": job_id,
                "status": "queued",
                "output_folder": str(output_folder),
                "frame_enabled": frame_enabled,
                "chroma_key_enabled": chroma_key_enabled,
                "chroma_key_color": chroma_key_color,
            }
        ), 202

    except subprocess.CalledProcessError as error:
        message = (error.stderr or error.stdout or str(error)).strip()
        return jsonify({"error": message or "Video analysis failed."}), 500
    except (ValueError, RuntimeError, json.JSONDecodeError) as error:
        return jsonify({"error": str(error)}), 400
    finally:
        cleanup_paths(temp_video_path, temp_frame_path)


@app.post("/api/shorts")
def start_shorts_export():
    temp_video_path: Path | None = None
    temp_frame_path: Path | None = None

    try:
        uploaded_video = get_required_uploaded_file("video", ALLOWED_VIDEO_MIMES, "video")
        uploaded_frame = get_required_uploaded_file("frame", ALLOWED_IMAGE_MIMES, "frame image")

        x_position = parse_position_input(request.form.get("x_position", "0"), "X position")
        y_position = parse_position_input(request.form.get("y_position", "0"), "Y position")
        scale = parse_scale_input(request.form.get("scale", "1"))
        frame_preprocessed = parse_boolean_flag(request.form.get("frame_preprocessed", ""))
        chroma_key_enabled = parse_boolean_flag(request.form.get("enable_chroma_key", ""))
        chroma_key_color = request.form.get("chroma_key_color", DEFAULT_CHROMA_KEY_COLOR) or DEFAULT_CHROMA_KEY_COLOR

        temp_video_path, video_name = save_upload(uploaded_video, "_shorts_video", ".mp4")
        temp_frame_path, _ = save_upload(uploaded_frame, "_shorts_frame", ".png")

        frame_width, frame_height = get_media_dimensions(temp_frame_path)
        video_duration = get_video_duration(temp_video_path)
        requested_clips = parse_clips_payload(request.form.get("clips", ""), require_non_empty=True)
        validated_clips = validate_clip_ranges(requested_clips, video_duration, "Shorts clip")
        output_folder = build_output_folder()

        job_id = create_export_job(
            kind="shorts",
            clips=build_job_clip_entries(validated_clips, "shorts"),
            output_folder=output_folder,
            frame_enabled=True,
            chroma_key_enabled=chroma_key_enabled,
            chroma_key_color=chroma_key_color,
        )

        start_background_job(
            run_shorts_export_job,
            job_id=job_id,
            video_path=temp_video_path,
            video_name=video_name,
            frame_path=temp_frame_path,
            frame_width=frame_width,
            frame_height=frame_height,
            validated_clips=validated_clips,
            output_folder=output_folder,
            frame_preprocessed=frame_preprocessed,
            chroma_key_enabled=chroma_key_enabled,
            chroma_key_color=chroma_key_color,
            x_position=x_position,
            y_position=y_position,
            scale=scale,
        )

        temp_video_path = None
        temp_frame_path = None

        return jsonify(
            {
                "success": True,
                "job_id": job_id,
                "status": "queued",
                "output_folder": str(output_folder),
                "frame_size": {"width": frame_width, "height": frame_height},
                "chroma_key_enabled": chroma_key_enabled,
                "chroma_key_color": chroma_key_color,
            }
        ), 202

    except subprocess.CalledProcessError as error:
        message = (error.stderr or error.stdout or str(error)).strip()
        return jsonify({"error": message or "Media analysis failed."}), 500
    except (ValueError, RuntimeError, json.JSONDecodeError) as error:
        return jsonify({"error": str(error)}), 400
    finally:
        cleanup_paths(temp_video_path, temp_frame_path)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
