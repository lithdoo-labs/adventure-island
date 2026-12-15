"""Recalculate BB4.0 tables from decoded metadata, without opening WZ files."""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MIB = 2 ** 20


def load(name):
    return json.loads((ROOT / f"{name}.json").read_text(encoding="utf8"))


def frames(d):
    return [v for k, v in d.items() if k.isdecimal()]


def images(d):
    if isinstance(d, dict):
        if "canvas" in d:
            yield d["canvas"]
        for v in d.values():
            yield from images(v)


def metrics(items):
    items = list(items)
    unique = {(p["w"], p["h"], p["rgba"]): p for p in items}.values()

    def mib(rows, size):
        return f"{sum(map(size, rows)) / MIB:.2f}"

    def decoded(p):
        return p["w"] * p["h"] * 4

    def png(p):
        return p["png"]

    return [len(items), len(unique), mib(items, decoded), mib(unique, decoded), mib(items, png), mib(unique, png)]


def duration(track):
    rows = frames(track)
    missing = sum("delay" not in t for t in rows)
    return str(sum(t.get("delay", 0) for t in rows)) + (f" + ?×{missing}" if missing else "")


def box(d):
    if "lt" not in d:
        return f'{d["sp"]} r={d["r"]}' if "sp" in d else "—"
    return f'{d["lt"]} → {d["rb"]}'


def table(title, headers, rows):
    out.extend(["", "## " + title, "", "| " + " | ".join(headers) + " |", "|" + "---|" * len(headers)])
    for row in rows:
        assert len(row) == len(headers)
        out.append("| " + " | ".join(map(str, row)) + " |")


mobs = {str(i): load(i) for i in range(8800000, 8800011)}
skills = load("skills")
out = ["# BB4.0 · CMS079 扎昆数据表", "",
       "由 [tables.py](tables.py) 读取 11 份模板、[技能及召唤物](skills.json) 生成。回到[研究结论](BB4.0-RESEARCH.md)。",
       "", "时间列以 ms 为单位。?×n 代表 n 帧未编码 delay，前面的已知合计不能当成完整时长。— 表示无此项。技能表保留 WZ 原单位。"]
stats, geo, actions, attacks, casts, assets, sounds = [], [], [], [], [], [], []
groups = {name: [] for name in ["基础动作", "本体一和八臂基础动作", "出场", "身体动作全集", "攻击附属轨道", "MobSkill 全部引用", "召唤物及分裂体", "主战完整", "全部战斗"]}
for key, record in mobs.items():
    source = record["mob"]
    info = source["info"]
    stats.append([f'[{key}]({key}.json)', record["name"], *[info.get(k, "—") for k in
                  ("maxHP", "maxMP", "hpRecovery", "mpRecovery", "PADamage", "MADamage", "PDDamage", "MDDamage", "acc", "eva", "exp", "elemAttr")]])
    stand = source["stand"]["0"]
    geo.append([key, stand["origin"], box(stand), " / ".join(map(box, frames(stand.get("rect", {})))) or "—", stand["head"]])
    bank = record["sounds"]
    sounds.append([key, ", ".join(bank), sum("uol" in p for p in bank.values()), sum(p["bytes"] for p in bank.values())])
    body = []
    for name, track in source.items():
        if name == "info":
            continue
        rows = frames(track)
        assert all("canvas" in f for f in rows)
        imgs = [r["canvas"] for r in rows]
        body.extend(imgs)
        if name in ("stand", "hit1", "die1"):
            groups["基础动作"].extend(imgs)
            if key not in ("8800001", "8800002"):
                groups["本体一和八臂基础动作"].extend(imgs)
        if name == "regen":
            groups["出场"].extend(imgs)
        actions.append([key, name, len(rows), duration(track), sum("uol" in r for r in rows),
                        sum("lt" not in r or "rb" not in r for r in rows), sum("head" not in r for r in rows),
                        sum("rect" in r for r in rows), *metrics(imgs)[2:4],
                        metrics(imgs + list(images(source["stand"])))[3]])
        if "info" in track:
            spec = track["info"]
            groups["攻击附属轨道"].extend(images(spec))
            aux = [f"{k} {len(frames(v))}帧/{duration(v)}" for k, v in spec.items() if isinstance(v, dict) and frames(v)]
            other = [f"{k}={v}" for k, v in spec.items() if not isinstance(v, dict) and k not in ("type", "attackAfter", "effectAfter", "conMP")]
            attacks.append([key, name, spec["type"], box(spec["range"]), spec.get("conMP", "—"), spec.get("effectAfter", "—"),
                            spec["attackAfter"], duration(track), ", ".join(other) or "—", " · ".join(aux)])
    assets.append([key, *metrics(body)])
    groups["身体动作全集"].extend(body)
    for slot in frames(info.get("skill", {})):
        casts.append([key, "skill" + str(slot["action"]), slot["skill"], slot["level"], slot["effectAfter"]])
