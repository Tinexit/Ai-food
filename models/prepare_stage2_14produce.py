"""
Prepare a leakage-safe 14-produce Stage 2 dataset.

The local checkout only contains apple/banana/orange crops, so this script is
written for the full dataset layout but refuses to invent data. Point it at one
or more roots that contain 14 produce types in fresh/rotten folders:

    datasets/fruits-and-vegetables-quality/
        Apple/fresh/*.jpg
        Apple/rotten/*.jpg
        ...
    datasets/food-freshness-dataset/
        fresh/banana/*.jpg
        rotten/banana/*.jpg

It also accepts flat folder names such as `fresh_apple`, `apple_fresh`,
`Fresh Apple`, `rotten-banana`, `spoiled_mango`, etc.

Output is a manifest CSV consumed by `train_stage2_14produce.py`. Splits are
grouped by source sequence and by exact duplicate content, so near-duplicate
frames from one fruit cannot land in both train and validation/test.

Usage:
    python models/prepare_stage2_14produce.py `
        --root datasets/fruits-and-vegetables-quality `
        --root datasets/food-freshness-dataset

    # Smoke-test the splitter on the data that actually exists here:
    python models/prepare_stage2_14produce.py `
        --root datasets/processed/classification_split `
        --output-dir datasets/processed/stage2_14produce_smoke
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import random
import re
import shutil
import sys
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = BASE_DIR / "datasets" / "processed" / "stage2_14produce"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

PRODUCE_ALIASES: dict[str, tuple[str, ...]] = {
    "apple": ("apple", "apples"),
    "banana": ("banana", "bananas"),
    "orange": ("orange", "oranges"),
    "tomato": ("tomato", "tomatoes"),
    "potato": ("potato", "potatoes"),
    "capsicum": ("capsicum", "bell pepper", "bellpepper", "shimla mirch"),
    "carrot": ("carrot", "carrots"),
    "cucumber": ("cucumber", "cucumbers"),
    "guava": ("guava", "guavas", "amrood"),
    "pomegranate": ("pomegranate", "pomegranates", "anar"),
    "jujube": ("jujube", "jujubes", "ber", "Indian plum"),
    "bitter_gourd": ("bitter gourd", "bittergourd", "karela"),
    "mango": ("mango", "mangoes", "mangos", "aam"),
    "strawberry": ("strawberry", "strawberries"),
}

QUALITY_ALIASES: dict[str, tuple[str, ...]] = {
    "fresh": ("fresh", "good", "healthy", "ripe"),
    "rotten": (
        "rotten",
        "spoiled",
        "spoilt",
        "stale",
        "moldy",
        "mouldy",
        "decayed",
        "bad",
        "overripe",
    ),
}


@dataclass
class Record:
    path: Path
    produce: str
    quality: str
    base_group: str
    group: str = ""


@dataclass
class UnionFind:
    parent: dict[str, str] = field(default_factory=dict)

    def find(self, value: str) -> str:
        self.parent.setdefault(value, value)
        root = value
        while self.parent[root] != root:
            root = self.parent[root]
        while self.parent[value] != value:
            self.parent[value], value = root, self.parent[value]
        return root

    def union(self, left: str, right: str) -> None:
        left_root, right_root = self.find(left), self.find(right)
        if left_root != right_root:
            self.parent[right_root] = left_root


def normalize_tokens(part: str) -> set[str]:
    cleaned = re.sub(r"[^a-z0-9]+", " ", part.lower()).strip()
    return {token for token in cleaned.split() if token}


def alias_tokens(alias: str) -> set[str]:
    return set(alias.lower().split())


def detect_produce(parts: Iterable[str]) -> str | None:
    tokens: set[str] = set()
    for part in parts:
        tokens |= normalize_tokens(part)
    matches = [
        produce
        for produce, aliases in PRODUCE_ALIASES.items()
        if any(alias_tokens(alias) <= tokens for alias in aliases)
    ]
    return matches[0] if len(matches) == 1 else None


def detect_quality(parts: Iterable[str]) -> str | None:
    tokens: set[str] = set()
    for part in parts:
        tokens |= normalize_tokens(part)
    found = {
        quality
        for quality, aliases in QUALITY_ALIASES.items()
        if tokens & {token for alias in aliases for token in alias_tokens(alias)}
    }
    return next(iter(found)) if len(found) == 1 else None


def stem_group(stem: str) -> str:
    """Collapse trailing sequence numbers so video frames stay together."""
    normalized = re.sub(r"[^a-z0-9]+", "_", stem.lower()).strip("_")
    base = re.sub(r"(?:_?\d+)+$", "", normalized)
    if (
        base
        and base not in {"image", "img", "photo", "pic", "frame", "sample", "untitled"}
        and not base.isdigit()
    ):
        return base
    return normalized or "single"


def sha256_file(path: Path, chunk_size: int = 1 << 20) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(chunk_size), b""):
            digest.update(chunk)
    return digest.hexdigest()


def scan_root(root: Path, skipped: list[dict[str, str]]) -> list[Record]:
    records: list[Record] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in IMAGE_EXTENSIONS:
            continue
        relative = path.relative_to(root)
        folder_parts = relative.parts[:-1]
        produce = detect_produce(folder_parts)
        quality = detect_quality(folder_parts)
        if produce is None or quality is None:
            skipped.append(
                {
                    "path": str(path),
                    "reason": "could not infer produce/quality from folder names",
                }
            )
            continue
        source_class = "/".join(folder_parts) or "."
        base_group = f"{source_class}/{stem_group(path.stem)}"
        records.append(
            Record(
                path=path.resolve(),
                produce=produce,
                quality=quality,
                base_group=base_group,
            )
        )
    return records


def assign_groups(records: list[Record]) -> tuple[int, int, int]:
    """Union exact duplicates, then give every record its canonical group."""
    union = UnionFind()
    seen: dict[tuple[str, str], str] = {}
    digest_owner: dict[str, str] = {}
    duplicate_files = 0
    conflicting_duplicates = 0
    for record in records:
        digest = sha256_file(record.path)
        class_key = f"{record.produce}/{record.quality}"
        key = (class_key, digest)
        if key in seen:
            duplicate_files += 1
            union.union(seen[key], record.base_group)
        else:
            owner = digest_owner.get(digest)
            if owner is not None and owner != class_key:
                # Same bytes under two labels: data error. Keep them separate.
                conflicting_duplicates += 1
            else:
                seen[key] = record.base_group
                digest_owner[digest] = class_key
        union.find(record.base_group)
    for record in records:
        record.group = union.find(record.base_group)
    return len({record.group for record in records}), duplicate_files, conflicting_duplicates


def split_class_groups(
    groups: list[str], seed: int, ratios: tuple[float, float, float]
) -> dict[str, str]:
    rng = random.Random(seed)
    shuffled = sorted(groups)
    rng.shuffle(shuffled)
    total = len(shuffled)
    if total == 1:
        return {shuffled[0]: "train"}
    if total == 2:
        return {shuffled[0]: "train", shuffled[1]: "val"}

    train_ratio, val_ratio, _test_ratio = ratios
    test_count = max(1, round(total * ratios[2]))
    val_count = max(1, round(total * val_ratio))
    train_count = max(1, total - val_count - test_count)
    # Rebalance if rounding overshoots.
    while train_count + val_count + test_count > total:
        if train_count > 1:
            train_count -= 1
        elif val_count > 1:
            val_count -= 1
        else:
            test_count -= 1
    assignment: dict[str, str] = {}
    for index, group in enumerate(shuffled):
        if index < train_count:
            assignment[group] = "train"
        elif index < train_count + val_count:
            assignment[group] = "val"
        else:
            assignment[group] = "test"
    return assignment


def materialize(
    rows: list[dict[str, object]], output_dir: Path
) -> None:
    for row in rows:
        source = Path(str(row["image_path"]))
        destination = output_dir / str(row["split"]) / str(row["class_name"]) / source.name
        destination.parent.mkdir(parents=True, exist_ok=True)
        if not destination.exists():
            shutil.copy2(source, destination)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build a grouped, leakage-safe 14-produce Stage 2 manifest."
    )
    parser.add_argument(
        "--root",
        action="append",
        default=None,
        help="Dataset root to scan. Repeat for multiple sources.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"Output directory (default: {DEFAULT_OUTPUT})",
    )
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--ratios",
        default="0.70,0.15,0.15",
        help="Train,val,test group ratios (default: 0.70,0.15,0.15)",
    )
    parser.add_argument(
        "--min-per-class",
        type=int,
        default=20,
        help="Drop produce/quality classes with fewer images than this (default: 20).",
    )
    parser.add_argument(
        "--materialize",
        action="store_true",
        help="Copy images into split/class folders as well as writing the manifest.",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Replace manifest/summary if the output directory already has them.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    roots = [Path(item) for item in (args.root or [])]
    if not roots:
        candidates = [
            BASE_DIR / "datasets" / "fruits-and-vegetables-quality",
            BASE_DIR / "datasets" / "food-freshness-dataset",
            BASE_DIR / "datasets" / "raw" / "fruits-and-vegetables-quality",
            BASE_DIR / "datasets" / "raw" / "food-freshness-dataset",
        ]
        roots = [candidate for candidate in candidates if candidate.exists()]
    roots = [root.resolve() for root in roots if root.exists()]
    if not roots:
        print(
            "No dataset roots found.\n"
            "Pass --root for each folder that contains the 14 produce classes.\n"
            "Expected layout: <root>/<produce>/<fresh|rotten>/*.jpg\n"
            "or <root>/<fresh|rotten>/<produce>/*.jpg.",
            file=sys.stderr,
        )
        return 2

    ratios_raw = [float(item) for item in args.ratios.split(",")]
    if len(ratios_raw) != 3 or abs(sum(ratios_raw) - 1.0) > 1e-6:
        print("--ratios must be three values that sum to 1.0", file=sys.stderr)
        return 2
    ratios = (ratios_raw[0], ratios_raw[1], ratios_raw[2])

    output_dir: Path = args.output_dir.resolve()
    manifest_path = output_dir / "manifest.csv"
    summary_path = output_dir / "summary.json"
    if (manifest_path.exists() or summary_path.exists()) and not args.overwrite:
        print(
            f"{output_dir} already contains a manifest. Pass --overwrite to replace it.",
            file=sys.stderr,
        )
        return 2

    started = time.time()
    skipped: list[dict[str, str]] = []
    records: list[Record] = []
    for root in roots:
        print(f"[+] Scanning {root}")
        records.extend(scan_root(root, skipped))

    if not records:
        print(
            "No labelled images found. Check that folder names contain a produce "
            "name (apple, banana, ...) and fresh/rotten.",
            file=sys.stderr,
        )
        return 2

    group_count, duplicate_files, conflicting_duplicates = assign_groups(records)
    class_records: dict[tuple[str, str], list[Record]] = defaultdict(list)
    for record in records:
        class_records[(record.produce, record.quality)].append(record)

    dropped: dict[str, int] = {}
    kept: list[Record] = []
    kept_classes: set[tuple[str, str]] = set()
    for (produce, quality), items in sorted(class_records.items()):
        if len(items) < args.min_per_class:
            dropped[f"{produce}/{quality}"] = len(items)
            continue
        kept_classes.add((produce, quality))
        kept.extend(items)

    if not kept:
        print(
            f"No class reached --min-per-class={args.min_per_class}. "
            "Lower the threshold or add data.",
            file=sys.stderr,
        )
        return 2

    assignment: dict[str, str] = {}
    for (produce, quality), items in sorted(class_records.items()):
        if (produce, quality) not in kept_classes:
            continue
        groups = sorted({item.group for item in items})
        assignment.update(split_class_groups(groups, args.seed, ratios))

    rows: list[dict[str, object]] = []
    for record in kept:
        split = assignment[record.group]
        rows.append(
            {
                "image_path": str(record.path),
                "split": split,
                "produce": record.produce,
                "quality": record.quality,
                "class_name": f"{record.produce}__{record.quality}",
                "group": record.group,
                "source": str(record.path.parent),
            }
        )

    leakage: dict[str, set[str]] = defaultdict(set)
    for row in rows:
        leakage[str(row["group"])].add(str(row["split"]))
    leaking_groups = {group: sorted(splits) for group, splits in leakage.items() if len(splits) > 1}
    if leaking_groups:
        print("[!] Leakage detected after split; refusing to write.", file=sys.stderr)
        for group, splits in list(leaking_groups.items())[:10]:
            print(f"    {group}: {splits}", file=sys.stderr)
        return 3

    output_dir.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "image_path",
        "split",
        "produce",
        "quality",
        "class_name",
        "group",
        "source",
    ]
    with manifest_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    if args.materialize:
        print("[+] Copying images into split folders ...")
        materialize(rows, output_dir)

    counts: dict[str, Counter[str]] = {"train": Counter(), "val": Counter(), "test": Counter()}
    for row in rows:
        counts[str(row["split"])][str(row["class_name"])] += 1

    summary = {
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "roots": [str(root) for root in roots],
        "output_dir": str(output_dir),
        "manifest": str(manifest_path),
        "seed": args.seed,
        "ratios": {"train": ratios[0], "val": ratios[1], "test": ratios[2]},
        "min_per_class": args.min_per_class,
        "images": len(rows),
        "groups": len({record.group for record in kept}),
        "groups_scanned": group_count,
        "duplicate_images_unioned": duplicate_files,
        "conflicting_duplicates_kept_separate": conflicting_duplicates,
        "skipped_unlabelled": len(skipped),
        "skipped_examples": skipped[:20],
        "dropped_small_classes": dropped,
        "per_class": {
            split: dict(sorted(counter.items())) for split, counter in counts.items()
        },
        "totals": {split: sum(counter.values()) for split, counter in counts.items()},
        "leakage_check": "passed",
        "produce_present": sorted({str(row["produce"]) for row in rows}),
        "quality_present": sorted({str(row["quality"]) for row in rows}),
        "notes": [
            "Splits are assigned per produce/quality class by source group, not per image.",
            "Exact duplicate files are unioned into one group before splitting.",
            "Original folder split names are ignored; this script creates its own grouped split.",
        ],
    }
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("[+] Wrote manifest:", manifest_path)
    print("[+] Wrote summary: ", summary_path)
    print(
        f"[+] {len(rows)} images, {summary['groups']} groups, "
        f"{len(summary['produce_present'])} produce types, "
        f"{len(dropped)} small classes dropped"
    )
    for split in ("train", "val", "test"):
        print(f"    {split:5s}: {summary['totals'][split]:5d} images")
    if len(summary["produce_present"]) < 14:
        print(
            "[!] Only " + ", ".join(summary["produce_present"]) + " present. "
            "This is not the full 14-produce dataset; train with the manifest "
            "you have and do not claim 14-class coverage.",
            file=sys.stderr,
        )
    print(f"[+] Finished in {time.time() - started:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
