"""Optional training script for fine-tuning a YOLO detector on RDD2022 China Drone.

IMPORTANT:
- Only run this after downloading and verifying RDD2022 (CC BY-SA 4.0 license)
  and converting Pascal VOC XML annotations using convert_voc_to_yolo.py.
- Training on CPU is very slow; prefer a CUDA-capable GPU (for example, a local
  NVIDIA GPU or a cloud notebook) and copy the resulting best.pt into:
      backend/models/best.pt

Example usage:
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\train_rdd2022.py ^
        --data datasets\\rdd2022_china_drone_yolo\\data.yaml ^
        --base-model yolo11n.pt ^
        --epochs 50 ^
        --imgsz 640 ^
        --batch 16
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description="Fine-tune a YOLO model on RDD2022 road damage classes.")
    parser.add_argument("--data", type=Path, required=True, help="Path to generated data.yaml from convert_voc_to_yolo.py.")
    parser.add_argument("--base-model", type=str, default="yolo11n.pt", help="Base pretrained YOLO checkpoint to fine-tune from.")
    parser.add_argument("--epochs", type=int, default=50, help="Number of training epochs.")
    parser.add_argument("--imgsz", type=int, default=640, help="Square training image size.")
    parser.add_argument("--batch", type=int, default=8, help="Batch size (reduce if memory-limited).")
    parser.add_argument("--device", type=str, default="", help="Training device: '' auto, 'cpu', or '0' for GPU 0.")
    parser.add_argument("--project", type=Path, default=Path("runs/pavesight"), help="Ultralytics output project directory.")
    parser.add_argument("--name", type=str, default="rdd2022_china_drone", help="Training run name.")
    parser.add_argument(
        "--install-best-to",
        type=Path,
        default=None,
        help="Optional destination path (e.g. backend/models/best.pt) to copy best.pt after training finishes.",
    )
    args = parser.parse_args()

    if not args.data.exists():
        print(f"Dataset YAML not found: {args.data}", file=sys.stderr)
        print("Run backend/scripts/convert_voc_to_yolo.py first to prepare the dataset.", file=sys.stderr)
        return 1

    import torch
    from ultralytics import YOLO

    device = args.device or ("0" if torch.cuda.is_available() else "cpu")
    if device == "cpu":
        print(
            "[warn] CUDA GPU not detected. Training YOLO on CPU can take many hours depending on dataset size. "
            "Proceeding only because the script was explicitly invoked.",
            file=sys.stderr,
        )

    print(f"Starting training: model={args.base_model}, data={args.data}, epochs={args.epochs}, imgsz={args.imgsz}, device={device}")
    model = YOLO(args.base_model)
    results = model.train(
        data=str(args.data.resolve()),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=device,
        project=str(args.project.resolve()),
        name=args.name,
    )

    best_weights = Path(results.save_dir) / "weights" / "best.pt"
    if not best_weights.exists():
        print(f"[warn] Training finished, but expected weights file not found at {best_weights}", file=sys.stderr)
        return 2

    print(f"Training finished. Best weights saved to: {best_weights}")
    if args.install_best_to is not None:
        args.install_best_to.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(best_weights, args.install_best_to)
        print(f"Copied best weights to: {args.install_best_to}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
