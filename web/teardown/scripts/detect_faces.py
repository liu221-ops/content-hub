"""Detect human faces in sampled frames of a video.

Why this exists: judging "is there a person on screen" by asking a language model
is unreliable — it misses small picture-in-picture faces and confuses "a photo of
someone" with "the creator on camera". Face detection is a deterministic algorithm
problem, so it belongs in code, not in a prompt.

Usage:
  python detect_faces.py --video <mp4> --out <json> --ffmpeg <bin> \
      [--model <onnx>] [--samples 12]

Output:
  {
    "frames": [{"t": 0.0, "faces": 1, "maxFaceRatio": 0.031, "boxes": [[x,y,w,h,score]]}],
    "faceFrameRatio": 0.75,      # 有多少比例的采样帧检测到人脸
    "maxFaceRatio": 0.12,        # 最大人脸面积占画面比例
    "creatorLikely": true,       # 大脸占比高 → 大概率本人出镜
    "pipOnly": false,            # 只有小脸 → 画中画/小窗
    "degraded": []
  }
"""

import argparse
import json
import os
import re
import subprocess
import tempfile


def run(cmd):
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def probe_duration(ffmpeg, video):
    result = run([ffmpeg, "-hide_banner", "-i", video])
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", result.stderr.decode("utf-8", "ignore"))
    if not m:
        return None
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


def probe_size(ffmpeg, video):
    result = run([ffmpeg, "-hide_banner", "-i", video])
    text = result.stderr.decode("utf-8", "ignore")
    m = re.search(r"Video:.*?(\d{2,5})x(\d{2,5})", text)
    if not m:
        return None, None
    return int(m.group(1)), int(m.group(2))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--ffmpeg", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--samples", type=int, default=12)
    args = ap.parse_args()

    degraded = []
    try:
        import cv2
    except ImportError:
        json.dump({"error": "cv2_missing"}, open(args.out, "w", encoding="utf-8"))
        return 0

    if not os.path.exists(args.model):
        json.dump({"error": "model_missing"}, open(args.out, "w", encoding="utf-8"))
        return 0

    duration = probe_duration(args.ffmpeg, args.video)
    width, height = probe_size(args.ffmpeg, args.video)
    if duration is None or not width:
        json.dump({"error": "probe_failed"}, open(args.out, "w", encoding="utf-8"))
        return 0

    detector = cv2.FaceDetectorYN.create(
        args.model, "", (width, height), score_threshold=0.6, nms_threshold=0.3, top_k=20
    )
    detector.setInputSize((width, height))

    step = duration / max(args.samples, 1)
    frames = []
    with tempfile.TemporaryDirectory() as workdir:
        t = step / 2
        while t < duration:
            path = os.path.join(workdir, f"f_{int(t * 1000)}.jpg")
            r = run([args.ffmpeg, "-hide_banner", "-y", "-ss", f"{t:.2f}", "-i", args.video,
                     "-frames:v", "1", "-q:v", "3", path])
            if r.returncode == 0 and os.path.exists(path):
                img = cv2.imread(path)
                if img is not None:
                    _, faces = detector.detect(img)
                    boxes = []
                    max_ratio = 0.0
                    if faces is not None:
                        for f in faces:
                            x, y, w, h = float(f[0]), float(f[1]), float(f[2]), float(f[3])
                            score = float(f[-1])
                            ratio = (w * h) / float(width * height)
                            max_ratio = max(max_ratio, ratio)
                            boxes.append([round(x, 1), round(y, 1), round(w, 1), round(h, 1), round(score, 3)])
                    frames.append({
                        "t": round(t, 2),
                        "faces": len(boxes),
                        "maxFaceRatio": round(max_ratio, 4),
                        "boxes": boxes,
                    })
                os.remove(path)
            t += step

    with_face = [f for f in frames if f["faces"] > 0]
    ratio = round(len(with_face) / len(frames), 3) if frames else 0.0
    max_ratio = max([f["maxFaceRatio"] for f in frames], default=0.0)

    # 经验阈值：人脸面积占画面 >1.5% 视为"看得清的人脸"，否则是小窗/远景
    big_faces = [f for f in with_face if f["maxFaceRatio"] >= 0.015]
    creator_likely = len(big_faces) / max(len(frames), 1) >= 0.3
    pip_only = len(with_face) > 0 and len(big_faces) == 0

    if not frames:
        degraded.append({"layer": "face", "reason": "未能抽帧"})

    payload = {
        "frames": frames,
        "faceFrameRatio": ratio,
        "maxFaceRatio": round(max_ratio, 4),
        "bigFaceFrameRatio": round(len(big_faces) / max(len(frames), 1), 3),
        "creatorLikely": creator_likely,
        "pipOnly": pip_only,
        "degraded": degraded,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
