"""Build only the nine reviewed stand clips from the pinned CMS079 Mob archive."""
import argparse
import json
from contextlib import ExitStack
from pathlib import Path

from extract_boss import clip
from extract_skills import PRODUCT, cms, fixed_source, load, require

STUDY = PRODUCT / "research/bosses/zakum"


def extract(parser, out):
    cms.load_dependencies(parser)
    archives, templates = {}, []
    with ExitStack() as stack:
        images = fixed_source(stack, "Mob", archives)
        require(archives["Mob.wz"] == load(STUDY / "archives.json")["Mob.wz"], "BB4.0 archive")
        dest = out / "content/[FSDB]adventure/[resource]Mob"
        for number in [*range(8800003, 8800011), 8800000]:
            tid = str(number)
            source = images[tid + ".img"].parse()
            reviewed = load(STUDY / (tid + ".json"))["mob"]
            require(source.get("info").get("noFlip").value == 1, tid)
            frames = clip(source.get("stand"), "stand", dest, tid)
            require(len(frames) == len(reviewed["stand"]) == 8, tid)
            artwork = {}
            for i, frame in enumerate(frames):
                row = reviewed["stand"][str(i)]
                canvas = row["canvas"]
                identity = (frame["width"], frame["height"], frame["rgba"])
                require(identity == (canvas["w"], canvas["h"], canvas["rgba"]), frame["key"])
                for name in ("origin", "delay"):
                    require(json.loads(json.dumps(frame[name])) == row[name], frame["key"])
                # Preserve the logical frame even when it reuses an earlier image.
                frame["key"], frame["sha256"] = artwork.setdefault(identity, (frame["key"], frame["sha256"]))
            templates.append(dict(templateId=tid, actions={"stand": frames}, info={}, attacks={}, audio={}))
    return dict(archives=archives, templates=templates)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parser-root", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(extract(args.parser_root, args.out), separators=(",", ":")))
