"""Import the audited CMS079 M8.1 skill slice into Adventure FSDB.

The importer accepts only the fixed Skill.wz, Morph.wz, String.wz, and Effect.wz
inputs. It writes a new, empty staging root; callers validate and promote the
table directories separately. It never infers combat behavior from visuals.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections.abc import Iterable
from contextlib import ExitStack
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
SKILL_IDS = ("5121001", "5121003", "5121004", "5121005")
EXPECTED_SKILL_SHA256 = "c23c1409ec801c89b5bbc13308014c202efbfb3002efb4da7f33359f0430323f"
EXPECTED_MORPH_SHA256 = "e9461b90aae1a46e1f41b527a1232974408b8bbb802a5df36868df10f24efe90"
EXPECTED_STRING_SHA256 = "76aa28a540296c91633f097c9429caa2f16e0f7d0a8d9d0f449192ec51abc510"
EXPECTED_EFFECT_SHA256 = "46702f06c45a3198c36d810aabc4241ad267ee30346f541b76d802b64078ad82"

EXPECTED_EFFECT_SIZES = [(50, 56), (96, 98), (95, 94), (96, 85), (101, 84), (105, 85), (108, 89)]
EXPECTED_EFFECT_ORIGINS = {
    "Transform": [[30, 59], [50, 88], [51, 85], [57, 78], [62, 78], [64, 80], [63, 83]],
    "TransformOnLadder": [[23, 61], [43, 90], [44, 87], [50, 80], [55, 80], [57, 82], [56, 85]],
}

EXPECTED_ROOTS = {
    "5121001": {"icon", "iconMouseOver", "iconDisabled", "level", "effect", "hit", "tile", "action", "masterLevel"},
    "5121003": {"icon", "iconMouseOver", "iconDisabled", "level", "req", "invisible"},
    "5121004": {"icon", "iconMouseOver", "iconDisabled", "level", "effect", "hit", "mob", "action", "req", "invisible"},
}
EXPECTED_LEVEL_FIELDS = {
    "5121001": {"hs", "mpCon", "damage", "mobCount", "lt", "rb"},
    "5121003": {"hs", "morph", "mpCon", "time", "str", "pdd", "mdd", "speed", "jump", "cooltime"},
    "5121004": {"hs", "mpCon", "damage", "attackCount", "time", "lt", "rb", "mobCount"},
}
EXPECTED_LEVELS = {"5121001": 30, "5121003": 20, "5121004": 30}
EXPECTED_ACTIONS = {"5121001": ["dragonstrike"], "5121003": [], "5121004": ["demolition"]}
EXPECTED_REQUIREMENTS = {
    "5121001": [],
    "5121003": [{"skillId": "5111005", "level": 20}],
    "5121004": [{"skillId": "5121003", "level": 1}],
}
EXPECTED_PROPERTIES = {
    "5121001": {"masterLevel": 10},
    "5121003": {"invisible": 1},
    "5121004": {"invisible": 1},
}
EXPECTED_VISUAL_NODES = {
    "5121001": {"effect": 16, "hit/0": 13, "hit/1": 13, "hit/2": 13, "tile": 0,
                  "tile/0": 13, "tile/1": 13, "tile/2": 13, "tile/3": 13},
    "5121003": {},
    "5121004": {"effect": 1, "hit/0": 23, "mob": 3},
}
EXPECTED_VISUAL_PROPERTIES = {
    "5121001": {
        "effect": {"z": "-1"},
        "hit/0": {"hitAfter": 840, "pos": 1},
        "hit/1": {"hitAfter": 960, "pos": 1},
        "hit/2": {"hitAfter": 1080, "pos": 1},
        "tile": {"effectDistance": 200},
        "tile/0": {}, "tile/1": {}, "tile/2": {}, "tile/3": {},
    },
    "5121003": {},
    "5121004": {"effect": {}, "hit/0": {"pos": 1}, "mob": {"pos": 2, "repeat": 1}},
}
# CMS079 5121005 was independently audited before extending this fixed slice.
EXPECTED_ROOTS["5121005"] = {"icon", "iconMouseOver", "iconDisabled", "level", "effect", "hit", "mob", "action", "req", "invisible"}
EXPECTED_LEVEL_FIELDS["5121005"] = {"hs", "mpCon", "damage", "mobCount", "time", "lt", "rb"}
EXPECTED_LEVELS["5121005"] = 30
EXPECTED_ACTIONS["5121005"] = ["snatch"]
EXPECTED_REQUIREMENTS["5121005"] = [{"skillId": "5121003", "level": 1}]
EXPECTED_PROPERTIES["5121005"] = {"invisible": 1}
EXPECTED_VISUAL_NODES["5121005"] = {"effect": 10, "hit/0": 3, "mob": 3}
EXPECTED_VISUAL_PROPERTIES["5121005"] = {"effect": {}, "hit/0": {"pos": 4}, "mob": {"pos": 2, "repeat": 1}}

EXPECTED_MORPH_ACTIONS = {
    "walk": 6, "stand": 30, "alert": 6, "stabO1": 2, "stabO2": 2,
    "proneStab": 2, "prone": 6, "fly": 6, "jump": 5, "sit": 6,
    "ladder": 6, "rope": 6, "shockwave": 16, "demolition": 11,
    "snatch": 11, "alert2": 6, "alert3": 6, "alert4": 6, "timeleap": 6,
    "eburster": 2, "edrain": 6, "ladder2": 6, "rope2": 6,
    "somersault": 9, "doublefire": 3, "backspin": 5, "doubleupper": 8,
    "screw": 2, "dragonstrike": 12, "eorb": 7, "fist": 25,
    "recovery": 1, "straight": 2,
}
EXPECTED_MORPH_UOLS = {
    "stand/24": ("0", "stand/0"), "stand/25": ("1", "stand/1"),
    "stand/26": ("2", "stand/2"), "stand/27": ("3", "stand/3"),
    "stand/28": ("4", "stand/4"), "stand/29": ("5", "stand/5"),
    "stabO2/0": ("../stabO1/0", "stabO1/0"),
    "stabO2/1": ("../stabO1/1", "stabO1/1"),
    "prone/0": ("../proneStab/0", "proneStab/0"),
}

TABLES = {
    "[struct]skill.Skill": "CMS079 技能身份、文本、根属性、动作、前置技能、图标和视觉序列清单。",
    "[group]skill.Level": "按 WZ 顺序保存技能等级字段及 String.wz 等级文本；缺字段不补默认值。",
    "[group]skill.VisualNode": "技能视觉节点路径、是否直接含帧及节点标量；不赋予 effect/hit/tile/mob 运行时语义。",
    "[group]skill.VisualFrame": "技能视觉 Canvas 帧、原属性、尺寸、资源 key 和来源。",
    "[struct]skill.Morph": "CMS079 Morph 定义、info 原字段和动作目录。",
    "[group]skill.MorphFrame": "Morph 动作帧、原属性、显式 UOL、解析目标和资源 key。",
    "[resource]Skill": "CMS079 M8.1 技能与 Morph 解码 PNG；仅显式 UOL 共享资源。",
    "[group]effect.Frame": "CMS079 BasicEff 变身烟雾原始帧、origin、delay、尺寸、资源 key 和来源；不定义触发与跟随规则。",
    "[resource]Effect": "CMS079 Effect.wz 白名单序列的原尺寸 RGBA PNG；不裁透明边、不按像素去重。",
}

VEC2 = {"type": "array", "items": {"type": "integer"}, "minItems": 2, "maxItems": 2}
SOURCE = {"type": "string", "minLength": 1}
RESOURCE = {"type": "string", "pattern": r"^[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)+$"}
LOGICAL_PATH = {"type": "string", "pattern": r"^[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)*$"}


def strict_object(properties: dict, required: Iterable[str]) -> dict:
    return {"type": "object", "properties": properties, "required": list(required), "additionalProperties": False}


CANVAS_PROPERTIES = strict_object({"origin": VEC2, "delay": {"type": "integer", "minimum": 0}}, ("origin", "delay"))
MORPH_PROPERTIES = strict_object({"origin": VEC2, "delay": {"type": "integer", "minimum": 0},
                                  "head": VEC2, "lt": VEC2, "rb": VEC2}, ("origin", "delay"))
ICON = strict_object({"width": {"type": "integer", "minimum": 1}, "height": {"type": "integer", "minimum": 1},
                      "properties": strict_object({"origin": VEC2, "z": {"type": "integer"}}, ("origin", "z")),
                      "resource": RESOURCE, "source": SOURCE},
                     ("width", "height", "properties", "resource", "source"))

SCHEMAS = {
    "[group]effect.Frame": {"$schema": "https://json-schema.org/draft/2020-12/schema", **strict_object({
        "frame": {"type": "string", "pattern": r"^(0|[1-9][0-9]*)$"},
        "width": {"type": "integer", "minimum": 1}, "height": {"type": "integer", "minimum": 1},
        "properties": CANVAS_PROPERTIES, "resource": RESOURCE, "source": SOURCE,
    }, ("frame", "width", "height", "properties", "resource", "source"))},
    "[struct]skill.Skill": {"$schema": "https://json-schema.org/draft/2020-12/schema", **strict_object({
        "skillId": {"type": "string", "pattern": r"^[0-9]{7}$"}, "name": {"type": "string", "minLength": 1},
        "description": {"type": "string"},
        "sources": strict_object({"skill": SOURCE, "text": SOURCE}, ("skill", "text")),
        "properties": strict_object({"masterLevel": {"type": "integer"}, "invisible": {"type": "integer"}}, ()),
        "actions": {"type": "array", "items": {"type": "string", "minLength": 1}},
        "requirements": {"type": "array", "items": strict_object({
            "skillId": {"type": "string", "pattern": r"^[0-9]{7}$"},
            "level": {"type": "integer", "minimum": 1}}, ("skillId", "level"))},
        "icons": strict_object({"icon": ICON, "iconMouseOver": ICON, "iconDisabled": ICON},
                               ("icon", "iconMouseOver", "iconDisabled")),
        "visualNodes": {"type": "array", "items": LOGICAL_PATH},
    }, ("skillId", "name", "description", "sources", "properties", "actions", "requirements", "icons", "visualNodes"))},
    "[group]skill.Level": {"$schema": "https://json-schema.org/draft/2020-12/schema", **strict_object({
        "level": {"type": "integer", "minimum": 1},
        "properties": strict_object({
            name: ({"type": "string", "minLength": 1} if name == "hs" else VEC2 if name in {"lt", "rb"} else {"type": "integer"})
            for name in sorted(set().union(*EXPECTED_LEVEL_FIELDS.values()))}, ()),
        "text": {"type": "string"}, "source": SOURCE, "textSource": SOURCE,
    }, ("level", "properties", "text", "source", "textSource"))},
    "[group]skill.VisualNode": {"$schema": "https://json-schema.org/draft/2020-12/schema", **strict_object({
        "path": LOGICAL_PATH, "hasFrames": {"type": "boolean"},
        "properties": strict_object({"z": {"type": "string"}, "hitAfter": {"type": "integer"},
                                     "pos": {"type": "integer"}, "repeat": {"type": "integer"},
                                     "effectDistance": {"type": "integer"}}, ()),
        "source": SOURCE,
    }, ("path", "hasFrames", "properties", "source"))},
    "[group]skill.VisualFrame": {"$schema": "https://json-schema.org/draft/2020-12/schema", **strict_object({
        "path": LOGICAL_PATH, "frame": {"type": "string", "pattern": r"^(0|[1-9][0-9]*)$"},
        "width": {"type": "integer", "minimum": 1}, "height": {"type": "integer", "minimum": 1},
        "properties": CANVAS_PROPERTIES, "resource": RESOURCE, "source": SOURCE,
        "uol": SOURCE, "resolvedSource": SOURCE,
    }, ("path", "frame", "width", "height", "properties", "resource", "source"))},
    "[struct]skill.Morph": {"$schema": "https://json-schema.org/draft/2020-12/schema", **strict_object({
        "morphId": {"type": "string", "pattern": r"^[0-9]+$"}, "source": SOURCE,
        "info": strict_object({"morphEffect": {"type": "integer"}, "superman": {"type": "integer"}},
                              ("morphEffect", "superman")),
        "actions": {"type": "array", "items": {"type": "string", "minLength": 1}},
    }, ("morphId", "source", "info", "actions"))},
    "[group]skill.MorphFrame": {"$schema": "https://json-schema.org/draft/2020-12/schema", **strict_object({
        "action": {"type": "string", "minLength": 1}, "frame": {"type": "string", "pattern": r"^(0|[1-9][0-9]*)$"},
        "width": {"type": "integer", "minimum": 1}, "height": {"type": "integer", "minimum": 1},
        "properties": MORPH_PROPERTIES, "resource": RESOURCE, "source": SOURCE,
        "uol": SOURCE, "resolvedSource": SOURCE,
    }, ("action", "frame", "width", "height", "properties", "resource", "source"))},
}


def digest(path: Path) -> str:
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def write_rows(path: Path, rows: list[dict]) -> None:
    if not rows:
        raise ValueError(f"refusing to write an empty group: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows),
                    encoding="utf-8", newline="\n")


def content_digest(root: Path, tables: Iterable[str] = TABLES) -> str:
    result = hashlib.sha256()
    files = [path for table in tables for path in (root / table).rglob("*")
             if not (path.is_dir() and not path.is_symlink())]
    for path in sorted(files, key=lambda item: item.relative_to(root).as_posix().encode("utf-8")):
        if not path.is_file() or path.is_symlink():
            raise ValueError(f"invalid skill content file: {path}")
        result.update(path.relative_to(root).as_posix().encode("utf-8") + b"\0" + bytes.fromhex(digest(path)))
    return result.hexdigest()


def collect_transform_effects(root, publish_canvas) -> dict[str, list[dict]]:
    """Import only the audited BasicEff sequences, preserving the WZ frame order."""
    groups = {}
    for name, origins in EXPECTED_EFFECT_ORIGINS.items():
        node = root.child(name)
        if node is None:
            raise ValueError(f"missing Effect.wz/BasicEff.img/{name}")
        frames = list(node.children())
        if [frame.name for frame in frames] != [str(i) for i in range(len(origins))]:
            raise ValueError(f"unexpected Effect frame inventory: {name}")
        rows = []
        for index, frame in enumerate(frames):
            source = f"Effect.wz/BasicEff.img/{name}/{frame.name}"
            row = publish_canvas(frame, source, f"BasicEff/{name}/{frame.name}", resource_library="Effect")
            if "uol" in row or row["properties"] != {"origin": origins[index], "delay": 100}:
                raise ValueError(f"unexpected Effect properties or UOL: {source}")
            if (row["width"], row["height"]) != EXPECTED_EFFECT_SIZES[index]:
                raise ValueError(f"unexpected Effect dimensions: {source}")
            rows.append({"frame": frame.name, **row})
        groups[f"basic.{name}"] = rows
    return groups


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skill-wz", type=Path, required=True)
    parser.add_argument("--morph-wz", type=Path, required=True)
    parser.add_argument("--string-wz", type=Path, required=True)
    parser.add_argument("--effect-wz", type=Path, required=True)
    parser.add_argument("--wzpy-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="New, empty staging root")
    args = parser.parse_args()

    out = args.out.resolve()
    content_root = (REPO / "content").resolve()
    try:
        out.relative_to(content_root)
    except ValueError:
        pass
    else:
        raise ValueError("output must be a staging directory outside the tracked content tree")
    if out.exists() and (not out.is_dir() or any(out.iterdir())):
        raise ValueError(f"output must be an empty directory: {out}")
    for path, expected, label in ((args.skill_wz, EXPECTED_SKILL_SHA256, "Skill.wz"),
                                  (args.morph_wz, EXPECTED_MORPH_SHA256, "Morph.wz"),
                                  (args.string_wz, EXPECTED_STRING_SHA256, "String.wz"),
                                  (args.effect_wz, EXPECTED_EFFECT_SHA256, "Effect.wz")):
        if digest(path) != expected:
            raise ValueError(f"{label} differs from the audited CMS079 source")

    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzCanvasProperty, WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas

    def node_path(node) -> str:
        parts = []
        while node is not None:
            if node.name:
                parts.append(node.name)
            node = node.parent
        return "/".join(reversed(parts))

    def value(node):
        raw = node.value
        if isinstance(raw, (str, int, float, bool)) or raw is None:
            return raw
        if isinstance(raw, (tuple, list)):
            return list(raw)
        raise ValueError(f"unsupported WZ value {node_path(node)}: {type(raw).__name__}")

    def scalar_properties(node, excluded: set[str] | None = None) -> dict:
        result = {}
        for child in node.children():
            if excluded and child.name in excluded:
                continue
            if child.children():
                continue
            result[child.name] = value(child)
        return result

    def resolve_uol(node):
        chain = []
        seen = set()
        current = node
        while isinstance(current, WzUolProperty):
            if id(current) in seen or current.parent is None:
                raise ValueError(f"cyclic or detached UOL: {node_path(current)}")
            seen.add(id(current))
            chain.append(str(current.value))
            current = current.parent.get(str(current.value))
            if current is None:
                raise ValueError(f"unresolved UOL: {node_path(node)}")
        return current, chain

    resources: dict[tuple[str, str], tuple[int, int, str]] = {}

    def publish_canvas(source_node, source: str, resource: str, resolved_resource: str | None = None,
                       *, resource_library: str = "Skill") -> dict:
        if resource_library not in {"Skill", "Effect"}:
            raise ValueError(f"unsupported resource library: {resource_library}")
        canvas, chain = resolve_uol(source_node)
        if not isinstance(canvas, WzCanvasProperty) or canvas.width < 1 or canvas.height < 1 or not canvas.has_pixels():
            raise ValueError(f"invalid Canvas: {source}")
        properties = scalar_properties(canvas)
        image = decode_canvas(canvas, region="EMS").convert("RGBA")
        try:
            if image.size != (canvas.width, canvas.height):
                raise ValueError(f"decoded dimensions differ: {source}")
            pixel_hash = hashlib.sha256(image.tobytes()).hexdigest()
            key = resolved_resource or resource
            resource_identity = (resource_library, key)
            current = resources.get(resource_identity)
            identity = (canvas.width, canvas.height, pixel_hash)
            if current is None:
                target = out / f"[resource]{resource_library}" / f"{key}.png"
                target.parent.mkdir(parents=True, exist_ok=True)
                image.save(target, format="PNG", compress_level=1)
                resources[resource_identity] = identity
            elif current != identity:
                raise ValueError(f"resource identity collision: {resource_library}/{key}")
        finally:
            image.close()
        row = {"width": canvas.width, "height": canvas.height, "properties": properties,
               "resource": resolved_resource or resource, "source": source}
        if chain:
            if len(chain) != 1:
                raise ValueError(f"unexpected multi-hop UOL in fixed slice: {source}")
            row["uol"] = chain[0]
            row["resolvedSource"] = source.split("/", 1)[0] + "/" + node_path(canvas)
        return row

    with ExitStack() as stack:
        def open_wz(path):
            wz = WzFile.open(str(path), region="EMS")
            stack.callback(wz.close)
            return wz

        skill_wz = open_wz(args.skill_wz)
        morph_wz = open_wz(args.morph_wz)
        string_wz = open_wz(args.string_wz)
        effect_wz = open_wz(args.effect_wz)
        if {skill_wz.version, morph_wz.version, string_wz.version, effect_wz.version} != {79}:
            raise ValueError("expected EMS WZ version 79")
        skill_images = [(path, image) for path, image in skill_wz.root.walk_images() if path == "512.img"]
        text_images = [(path, image) for path, image in string_wz.root.walk_images() if path == "Skill.img"]
        if len(skill_images) != 1 or len(text_images) != 1:
            raise ValueError("expected exactly one Skill.wz/512.img and String.wz/Skill.img")
        skill_group = skill_images[0][1].parse().child("skill")
        texts = text_images[0][1].parse()
        if skill_group is None:
            raise ValueError("Skill.wz/512.img has no skill directory")

        skill_records = {}
        level_groups = {}
        visual_node_groups = {}
        visual_groups = {}
        morph_ids = set()
        string_count = 0

        for skill_id in SKILL_IDS:
            source_root = skill_group.child(skill_id)
            text_root = texts.child(skill_id)
            if source_root is None or text_root is None:
                raise ValueError(f"missing skill source {skill_id}")
            if {child.name for child in source_root.children()} != EXPECTED_ROOTS[skill_id]:
                raise ValueError(f"unexpected root branches for {skill_id}")
            name_node, desc_node = text_root.child("name"), text_root.child("desc")
            if name_node is None or desc_node is None:
                raise ValueError(f"missing name/description for {skill_id}")
            name, description = value(name_node), value(desc_node)
            if not isinstance(name, str) or not isinstance(description, str) or not name or "\ufffd" in name + description:
                raise ValueError(f"invalid decoded text for {skill_id}")
            string_count += 2

            levels_node = source_root.child("level")
            levels = []
            if levels_node is None:
                raise ValueError(f"missing levels for {skill_id}")
            level_nodes = list(levels_node.children())
            if [node.name for node in level_nodes] != [str(i) for i in range(1, EXPECTED_LEVELS[skill_id] + 1)]:
                raise ValueError(f"non-contiguous levels for {skill_id}")
            for level_node in level_nodes:
                properties = scalar_properties(level_node)
                if set(properties) != EXPECTED_LEVEL_FIELDS[skill_id]:
                    raise ValueError(f"unexpected level fields for {skill_id}/{level_node.name}")
                hs = properties["hs"]
                text_node = text_root.child(hs) if isinstance(hs, str) else None
                text = None if text_node is None else value(text_node)
                if not isinstance(text, str) or "\ufffd" in text:
                    raise ValueError(f"missing level text for {skill_id}/{level_node.name}")
                levels.append({"level": int(level_node.name), "properties": properties, "text": text,
                               "source": f"Skill.wz/512.img/skill/{skill_id}/level/{level_node.name}",
                               "textSource": f"String.wz/Skill.img/{skill_id}/{hs}"})
                string_count += 1
                if skill_id == "5121003":
                    morph_ids.add(str(properties["morph"]))

            action_node = source_root.child("action")
            actions = [] if action_node is None else [value(node) for node in action_node.children()]
            if actions != EXPECTED_ACTIONS[skill_id]:
                raise ValueError(f"unexpected actions for {skill_id}: {actions}")
            req_node = source_root.child("req")
            requirements = [] if req_node is None else [
                {"skillId": node.name, "level": value(node)} for node in req_node.children()
            ]
            if requirements != EXPECTED_REQUIREMENTS[skill_id]:
                raise ValueError(f"unexpected requirements for {skill_id}: {requirements}")
            properties = {name: value(source_root.child(name)) for name in EXPECTED_PROPERTIES[skill_id]}
            if properties != EXPECTED_PROPERTIES[skill_id]:
                raise ValueError(f"unexpected root properties for {skill_id}")

            icons = {}
            for icon_name in ("icon", "iconMouseOver", "iconDisabled"):
                icon = source_root.child(icon_name)
                row = publish_canvas(icon, f"Skill.wz/512.img/skill/{skill_id}/{icon_name}",
                                     f"skill/{skill_id}/{icon_name}")
                if set(row["properties"]) != {"origin", "z"}:
                    raise ValueError(f"unexpected icon properties for {skill_id}/{icon_name}")
                icons[icon_name] = row

            visual_nodes = []
            frames = []

            def collect_visual_nodes(node, relative: str) -> None:
                children = list(node.children())
                canvas_frames = []
                nested = []
                scalars = []
                for child in children:
                    resolved, _ = resolve_uol(child)
                    if child.name.isdigit() and isinstance(resolved, WzCanvasProperty):
                        canvas_frames.append(child)
                    elif child.children():
                        nested.append(child)
                    else:
                        scalars.append(child)
                if canvas_frames:
                    if nested or [frame.name for frame in canvas_frames] != [str(i) for i in range(len(canvas_frames))]:
                        raise ValueError(f"invalid visual sequence {skill_id}/{relative}")
                    sequence_properties = {item.name: value(item) for item in scalars}
                    visual_nodes.append({"path": relative, "hasFrames": True, "properties": sequence_properties,
                                         "source": f"Skill.wz/512.img/skill/{skill_id}/{relative}"})
                    for frame in canvas_frames:
                        source = f"Skill.wz/512.img/skill/{skill_id}/{relative}/{frame.name}"
                        row = publish_canvas(frame, source, f"skill/{skill_id}/{relative}/{frame.name}")
                        if "uol" in row or set(row["properties"]) != {"origin", "delay"}:
                            raise ValueError(f"unexpected skill visual properties: {source}")
                        frames.append({"path": relative, "frame": frame.name, **row})
                    return
                if scalars:
                    visual_nodes.append({"path": relative, "hasFrames": False,
                                         "properties": {item.name: value(item) for item in scalars},
                                         "source": f"Skill.wz/512.img/skill/{skill_id}/{relative}"})
                for child in nested:
                    collect_visual_nodes(child, f"{relative}/{child.name}")

            for branch in ("effect", "hit", "tile", "mob"):
                node = source_root.child(branch)
                if node is not None:
                    collect_visual_nodes(node, branch)
            actual_nodes = {row["path"]: sum(frame["path"] == row["path"] for frame in frames) for row in visual_nodes}
            if actual_nodes != EXPECTED_VISUAL_NODES[skill_id]:
                raise ValueError(f"unexpected visual nodes for {skill_id}: {actual_nodes}")
            actual_properties = {row["path"]: row["properties"] for row in visual_nodes}
            if actual_properties != EXPECTED_VISUAL_PROPERTIES[skill_id]:
                raise ValueError(f"unexpected visual node properties for {skill_id}: {actual_properties}")

            skill_records[skill_id] = {
                "skillId": skill_id, "name": name, "description": description,
                "sources": {"skill": f"Skill.wz/512.img/skill/{skill_id}",
                            "text": f"String.wz/Skill.img/{skill_id}"},
                "properties": properties, "actions": actions, "requirements": requirements,
                "icons": icons, "visualNodes": [row["path"] for row in visual_nodes],
            }
            level_groups[skill_id] = levels
            visual_node_groups[skill_id] = visual_nodes
            visual_groups[skill_id] = frames

        if morph_ids != {"1001"}:
            raise ValueError(f"unexpected Super Transformation Morph ids: {sorted(morph_ids)}")
        morph_id = "1001"
        morph_images = [(path, image) for path, image in morph_wz.root.walk_images() if path == f"{morph_id}.img"]
        if len(morph_images) != 1:
            raise ValueError("expected exactly one Morph.wz/1001.img")
        morph_root = morph_images[0][1].parse()
        info_node = morph_root.child("info")
        if info_node is None or scalar_properties(info_node) != {"morphEffect": 0, "superman": 1}:
            raise ValueError("unexpected Morph.wz/1001.img/info")
        action_nodes = [node for node in morph_root.children() if node.name != "info"]
        if {node.name: len(node.children()) for node in action_nodes} != EXPECTED_MORPH_ACTIONS:
            raise ValueError("unexpected Morph 1001 action inventory")
        morph_frames = []
        found_uols = {}
        missing_bounds = []
        for action in action_nodes:
            frames = list(action.children())
            if [frame.name for frame in frames] != [str(i) for i in range(EXPECTED_MORPH_ACTIONS[action.name])]:
                raise ValueError(f"invalid Morph frame order: {action.name}")
            for frame in frames:
                relative = f"{action.name}/{frame.name}"
                resolved, chain = resolve_uol(frame)
                resolved_relative = "/".join(node_path(resolved).split("/", 1)[1:])
                resource = f"morph/{morph_id}/{resolved_relative}"
                row = publish_canvas(frame, f"Morph.wz/{morph_id}.img/{relative}",
                                     f"morph/{morph_id}/{relative}", resource)
                if set(row["properties"]) - {"origin", "delay", "head", "lt", "rb"}:
                    raise ValueError(f"unexpected Morph properties: {relative}")
                if not {"origin", "delay"}.issubset(row["properties"]):
                    raise ValueError(f"missing Morph origin/delay: {relative}")
                bounds = {name for name in ("head", "lt", "rb") if name in row["properties"]}
                if bounds not in (set(), {"head", "lt", "rb"}):
                    raise ValueError(f"partial Morph bounds: {relative}")
                if not bounds:
                    missing_bounds.append(relative)
                if chain:
                    found_uols[relative] = (row["uol"], resolved_relative)
                morph_frames.append({"action": action.name, "frame": frame.name, **row})
        if found_uols != EXPECTED_MORPH_UOLS:
            raise ValueError(f"unexpected Morph UOL inventory: {found_uols}")
        if missing_bounds != ["demolition/1", "demolition/2", "demolition/3"]:
            raise ValueError(f"unexpected Morph missing bounds: {missing_bounds}")
        morph_record = {"morphId": morph_id, "source": f"Morph.wz/{morph_id}.img",
                        "info": scalar_properties(info_node), "actions": [node.name for node in action_nodes]}

        effect_images = [image for path, image in effect_wz.root.walk_images() if path == "BasicEff.img"]
        if len(effect_images) != 1:
            raise ValueError("expected exactly one Effect.wz/BasicEff.img")
        effect_groups = collect_transform_effects(effect_images[0].parse(), publish_canvas)

        for skill_id in SKILL_IDS:
            write_json(out / "[struct]skill.Skill" / f"skill.{skill_id}.json", skill_records[skill_id])
            write_rows(out / "[group]skill.Level" / f"skill.{skill_id}.jsonl", level_groups[skill_id])
            if visual_node_groups[skill_id]:
                write_rows(out / "[group]skill.VisualNode" / f"skill.{skill_id}.jsonl", visual_node_groups[skill_id])
                write_rows(out / "[group]skill.VisualFrame" / f"skill.{skill_id}.jsonl", visual_groups[skill_id])
        write_json(out / "[struct]skill.Morph" / f"morph.{morph_id}.json", morph_record)
        write_rows(out / "[group]skill.MorphFrame" / f"morph.{morph_id}.jsonl", morph_frames)
        for key, rows in effect_groups.items():
            write_rows(out / "[group]effect.Frame" / f"{key}.jsonl", rows)
        for table, description in TABLES.items():
            folder = out / table
            folder.mkdir(parents=True, exist_ok=True)
            (folder / ".desc.meta").write_text(description + "\n", encoding="utf-8", newline="\n")
            if table in SCHEMAS:
                write_json(folder / ".info.meta", SCHEMAS[table])

        counts = {
            "skills": len(skill_records), "levels": sum(map(len, level_groups.values())), "strings": string_count,
            "skillCanvases": sum(len(record["icons"]) for record in skill_records.values()) + sum(map(len, visual_groups.values())),
            "visualNodes": sum(map(len, visual_node_groups.values())), "visualFrames": sum(map(len, visual_groups.values())),
            "morphs": 1, "morphActions": len(action_nodes), "morphFrames": len(morph_frames),
            "uolFrames": len(found_uols), "missingMorphBounds": len(missing_bounds), "resources": len(resources),
            "skillResources": sum(library == "Skill" for library, key in resources),
            "effectResources": sum(library == "Effect" for library, key in resources),
            "effectSequences": len(effect_groups), "effectFrames": sum(map(len, effect_groups.values())),
        }
        expected_counts = {"skills": 4, "levels": 110, "strings": 118, "skillCanvases": 162,
                           "visualNodes": 15, "visualFrames": 150, "morphs": 1, "morphActions": 33,
                           "morphFrames": 239, "uolFrames": 9, "missingMorphBounds": 3, "resources": 406,
                           "skillResources": 392, "effectResources": 14, "effectSequences": 2, "effectFrames": 14}
        if counts != expected_counts:
            raise ValueError(f"fixed source closure count mismatch: {counts}")
        manifest = {
            "source": "CMS079/Skill.wz + Morph.wz + String.wz/Skill.img + Effect.wz/BasicEff.img",
            "importer": "scripts/wz_fsdb/import_skill_content.py@3",
            "skillSha256": EXPECTED_SKILL_SHA256, "morphSha256": EXPECTED_MORPH_SHA256,
            "stringSha256": EXPECTED_STRING_SHA256, "effectSha256": EXPECTED_EFFECT_SHA256, **counts,
            "skillContentSha256": content_digest(out, [table for table in TABLES
                                                       if table not in {"[group]effect.Frame", "[resource]Effect"}]),
            "contentSha256": content_digest(out),
        }
        write_json(out / "skill-import-manifest.json", manifest)
        print(json.dumps(manifest, ensure_ascii=False))


if __name__ == "__main__":
    main()
