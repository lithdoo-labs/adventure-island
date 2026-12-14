"""Export just the two Helios placements and their shared visual template."""
import argparse
import hashlib
import io
import json
from pathlib import Path

import convert_cms as cms
from audit_helios import REPORT, WZ, audit, require
from canvas_scale import decode_scaled_canvas


def export(directory, dest):
    report = audit(directory)
    require(report == json.loads(REPORT.read_text(encoding="utf8")), "unreviewed Helios data")
    images = dest / "[resource]Map"
    records = dest / "[struct]map.Reactor"
    images.mkdir(parents=True, exist_ok=True)
    records.mkdir(parents=True, exist_ok=True)
    archive = cms.open_package(directory, "Reactor.wz")
    try:
        root = dict(archive.root.walk_images())["2208004.img"].parse()
        frames, states, references = [], [], {}

        def frame_at(path):
            node = root.get(path)
            require(node is not None, f"missing frame {path}")
            resolved, status = cms.resolve_uol(node)
            require(status == "ok" and isinstance(resolved, cms.WzCanvasProperty), f"{path}: {status}")
            if id(resolved) in references:
                return references[id(resolved)]
            image = decode_scaled_canvas(resolved, cms.decode_canvas, region=cms.REGION)
            data = io.BytesIO()
            image.save(data, format="PNG")
            key = f"reactor.2208004.{path.replace('/', '.')}"
            (images / f"{key}.png").write_bytes(data.getvalue())
            delay, z = resolved.get("delay"), resolved.get("z")
            index = len(frames)
            frames.append(dict(path=path, key=key, width=image.width, height=image.height,
                               origin=resolved.get("origin").value, z=z.value if z else None,
                               delay=delay.value if delay else None,
                               sha256=hashlib.sha256(data.getvalue()).hexdigest()))
            references[id(resolved)] = index
            return index

        for state in (0, 1):
            static = frame_at(f"{state}/0")
            sequence = [frame_at(f"{state}/hit/{i}") for i in range(5)]
            require(all(frames[i]["delay"] > 0 for i in sequence), "missing transition delay")
            states.append(dict(frame=static, transitions=[dict(to=1-state, frames=sequence)]))
        payload = dict(formatVersion=1, templateId="2208004", frames=frames, states=states,
                       placements=[dict(mapId=str(s["mapId"]), index=0, **s["reactor"])
                                   for s in report["stations"]])
        (records / "reactor.2208004.json").write_text(json.dumps(payload, indent=2) + "\n",
                                                       encoding="utf8", newline="\n")
        return payload
    finally:
        archive.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parser-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    cms.load_dependencies(args.parser_root)
    result = export(WZ, args.out)
    print(f"Reactor {result['templateId']}: {len(result['frames'])} frames")
