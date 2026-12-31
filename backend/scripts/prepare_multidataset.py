"""Download and merge open Hugging Face road-damage & pothole datasets into PaveSight's 4-class YOLO format.

Unified classes (matches PaveSight AI backend/app/config.py):
  0: D00  (Longitudinal crack)
  1: D10  (Transverse crack)
  2: D20  (Alligator crack)
  3: D40  (Pothole)

All datasets used here are open, non-gated Hugging Face datasets (no scraping or login):
  - dronefreak/RDD2022               (CC BY-SA 4.0) — China_Drone (aerial), Japan, India, Czech, Norway, USA
  - sumadixSk/pothole-dataset        (Apache-2.0)   — MWPD (Multi-Weather Pothole Detection)
  - rupesh002/pothole-detection-dataset (MIT)       — Street/road potholes
  - Hanno100/RoadDamageDetection-Egypt (Apache-2.0) — Egypt rough-road damage
  - Ryukijano/Pothole-detection-Yolov8 (OpenRAIL)   — Pothole YOLOv8 dataset

Usage (recommended on Google Colab / Kaggle T4 GPU or any CUDA machine):
  python backend/scripts/prepare_multidataset.py --output datasets/pavesight_unified --max-rdd-per-country 1500
"""

from __future__ import annotations

import argparse
import hashlib
import random
import re
import shutil
import zipfile
from collections import Counter
from pathlib import Path

import yaml

CLASS_NAMES = {
    0: "D00",
    1: "D10",
    2: "D20",
    3: "D40",
}

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def map_label_to_pavesight(raw_name: str) -> int | None:
    """Map heterogeneous dataset class names into PaveSight's 0..3 taxonomy (or None to skip)."""
    s = re.sub(r"[-_]+", " ", str(raw_name).strip().lower()).strip()
    if s in {"d00", "d01"} or "longitudinal" in s:
        return 0
    if s in {"d10", "d11"} or "transverse" in s:
        return 1
    if s in {"d20", "d21"} or "alligator" in s or "crocodile" in s or "fatigue" in s:
        return 2
    if s in {"d40", "pothole", "potholes", "pot hole", "hole", "nid de poul"} or "pothole" in s:
        return 3
    return None


def parse_yolo_yaml(yaml_path: Path) -> dict[int, str]:
    """Read class id -> name mapping from a dataset data.yaml file."""
    data = yaml.safe_load(yaml_path.read_text(encoding="utf-8", errors="ignore")) or {}
    names = data.get("names", {})
    if isinstance(names, list):
        return {i: str(v) for i, v in enumerate(names)}
    if isinstance(names, dict):
        return {int(k): str(v) for k, v in names.items()}
    return {}


def remap_label_file(src_lbl: Path, id_map: dict[int, int]) -> list[str]:
    """Convert YOLO label lines (bbox or polygon-to-bbox) into unified class IDs."""
    if not src_lbl.exists():
        return []
    out: list[str] = []
    for raw_line in src_lbl.read_text(encoding="utf-8", errors="ignore").splitlines():
        parts = raw_line.strip().split()
        if len(parts) < 5:
            continue
        try:
            old_cls = int(float(parts[0]))
        except ValueError:
            continue
        new_cls = id_map.get(old_cls)
        if new_cls is None:
            continue
        nums = []
        try:
            nums = [float(v) for v in parts[1:]]
        except ValueError:
            continue
        if len(nums) == 4:
            cx, cy, w, h = nums
        elif len(nums) >= 6 and len(nums) % 2 == 0:
            xs = nums[0::2]
            ys = nums[1::2]
            x1, x2 = max(0.0, min(xs)), min(1.0, max(xs))
            y1, y2 = max(0.0, min(ys)), min(1.0, max(ys))
            w, h = x2 - x1, y2 - y1
            cx, cy = x1 + w / 2.0, y1 + h / 2.0
        else:
            continue
        if not (0.0 < w <= 1.0 and 0.0 < h <= 1.0 and 0.0 <= cx <= 1.0 and 0.0 <= cy <= 1.0):
            continue
        out.append(f"{new_cls} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}")
    return out


