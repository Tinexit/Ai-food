"""Create a dynamic-INT8 copy of the Stage 2 ONNX model.

Dynamic quantization turns FP32 MatMul/Conv weights into INT8. On CPU it often
gives 1.5-2.5x lower latency for EfficientNet-class models, at a small accuracy
cost that must be measured, never assumed.

Run:

    backend\\.venv\\Scripts\\python.exe models\\quantize_stage2.py
    backend\\.venv\\Scripts\\python.exe models\\calibrate_binary_onnx.py ^
        --model models\\weights\\stage2_freshness_int8.onnx ^
        --data datasets\\processed\\stage2_crops\\val

Keep the FP32 artifact if the measured accuracy drop is not acceptable.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from onnxruntime.quantization import QuantType, quantize_dynamic

BASE = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = BASE / "models" / "weights" / "stage2_freshness.onnx"
DEFAULT_OUTPUT = BASE / "models" / "weights" / "stage2_freshness_int8.onnx"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--per-channel",
        action="store_true",
        help="Usually more accurate, but slower to prepare and not always faster at runtime.",
    )
    args = parser.parse_args()

    if not args.input.exists():
        raise SystemExit(f"Input model not found: {args.input}")

    quantize_dynamic(
        model_input=str(args.input),
        model_output=str(args.output),
        weight_type=QuantType.QInt8,
        per_channel=args.per_channel,
        reduce_range=False,
    )
    before = args.input.stat().st_size / (1024 * 1024)
    after = args.output.stat().st_size / (1024 * 1024)
    print(f"Wrote {args.output}")
    print(f"Size: {before:.1f} MB -> {after:.1f} MB ({after / before:.1%})")
    print("Now evaluate accuracy before enabling it in the backend.")


if __name__ == "__main__":
    main()
