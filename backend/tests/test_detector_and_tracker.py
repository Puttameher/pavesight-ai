"""Tests for class validation, tracker preset resolution, and VOC->YOLO conversion."""

from __future__ import annotations

import importlib.util
from functools import partial
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.config import is_road_damage_class_set
from app.services.detector import _box_iou, _merge_primary_priority, _merge_with_nms
from app.services.tracker import reset_ultralytics_tracker_state, resolve_tracker_config


def test_rejects_generic_coco_classes() -> None:
    coco_subset = {0: "person", 1: "bicycle", 2: "car", 3: "motorcycle", 5: "bus"}
    compatible, matched = is_road_damage_class_set(coco_subset)
    assert compatible is False
    assert matched == []


def test_accepts_rdd2022_road_damage_classes() -> None:
    rdd_classes = {0: "D00", 1: "D10", 2: "D20", 3: "D40"}
    compatible, matched = is_road_damage_class_set(rdd_classes)
    assert compatible is True
    assert set(matched) == {"D00", "D10", "D20", "D40"}


def test_tracker_resolution() -> None:
    assert resolve_tracker_config("botsort.yaml") == "botsort.yaml"
    assert resolve_tracker_config("bytetrack.yaml") == "bytetrack.yaml"
    drone_cfg = resolve_tracker_config("botsort_drone.yaml")
    assert drone_cfg.endswith("botsort_drone.yaml")
    assert Path(drone_cfg).exists()

    with pytest.raises(ValueError):
        resolve_tracker_config("nonexistent_tracker.yaml")


def test_reset_tracker_state_clears_partial_callbacks() -> None:
    reset_called = False

    class _FakeTracker:
        def reset(self) -> None:
            nonlocal reset_called
            reset_called = True

    def _track_cb(predictor: object, persist: bool = False) -> None:
        return None

    _track_cb.__module__ = "ultralytics.trackers.track"
    wrapped_cb = partial(_track_cb, persist=True)

    predictor = SimpleNamespace(
        trackers=[_FakeTracker()],
        vid_path=["old.mp4"],
        _hook=None,
        callbacks={
            "on_predict_start": [wrapped_cb],
            "on_predict_batch_start": [wrapped_cb],
            "on_predict_postprocess_end": [wrapped_cb],
        },
    )
    model = SimpleNamespace(
        predictor=predictor,
        callbacks={
            "on_predict_start": [wrapped_cb],
            "on_predict_batch_start": [wrapped_cb],
            "on_predict_postprocess_end": [wrapped_cb],
        },
    )

    cleared = reset_ultralytics_tracker_state(model)
    assert cleared == 1
    assert reset_called is True
    assert predictor.trackers == []
    assert predictor.vid_path == [None]
    assert predictor.callbacks["on_predict_start"] == []
    assert model.callbacks["on_predict_postprocess_end"] == []


def test_dual_model_nms_deduplicates_overlapping_potholes() -> None:
    assert _box_iou([0.0, 0.0, 10.0, 10.0], [0.0, 0.0, 10.0, 10.0]) == pytest.approx(1.0)
    assert _box_iou([0.0, 0.0, 10.0, 10.0], [20.0, 20.0, 30.0, 30.0]) == 0.0

    merged = _merge_with_nms(
        [
            ([10.0, 10.0, 50.0, 50.0], 0.42, 3, "D40"),
            ([12.0, 11.0, 51.0, 51.0], 0.65, 3, "D40"),  # overlap -> higher conf wins
            ([12.0, 11.0, 51.0, 51.0], 0.55, 0, "D00"),  # different class -> kept
            ([200.0, 200.0, 260.0, 260.0], 0.50, 3, "D40"),  # non-overlapping -> kept
        ],
        iou_threshold=0.45,
    )
    assert len(merged) == 3
    assert [round(m[1], 2) for m in merged] == [0.65, 0.55, 0.50]

    # Primary model box must win over overlapping higher-confidence secondary box.
    prioritized = _merge_primary_priority(
        primary=[([10.0, 10.0, 50.0, 50.0], 0.30, 3, "D40")],
        secondary=[
            ([12.0, 12.0, 52.0, 52.0], 0.88, 3, "D40"),  # overlaps primary -> dropped
            ([220.0, 220.0, 260.0, 260.0], 0.55, 3, "D40"),  # disjoint -> kept
        ],
        primary_iou=0.45,
        cross_iou=0.30,
    )
    assert len(prioritized) == 2
    assert [round(m[1], 2) for m in prioritized] == [0.30, 0.55]


def test_voc_to_yolo_conversion(tmp_path: Path) -> None:
    script_path = Path(__file__).resolve().parent.parent / "scripts" / "convert_voc_to_yolo.py"
    spec = importlib.util.spec_from_file_location("convert_voc_to_yolo", script_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    src = tmp_path / "source"
    (src / "images").mkdir(parents=True)
    (src / "annotations" / "xmls").mkdir(parents=True)
    (src / "images" / "frame_001.jpg").write_bytes(b"\xff\xd8\xff\xe0dummy")

    xml_text = """<annotation>
      <size><width>100</width><height>200</height><depth>3</depth></size>
      <object>
        <name>D40</name>
        <bndbox><xmin>10</xmin><ymin>20</ymin><xmax>50</xmax><ymax>100</ymax></bndbox>
      </object>
      <object>
        <name>person</name>
        <bndbox><xmin>0</xmin><ymin>0</ymin><xmax>20</xmax><ymax>20</ymax></bndbox>
      </object>
    </annotation>"""
    (src / "annotations" / "xmls" / "frame_001.xml").write_text(xml_text, encoding="utf-8")

    out = tmp_path / "out"
    summary = mod.convert_dataset(
        source_dir=src,
        output_dir=out,
        val_ratio=0.2,
        seed=42,
        include_empty=False,
        copy_mode="copy",
    )
    assert summary["converted_images"] == 1
    assert summary["class_instances"] == {"D40": 1}
    assert summary["skipped_classes"] == {"person": 1}
    assert (out / "data.yaml").exists()

    label_files = list((out / "labels").rglob("frame_001.txt"))
    assert len(label_files) == 1
    # class 3 (D40), xc=30/100=0.3, yc=60/200=0.3, w=40/100=0.4, h=80/200=0.4
    assert label_files[0].read_text(encoding="utf-8").strip() == "3 0.300000 0.300000 0.400000 0.400000"