def md5_file(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_yolo_pairs(root: Path, source_tag: str, seen_hashes: set[str]) -> tuple[list[tuple[Path, list[str], str]], Counter]:
    """Discover data.yaml + image/label pairs inside an extracted YOLO dataset tree."""
    yamls = list(root.rglob("data.yaml")) + list(root.rglob("dataset.yaml"))
    pairs: list[tuple[Path, list[str], str]] = []
    cls_counts: Counter = Counter()

    if yamls:
        raw_names = parse_yolo_yaml(yamls[0])
    else:
        # Fallback for single-class pothole archives without data.yaml
        raw_names = {0: "pothole"}

    id_map: dict[int, int] = {}
    for k, v in raw_names.items():
        mapped = map_label_to_pavesight(v)
        if mapped is not None:
            id_map[k] = mapped

    print(f"[{source_tag}] detected classes={raw_names} -> mapped={id_map}")
    if not id_map:
        print(f"[{source_tag}] skipping: no matching road-damage/pothole classes")
        return pairs, cls_counts

    images = [p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS]
    for img_path in images:
        digest = md5_file(img_path)
        if digest in seen_hashes:
            continue
        # Resolve matching YOLO label file
        parts = list(img_path.parts)
        lbl_candidates: list[Path] = []
        for idx in range(len(parts) - 1, -1, -1):
            if parts[idx].lower() == "images":
                cand = Path(*parts[:idx], "labels", *parts[idx + 1 :]).with_suffix(".txt")
                lbl_candidates.append(cand)
                break
        lbl_candidates.append(img_path.with_suffix(".txt"))
        lbl_path = next((c for c in lbl_candidates if c.exists()), None)
        lines = remap_label_file(lbl_path, id_map) if lbl_path else []
        if not lines:
            # Keep a small subset of empty-label negative frames (controlled by caller)
            pairs.append((img_path, [], f"{source_tag}_{digest[:10]}"))
            seen_hashes.add(digest)
            continue
        for line in lines:
            cls_counts[int(line.split()[0])] += 1
        pairs.append((img_path, lines, f"{source_tag}_{digest[:10]}"))
        seen_hashes.add(digest)
    return pairs, cls_counts


def ingest_zip_dataset(repo_id: str, filename: str, tag: str, work_dir: Path, seen_hashes: set[str]):
    from huggingface_hub import hf_hub_download

    print(f"\n--- Downloading {repo_id}/{filename} ---")
    local_zip = Path(hf_hub_download(repo_id=repo_id, filename=filename, repo_type="dataset"))
    extract_dir = work_dir / f"ext_{tag}"
    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(local_zip, "r") as zf:
        zf.extractall(extract_dir)
    return collect_yolo_pairs(extract_dir, tag, seen_hashes)


def ingest_snapshot_dataset(repo_id: str, tag: str, work_dir: Path, seen_hashes: set[str]):
    from huggingface_hub import snapshot_download

    print(f"\n--- Downloading snapshot {repo_id} ---")
    dl_dir = Path(snapshot_download(repo_id=repo_id, repo_type="dataset", local_dir=work_dir / f"snap_{tag}"))
    return collect_yolo_pairs(dl_dir, tag, seen_hashes)


def ingest_rdd2022_subset(work_dir: Path, max_per_country: int, seen_hashes: set[str]):
    """Download China_Drone (ALL available) + balanced multi-country RDD2022 from dronefreak/RDD2022."""
    from huggingface_hub import HfApi, hf_hub_download

    api = HfApi()
    repo_id = "dronefreak/RDD2022"
    print(f"\n--- Listing {repo_id} ---")
    all_files = api.list_repo_files(repo_id=repo_id, repo_type="dataset")
    img_files = [f for f in all_files if f.startswith("data/images/train/") and f.lower().endswith((".jpg", ".png"))]
    lbl_set = {f for f in all_files if f.startswith("data/labels/train/") and f.lower().endswith(".txt")}

    by_country: dict[str, list[str]] = {}
    for f in img_files:
        name = Path(f).name
        if name.startswith("China_Drone"):
            key = "China_Drone"
        elif name.startswith("China_MotorBike"):
            key = "China_MotorBike"
        else:
            key = name.split("_", 1)[0]
        by_country.setdefault(key, []).append(f)

    rng = random.Random(42)
    selected: list[str] = []
    for country, files in sorted(by_country.items()):
        rng.shuffle(files)
        cap = len(files) if country == "China_Drone" else min(len(files), max_per_country)
        chosen = files[:cap]
        print(f"  RDD2022 {country:16s}: {len(chosen):4d} / {len(files):5d}")
        selected.extend(chosen)

    pairs: list[tuple[Path, list[str], str]] = []
    cls_counts: Counter = Counter()
    id_map = {0: 0, 1: 1, 2: 2, 3: 3}

    # Download concurrently for speed
    from concurrent.futures import ThreadPoolExecutor

    def _dl_one(img_rel: str):
        lbl_rel = img_rel.replace("data/images/", "data/labels/", 1).rsplit(".", 1)[0] + ".txt"
        img_local = Path(hf_hub_download(repo_id=repo_id, filename=img_rel, repo_type="dataset"))
        lbl_local = None
        if lbl_rel in lbl_set:
            lbl_local = Path(hf_hub_download(repo_id=repo_id, filename=lbl_rel, repo_type="dataset"))
        return img_local, lbl_local, Path(img_rel).name

    with ThreadPoolExecutor(max_workers=12) as pool:
        for img_local, lbl_local, orig_name in pool.map(_dl_one, selected):
            digest = md5_file(img_local)
            if digest in seen_hashes:
                continue
            seen_hashes.add(digest)
            lines = remap_label_file(lbl_local, id_map) if lbl_local else []
            for line in lines:
                cls_counts[int(line.split()[0])] += 1
            pairs.append((img_local, lines, f"rdd_{Path(orig_name).stem}_{digest[:6]}"))
    return pairs, cls_counts


def main() -> int:
    parser = argparse.ArgumentParser(description="Build unified 4-class PaveSight road-damage/pothole dataset.")
    parser.add_argument("--output", type=Path, default=Path("datasets/pavesight_unified"))
    parser.add_argument("--work-dir", type=Path, default=Path("datasets/_cache"))
    parser.add_argument("--max-rdd-per-country", type=int, default=1500)
    parser.add_argument("--max-negatives-ratio", type=float, default=0.10, help="Cap empty-label negative frames to reduce sky/mirror/swamp false positives.")
    parser.add_argument("--val-split", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    args.work_dir.mkdir(parents=True, exist_ok=True)
    seen_hashes: set[str] = set()
    all_pairs: list[tuple[Path, list[str], str]] = []
    total_counts: Counter = Counter()

    # 1. RDD2022 (ALL China_Drone aerial + balanced global countries)
    p, c = ingest_rdd2022_subset(args.work_dir, args.max_rdd_per_country, seen_hashes)
    all_pairs.extend(p)
    total_counts.update(c)

    # 2. Multi-Weather Pothole Detection (Apache-2.0)
    for repo_id, fn, tag in [
        ("sumadixSk/pothole-dataset", "MWPD.zip", "mwpd"),
        ("rupesh002/pothole-detection-dataset", "pothole_dataset.zip", "rupesh"),
        ("Hanno100/RoadDamageDetection-Egypt", "RDD.v8i.yolov8.zip", "egypt"),
    ]:
        try:
            p, c = ingest_zip_dataset(repo_id, fn, tag, args.work_dir, seen_hashes)
            all_pairs.extend(p)
            total_counts.update(c)
        except Exception as exc:
            print(f"[warn] skipped {repo_id}/{fn}: {exc}")

    # 3. Ryukijano/Pothole-detection-Yolov8 (compact pothole set)
    try:
        p, c = ingest_snapshot_dataset("Ryukijano/Pothole-detection-Yolov8", "ryukijano", args.work_dir, seen_hashes)
        all_pairs.extend(p)
        total_counts.update(c)
    except Exception as exc:
        print(f"[warn] skipped Ryukijano/Pothole-detection-Yolov8: {exc}")

    # Separate positives vs negatives and cap negatives cleanly
    positives = [item for item in all_pairs if item[1]]
    negatives = [item for item in all_pairs if not item[1]]
    rng.shuffle(negatives)
    max_neg = int(len(positives) * args.max_negatives_ratio)
    kept = positives + negatives[:max_neg]
    rng.shuffle(kept)

    n_val = max(1, int(len(kept) * args.val_split))
    val_items = kept[:n_val]
    train_items = kept[n_val:]

    out_root = args.output.resolve()
    if out_root.exists():
        shutil.rmtree(out_root)
    for split in ("train", "val"):
        (out_root / "images" / split).mkdir(parents=True, exist_ok=True)
        (out_root / "labels" / split).mkdir(parents=True, exist_ok=True)

    for split, items in (("train", train_items), ("val", val_items)):
        for img_path, lines, stem in items:
            ext = img_path.suffix.lower() or ".jpg"
            shutil.copy2(img_path, out_root / "images" / split / f"{stem}{ext}")
            (out_root / "labels" / split / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")

    data_yaml = {
        "path": str(out_root),
        "train": "images/train",
        "val": "images/val",
        "nc": 4,
        "names": CLASS_NAMES,
    }
    yaml_path = out_root / "data.yaml"
    yaml_path.write_text(yaml.safe_dump(data_yaml, sort_keys=False), encoding="utf-8")

    print("\n=== UNIFIED DATASET READY ===")
    print(f"Path      : {out_root}")
    print(f"Train/Val : {len(train_items)} / {len(val_items)} (positives={len(positives)}, negatives={min(len(negatives), max_neg)})")
    print(f"Boxes     : { {CLASS_NAMES[k]: v for k, v in sorted(total_counts.items())} }")
    print(f"YAML      : {yaml_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
