"""Build the arms and three core stages from the pinned CMS079 Mob and Sound archives."""
import argparse
import json
from contextlib import ExitStack
from pathlib import Path

from extract_boss import clip
from extract_skills import PRODUCT, cms, digest, fixed_source, load, require

STUDY = PRODUCT / "research/bosses/zakum"


def checked_clip(source, reviewed, tid, action, dest, artwork):
    frames = clip(source.get(action), action, dest, tid)
    expected = reviewed[action]
    require(len(frames) == len(expected), tid)
    for i, frame in enumerate(frames):
        row = expected[str(i)]
        canvas = row["canvas"]
        identity = (frame["width"], frame["height"], frame["rgba"])
        require(identity == (canvas["w"], canvas["h"], canvas["rgba"]), frame["key"])
        for name in ("origin", "delay", "lt", "rb", "head", "a0", "a1"):
            require(json.loads(json.dumps(frame.get(name))) == row.get(name), frame["key"] + "/" + name)
        rects = list(row.get("rect", {}).values())
        require(json.loads(json.dumps(frame.get("rect", []))) == rects, frame["key"] + "/rect")
        # Preserve each logical frame even when it reuses an earlier image.
        frame["key"], frame["sha256"] = artwork.setdefault(identity, (frame["key"], frame["sha256"]))
    return frames


def extract(parser, out):
    cms.load_dependencies(parser)
    archives, templates = {}, []
    with ExitStack() as stack:
        images = fixed_source(stack, "Mob", archives)
        sounds = fixed_source(stack, "Sound", archives)["Mob.img"].parse()
        codec = cms.Codec(None, ["Sound"])
        pins = load(STUDY / "archives.json")
        require(all(pins[k] == v for k, v in archives.items()), "BB4.0 archive")
        audio_dir = out / "altar"
        audio_dir.mkdir(exist_ok=True)
        dest = out / "content/[FSDB]adventure/[resource]Mob"
        for number in [*range(8800003, 8800011), *range(8800000, 8800003)]:
            tid = str(number)
            source = images[tid + ".img"].parse()
            study = load(STUDY / (tid + ".json"))
            reviewed = study["mob"]
            require(source.get("info").get("noFlip").value == 1, tid)
            artwork, info, audio = {}, {}, {}
            actions = {name: checked_clip(source, reviewed, tid, name, dest, artwork)
                       for name in ("stand", "hit1", "die1")}
            for key in ("maxHP", "maxMP", "bodyAttack", "hpRecovery", "pushed"):
                info[key] = source.get("info").get(key).value
                require(info[key] == reviewed["info"][key], tid + "/" + key)
            revive = source.get("info").get("revive")
            successors = [c.value for c in revive.children()] if revive else []
            require(successors == list(reviewed["info"].get("revive", {}).values()), tid + "/revive")
            if successors:
                require(len(successors) == 1, tid + "/revive")
                info["revive"] = str(successors[0])
            folder = audio_dir / tid
            folder.mkdir(exist_ok=True)
            for name in ("Damage", "Die"):
                node, status = cms.resolve_uol(sounds.get(tid).get(name))
                require(status == "ok", tid + "/" + name)
                data = codec.sound_bytes(node)
                sha = digest(data)
                require(codec.sound_ext(data) == "mp3" and sha == study["sounds"][name]["sha256"], name)
                (folder / (name + ".mp3")).write_bytes(data)
                audio[name] = dict(sha256=sha)
            templates.append(dict(templateId=tid, actions=actions, info=info, attacks={}, audio=audio))
    return dict(archives=archives, templates=templates)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parser-root", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(extract(args.parser_root, args.out), separators=(",", ":")))
