"""Audit existing BackFrames against Map.wz; optionally refresh scale and scaled PNGs."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

from canvas_scale import canvas_scale, decode_scaled_canvas
import convert_cms


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--map-wz", type=Path, required=True)
    parser.add_argument("--wzpy-root", type=Path, required=True)
    parser.add_argument("--fsdb-root", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    convert_cms.load_dependencies(args.wzpy_root)
    from PIL import Image
    wz = convert_cms.WzFile.open(str(args.map_wz), region="EMS")
    images = {p: img for p, img in wz.root.walk_images()}
    groups, pngs, counts, scaled = [], {}, Counter(), []
    for path in sorted((args.fsdb_root / "[group]map.BackFrame").glob("*.jsonl")):
        name = path.name.removeprefix("map.back.").removesuffix(".jsonl")
        root = images[f"Back/{name}.img"].parse()
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
        for row in rows:
            parts = [row["kind"], str(row["no"])]
            if row["kind"] == "ani":
                parts.append(str(row["frame"]))
            canvas = root
            for part in parts:
                canvas, status = convert_cms.resolve_uol(canvas.child(part))
                if canvas is None or status != "ok":
                    raise ValueError(f"unresolved canvas {name}/{'/'.join(parts)}")
            if (canvas.width, canvas.height) != (row["width"], row["height"]):
                raise ValueError(f"canvas size mismatch: {row['resource']}")
            scale = canvas_scale(canvas)
            row["canvasScale"] = scale
            counts[scale] += 1
            if scale:
                image = decode_scaled_canvas(canvas, convert_cms.decode_canvas)
                png = (args.fsdb_root / "[resource]Map" / (row["resource"] + ".png")).resolve()
                if not png.is_relative_to((args.fsdb_root / "[resource]Map").resolve()):
                    raise ValueError("resource escaped Map directory")
                with Image.open(png) as current:
                    matches = current.convert("RGBA").tobytes() == image.tobytes()
                if not matches:
                    pngs[png] = image
                scaled.append({"resource": row["resource"], "canvasScale": scale,
                               "width": canvas.width, "height": canvas.height,
                               "pngMatched": matches,
                               "rgbaSha256": hashlib.sha256(image.tobytes()).hexdigest()})
        groups.append((path, rows))
    # Resolve and validate every referenced canvas before changing any content.
    if args.write:
        for path, rows in groups:
            path.write_text("".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n"
                                    for row in rows), encoding="utf-8", newline="\n")
        for path, image in pngs.items():
            image.save(path)
    report = {"source": "CMS079 Map.wz", "write": args.write, "groups": len(groups),
              "frames": sum(counts.values()), "scaleCounts": dict(sorted(counts.items())),
              "scaledFrames": scaled, "pngReplacements": len(pngs)}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "scaledFrames"}))


if __name__ == "__main__":
    main()