table("基础属性", "模板 名称 HP MP 回HP 回MP 物攻 魔攻 物防 魔防 命中 回避 经验 属性".split(), stats)
table("站立首帧的局部坐标", ["模板", "origin", "主框", "附框", "head"], geo)
table("普通攻击与附属轨道", "模板 动作 type range conMP effectAfter attackAfter 动作时长 属性 轨道帧数/时长".split(), attacks)
table("施法映射", "模板 动作 技能 等级 effectAfter".split(), casts)
levels = []
for key, d in skills["levels"].items():
    spawn = Counter(frames(d))
    levels.append([key, *[d.get(k, "—") for k in ("x", "y", "hp", "mpCon", "interval", "time", "prop")], box(d),
                   ", ".join(k for k, v in d.items() if isinstance(v, dict)),
                   ", ".join(f"{k}×{n}" for k, n in spawn.items()) or "—"])
table("MobSkill 等级，包括召唤物技能", "ID/等级 x y hp mpCon interval time prop 区域 轨道 召唤".split(), levels)
table("召唤链", "模板 名称 HP MP 动作 revive".split(), [[k, v["name"], v["mob"]["info"]["maxHP"], v["mob"]["info"]["maxMP"],
      ", ".join(a for a in v["mob"] if a != "info"), frames(v["mob"]["info"].get("revive", {})) or "—"] for k, v in skills["summons"].items()])
table("声音条目", ["模板", "事件名", "UOL 数", "未去重字节"], sounds)
table("动作逐条汇总", "模板 动作 帧数 时长 UOL数 缺主框 缺head 含附框 解码MiB 去重MiB 与待机合并去重MiB".split(), actions)
groups["MobSkill 全部引用"] = list(images(skills["levels"]))
groups["召唤物及分裂体"] = list(images(skills["summons"]))
groups["主战完整"] = groups["身体动作全集"] + groups["攻击附属轨道"]
groups["全部战斗"] = groups["主战完整"] + groups["MobSkill 全部引用"] + groups["召唤物及分裂体"]
defaults = [p for m in mobs.values() for p in images(m["mob"]["info"])]
groups["info 内独立图"] = defaults
assert len(groups["主战完整"]) + len(defaults) == len(list(images(mobs)))
assert len(groups["全部战斗"]) == len(list(images(skills))) + len(groups["主战完整"])
columns = "范围 引用数 唯一数 解码MiB 去重解码MiB PNG源MiB 去重PNG源MiB".split()
table("每个模板的身体动作，不含攻击附属轨道", columns, assets)
table("场景组合，各行有重叠", columns, [[k, *metrics(v)] for k, v in groups.items()])
opening = {k: v for k, v in mobs.items() if k not in ("8800001", "8800002")}
plans = {
    "开场九体仅待机": [m["mob"]["stand"] for m in opening.values()],
    "第一本体基础及出场": [mobs["8800000"]["mob"][k] for k in ("stand", "hit1", "die1", "regen")],
    "八臂完整及第一本体基础": [m["mob"] for k, m in opening.items() if k != "8800000"]
                              + [mobs["8800000"]["mob"][k] for k in ("stand", "hit1", "die1")],
}
for k, m in mobs.items():
    plans[k + " 全动作及附属轨道"] = [v for a, v in m["mob"].items() if a != "info"]
table("分期装载试算，不含 MobSkill 和小怪", columns, [[k, *metrics(images(dict(enumerate(v))))] for k, v in plans.items()])
entries = [s for m in mobs.values() for s in m["sounds"].values()]
unique_sounds = {s["sha256"]: s["bytes"] for s in entries}
out.extend(["", f'主战声音 {len(entries)} 条，合计 {sum(s["bytes"] for s in entries)} 字节，按 SHA-256 合并后 {len(unique_sounds)} 条、{sum(unique_sounds.values())} 字节。'])
out.extend(["", "基础动作取 stand、hit1、die1。主战完整取 11 个模板所有身体帧及攻击轨道。全部战斗另含技能图、召唤物和分裂体，排除地图、玩家、音乐及 UI。去重只合并尺寸和 RGBA 摘要都相同的图片，时长、原点和判定仍按帧保留。PNG 列来自本次编码器，非安装包实测。"])
target = ROOT / "MEASUREMENTS.md"
report = "\n".join(out) + "\n"
if sys.argv[1:] == ["--write"]:
    target.write_text(report, encoding="utf8", newline="\n")
else:
    assert not sys.argv[1:] and target.read_text(encoding="utf8") == report, "table drift"
print("BB4.0 tables OK")
