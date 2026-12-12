"""Local L1 video features: scene cuts, burned-in subtitle OCR, acoustic energy.

Usage: python scripts/features_video.py --video <mp4> --out <json> [--ffmpeg <bin>]
Uses only the standard library plus ffmpeg, so it runs without a virtualenv.
OCR needs rapidocr-onnxruntime; when it is missing the script still writes the
other signals and records the reason under "degraded".
"""

import argparse
import array
import json
import math
import os
import re
import subprocess
import sys
import tempfile

SCENE_THRESHOLD = 0.35
ENERGY_WINDOW_SECONDS = 1.0
OCR_INTERVAL_SECONDS = 3.0
OCR_MAX_FRAMES = 24
SAMPLE_RATE = 16000


def run(command):
    return subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def scene_cuts(ffmpeg, video):
    result = run(
        [
            ffmpeg,
            "-hide_banner",
            "-i",
            video,
            "-vf",
            f"select='gt(scene,{SCENE_THRESHOLD})',metadata=print:file=-",
            "-an",
            "-f",
            "null",
            "-",
        ]
    )
    cuts = []
    pending = None
    for line in result.stdout.decode("utf-8", "ignore").splitlines():
        if line.startswith("frame:") and "pts_time:" in line:
            match = re.search(r"pts_time:([0-9.]+)", line)
            if match:
                pending = {"t": round(float(match.group(1)), 2), "score": 0.0}
                cuts.append(pending)
        elif "lavfi.scene_score=" in line and pending is not None:
            pending["score"] = round(float(line.split("=", 1)[1]), 3)
    return cuts


def energy_curve(ffmpeg, video):
    result = run(
        [
            ffmpeg,
            "-hide_banner",
            "-i",
            video,
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(SAMPLE_RATE),
            "-f",
            "s16le",
            "-",
        ]
    )
    raw = result.stdout
    samples_per_window = int(SAMPLE_RATE * ENERGY_WINDOW_SECONDS)
    values = []
    for offset in range(0, len(raw) - 1, samples_per_window * 2):
        chunk = raw[offset : offset + samples_per_window * 2]
        usable = len(chunk) - (len(chunk) % 2)
        if usable == 0:
            break
        samples = array.array("h")
        samples.frombytes(chunk[:usable])
        total = sum(sample * sample for sample in samples)
        values.append(math.sqrt(total / len(samples)) / 32768.0)
    return values


def label_energy(values):
    if not values:
        return []
    ordered = sorted(values)
    peak = ordered[int(len(ordered) * 0.85)] or 1e-9
    floor = ordered[int(len(ordered) * 0.4)] or 1e-9
    labels = []
    for index, value in enumerate(values):
        if value >= peak:
            label = "峰值"
        elif value >= floor:
            label = "上升"
        else:
            label = "平稳"
        labels.append({"t": round(index * ENERGY_WINDOW_SECONDS, 2), "label": label})
    return labels


def ocr_frames(ffmpeg, video, workdir, interval=OCR_INTERVAL_SECONDS, max_frames=OCR_MAX_FRAMES):
    try:
        from rapidocr_onnxruntime import RapidOCR
    except ImportError:
        return None, "ocr_dep_missing: 未安装 rapidocr-onnxruntime"

    probe = run([ffmpeg, "-hide_banner", "-i", video])
    duration_match = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", probe.stderr.decode("utf-8", "ignore"))
    if not duration_match:
        return [], None
    duration = (
        int(duration_match.group(1)) * 3600
        + int(duration_match.group(2)) * 60
        + float(duration_match.group(3))
    )
    step = max(interval, duration / max_frames)

    engine = RapidOCR()
    results = []
    timestamp = 0.0
    while timestamp < duration:
        frame = os.path.join(workdir, f"frame_{int(timestamp * 1000)}.jpg")
        extracted = run(
            [ffmpeg, "-hide_banner", "-ss", f"{timestamp:.2f}", "-i", video, "-frames:v", "1", "-q:v", "4", frame]
        )
        if extracted.returncode == 0 and os.path.exists(frame):
            detected, _ = engine(frame)
            for entry in detected or []:
                box, text = entry[0], entry[1]
                height = max(point[1] for point in box)
                if text and text.strip():
                    results.append({"t": round(timestamp, 2), "text": text.strip(), "y": round(height, 1)})
            os.remove(frame)
        timestamp += step
    return results, None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--ffmpeg", required=True)
    parser.add_argument("--ocr-interval", type=float, default=OCR_INTERVAL_SECONDS)
    parser.add_argument("--ocr-max-frames", type=int, default=OCR_MAX_FRAMES)
    args = parser.parse_args()

    degraded = []
    cuts = scene_cuts(args.ffmpeg, args.video)
    if not cuts:
        degraded.append({"layer": "scene", "reason": "未检测到明显切点或场景检测失败"})

    values = energy_curve(args.ffmpeg, args.video)
    if not values:
        degraded.append({"layer": "energy", "reason": "未能解码音轨"})

    with tempfile.TemporaryDirectory() as workdir:
        try:
            ocr, ocr_reason = ocr_frames(args.ffmpeg, args.video, workdir, args.ocr_interval, args.ocr_max_frames)
        except Exception as error:  # OCR backends raise a wide range of errors
            ocr, ocr_reason = None, f"ocr_failed: {error}"
    if ocr_reason:
        degraded.append({"layer": "ocr", "reason": ocr_reason})

    cuts_per_minute = round(len(cuts) / max(len(values) * ENERGY_WINDOW_SECONDS / 60.0, 1e-6), 2) if values else 0.0
    gaps = [cuts[index + 1]["t"] - cuts[index]["t"] for index in range(len(cuts) - 1)]
    gaps.sort()
    median_shot = round(gaps[len(gaps) // 2], 2) if gaps else None

    payload = {
        "sceneCuts": cuts,
        "ocr": ocr or [],
        "energy": [{"t": round(index * ENERGY_WINDOW_SECONDS, 2), "rms": round(value, 4)} for index, value in enumerate(values)],
        "emotion": label_energy(values),
        "cutsPerMinute": cuts_per_minute,
        "medianShotSeconds": median_shot,
        "degraded": degraded,
    }
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
