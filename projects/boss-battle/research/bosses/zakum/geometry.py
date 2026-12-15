"""Static geometry experiment. No sprites or gameplay simulation."""
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parent


def read(name):
    return json.loads((root / f"{name}.json").read_text(encoding="utf8"))


field = read("field")
floors = [(key, row) for layer in field["foothold"].values() for group in layer.values()
          for key, row in group.items() if row["x2"] > row["x1"]]
arms = [read(i)["mob"]["stand"]["0"] for i in range(8800003, 8800011)]
body = read(8800000)["mob"]["stand"]["0"]
ax, ay = -10, -216
# Right-facing mirrors of BB's compiled left-facing rectangles.
attacks = {"1311001": (16, -70, 150, 0), "1311003": (16, -81, 241, 31),
           "1311006": (-400, -350, 400, 250), "1321003": (0, -50, 250, 0)}


def samples():
    for key, row in floors:
        x1, x2 = row["x1"], row["x2"]
        for x in range(x1, x2):
            y = row["y1"] + (x - x1) * (row["y2"] - row["y1"]) / (x2 - x1)
            yield key, x, y


def scan(rect, extra):
    l, t, r, b = rect
    eligible, best = set(), []
    for key, x, y in samples():
        for a, c in ((x + l, x + r), (x - r, x - l)):
            hits = []
            for i, arm in enumerate(arms, 1):
                boxes = [arm] + (list(arm.get("rect", {}).values()) if extra else [])
                if any(a < q["rb"][0] + ax and c > q["lt"][0] + ax and
                       y + t < q["rb"][1] + ay and y + b > q["lt"][1] + ay for q in boxes):
                    hits.append(i)
            eligible.update(hits)
            if len(hits) > len(best):
                best = hits
                example = key, x, round(y, 2)
    return sorted(eligible), len(best), best, example


for skill, rect in attacks.items():
    for extra in (False, True):
        print(skill, "union" if extra else "main", scan(rect, extra))

svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1270 740" width="1270" height="740">',
       '<title>扎昆待机首帧几何推演</title>',
       '<rect width="1270" height="740" fill="#101c30"/>',
       '<g font-family="Microsoft YaHei, sans-serif" fill="#ebf2fc">',
       '<text x="28" y="40" font-size="24" font-weight="bold">祭台与八臂 · 共同锚点假设</text>',
       '<text x="1240" y="39" text-anchor="end" font-size="16">CMS079　280030000　｜　stand / 0</text>',
       '<g transform="translate(590 762)">']
for y in range(-600, -99, 100):
    svg.append(f'<path d="M-570 {y}H660" stroke="#30425a"/><text x="-565" y="{y+16 if y == -200 else y-5}" fill="#90a3be">{y}</text>')
for key, row in floors:
    svg.append('<path d="M{x1} {y1}L{x2} {y2}" stroke="#ccd9ed" stroke-width="3"/>'.format(**row))
for rope in field["ladderRope"].values():
    svg.append('<path d="M{x} {y1}V{y2}" stroke="#ccd9ed" stroke-width="3" stroke-dasharray="3 4"/>'.format(**rope))
for i, frame in enumerate(arms + [body]):
    color = "#ffba69" if i == 8 else ("#64e1cd" if i % 2 == 0 else "#91bbff")
    for j, rect in enumerate([frame] + list(frame.get("rect", {}).values())):
        x, y = rect["lt"]
        r, b = rect["rb"]
        dash = 'stroke-dasharray="7 4"' if j else ""
        svg.append(f'<rect x="{ax+x}" y="{ay+y}" width="{r-x}" height="{b-y}" fill="{color}" fill-opacity=".10" stroke="{color}" stroke-width="2" {dash}/>')
    hx, hy = frame["head"]
    svg.append(f'<circle cx="{ax+hx}" cy="{ay+hy}" r="4" fill="{color}"/>')
    label = f"臂 {i+1}" if i < 8 else "本体"
    dy = {3: -14, 5: -14}.get(i, -6)
    svg.append(f'<text x="{ax+hx+9}" y="{ay+hy+dy}" font-size="17" fill="{color}" stroke="#101c30" stroke-width="3" paint-order="stroke" font-weight="bold">{label}</text>')
svg += ['<rect x="-193" y="-234" width="384" height="18" fill="#fb7c8c" fill-opacity=".35" stroke="#fb7c8c"/>',
        '<path d="M-10 -246V-192M-24 -216H4" stroke="white" stroke-width="2"/>',
        '<text x="-10" y="-166" text-anchor="middle">候选锚点 (−10, −216)</text>',
        '<text x="-399" y="-184" text-anchor="middle">st00</text>',
        '</g><text x="30" y="710" font-size="17">实线框为主框　　虚线框为附框　　圆点为 head　　红带为献祭区域　　白线为正向落脚面与绳索</text></g></svg>']
path = root / "geometry.svg"
content = "\n".join(svg) + "\n"
if sys.argv[1:] == ["--write"]:
    path.write_text(content, encoding="utf8", newline="\n")
else:
    assert not sys.argv[1:] and path.read_text(encoding="utf8") == content, "diagram drift"
