"""Read the pinned CMS079 archives and check the two reviewed travel corridors."""
import argparse
import hashlib
import json
from pathlib import Path

import convert_cms as cms

GAME = Path(__file__).resolve().parents[2]
WZ = GAME.parents[1] / "source-assets/cms079"
REPORT = GAME / "design/references/M9-HELIOS-ROUTE.json"
EAST = [222020110, 222020111, 222020210, 222020211, 222020200, 222020300, 220000500, 220000000]
WEST = [220000300, 220000400, *range(221024400, 221019999, -100), 221000400, 221000000]
STATIONS = [222020100, 222020200]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def rows(node):
    return [{prop.name: prop.value for prop in row.children()} for row in node.children()] if node else []


def verify_inputs(directory):
    archives = json.loads((directory / "manifest.json").read_text(encoding="utf8"))["archives"]
    hashes = {}
    for name in ("Map.wz", "Reactor.wz"):
        expected = next(a for a in archives if a["path"] == name)
        with (directory / name).open("rb") as stream:
            hashes[name] = hashlib.file_digest(stream, "sha256").hexdigest()
        require(hashes[name] == expected["sha256"], f"{name} differs from CMS079 manifest")
    return hashes


def inspect_maps(images):
    portals, stations, cabins = {}, [], []
    totals = {"m": 0, "n": 0}
    for mid in [STATIONS[0], *EAST, *WEST]:
        root = images[f"Map/Map2/{mid}.img"].parse()
        doors = root.get("portal")
        portals[mid] = rows(doors)
        if mid in STATIONS or mid in EAST[:4]:
            require(all(int(v.name) == i for i, v in enumerate(doors.children())), f"portal order {mid}")
        if mid in STATIONS:
            entrances = [v for v in portals[mid] if v["pn"] == "in00"]
            require(len(entrances) == 1, f"ambiguous entrance {mid}")
            entry = entrances[0]
            require((entry["pt"], entry.get("script"), entry["tm"], entry["tn"]) ==
                    (8, "elevator", 999999999, ""), f"wrong script portal {mid}")
            door, = rows(root.get("reactor"))
            require((door["id"], door["name"]) == ("2208004", "elevator"), f"missing door {mid}")
            stations.append(dict(mapId=mid, entrance=entry, reactor=door))
        if mid in EAST[:4]:
            info = root.get("info")
            limit = info.get("fieldLimit").value
            forced = info.get("forcedReturn").value
            rates = sorted({v["ry"] for v in rows(root.get("back")) if v["type"] == 5})
            require(limit == 8318 and forced == mid // 100 * 100, f"unexpected cabin {mid}")
            require((not rates if mid % 10 == 0 else (100 if mid == 222020111 else -100) in rates),
                    f"unexpected travel direction {mid}")
            cabins.append(dict(mapId=mid, fieldLimit=limit, forcedReturn=forced, scrollRates=rates))
        if mid != STATIONS[0]:
            for life in rows(root.get("life")):
                totals[life["type"]] += 1

    def edge(source, target):
        for v in portals[source]:
            if v["pt"] in (1, 2, 3) and v["tm"] == target:
                if sum(p["pn"] == v["tn"] for p in portals[target]) == 1:
                    return [v["pn"], v["tn"]]
        raise ValueError(f"no unique landing from {source} to {target}")

    walk = EAST[4:] + WEST
    links = [dict(a=a, b=b, forward=edge(a, b), reverse=edge(b, a)) for a, b in zip(walk, walk[1:])]
    invalid = [[mid, v["pn"], v["tn"]] for mid, group in portals.items() for v in group
               if v["tm"] in portals and sum(x["pn"] == v["tn"] for x in portals[v["tm"]]) != 1]
    require({(m, pn) for m, pn, _ in invalid} == {(220000000, f"ev{i:02}") for i in range(8)},
            f"check unresolved portals {invalid}")
    landings = []
    for mid in [*EAST[:4], *STATIONS]:
        index = 4 if mid == 222020100 else 0
        v = portals[mid][index]
        require(v["pn"] == ("st00" if index else "sp"), f"bad boarding point {mid}")
        landings.append([mid, index, v["pn"], v["x"], v["y"]])
    return dict(stations=stations, cabins=cabins, landingCandidates=landings,
                walkingLinks=links, disabledTargets=invalid, placements=totals)


def audit(directory):
    source = verify_inputs(directory)
    maps = cms.open_package(directory, "Map.wz")
    try:
        facts = inspect_maps(dict(maps.root.walk_images()))
    finally:
        maps.close()
    return dict(formatVersion=1, source=source, east=EAST, west=WEST, **facts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parser-root", required=True, type=Path)
    parser.add_argument("--write", action="store_true", help="refresh the reviewed report")
    args = parser.parse_args()
    cms.load_dependencies(args.parser_root)
    result = audit(WZ)
    output = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    if args.write:
        REPORT.write_text(output, encoding="utf8", newline="\n")
    else:
        require(REPORT.read_text(encoding="utf8") == output, "M9 route drift")
    print(f"CMS079: {len(EAST)} east, {len(WEST)} west, {len(result['walkingLinks'])} bidirectional links")
