"""Local ASR bridge: writes a JSON transcript with segment timestamps.

Usage: python scripts/asr_whisper.py --audio <wav> --out <json> [--model small]
Tries faster-whisper first, then mlx-whisper. Exits with code 2 when no
backend is installed so the caller can fall back to another provider.
"""

import argparse
import json
import sys


def transcribe_faster_whisper(audio: str, model_name: str):
    from faster_whisper import WhisperModel

    model = WhisperModel(model_name, device="auto", compute_type="int8")
    segments, info = model.transcribe(audio, language="zh", vad_filter=True)
    return info.language, [
        {"start": float(segment.start), "end": float(segment.end), "text": segment.text.strip()}
        for segment in segments
    ]


def transcribe_mlx(audio: str, model_name: str):
    import mlx_whisper

    result = mlx_whisper.transcribe(audio, language="zh", path_or_hf_repo=f"mlx-community/whisper-{model_name}-mlx")
    segments = [
        {"start": float(segment["start"]), "end": float(segment["end"]), "text": segment["text"].strip()}
        for segment in result.get("segments", [])
    ]
    return result.get("language", "zh"), segments


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--model", default="small")
    args = parser.parse_args()

    for backend in (transcribe_faster_whisper, transcribe_mlx):
        try:
            language, segments = backend(args.audio, args.model)
        except ImportError:
            continue
        with open(args.out, "w", encoding="utf-8") as handle:
            json.dump({"language": language, "segments": segments}, handle, ensure_ascii=False)
        return 0

    print("asr_python_deps_missing", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
