"""NPC source import boundaries; real-source/readback acceptance is separate."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "scripts/wz_fsdb"))
import import_npc_content as npc


class Node:
    def __init__(self, name, parent=None, value=None):
        self.name, self.parent, self.value, self.nodes = name, parent, value, {}
        if parent is not None:
            parent.nodes[name] = self

    def children(self):
        return list(self.nodes.values())

    def get(self, path):
        node = self
        for part in path.split("/"):
            node = node.parent if part == ".." else node.nodes.get(part)
            if node is None:
                return None
        return node


class Uol(Node):
    pass


class NpcSourceBoundaries(unittest.TestCase):
    def test_output_cannot_target_formal_sources_or_existing_staging(self):
        for path in (REPO / "content/[FSDB]adventure", REPO / ".work/[FSDB]wrong",
                     REPO / ".work/../content/[FSDB]adventure"):
            with self.assertRaisesRegex(ValueError, "staging"):
                npc.require_staging(path)
        with tempfile.TemporaryDirectory(dir=REPO / ".work", prefix="m87-boundary-") as temporary:
            target = Path(temporary) / "[FSDB]adventure"
            self.assertEqual(npc.require_staging(target), target)
            target.mkdir()
            marker = target / "keep.txt"
            marker.write_text("keep", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "preserved"):
                npc.require_staging(target)
            self.assertEqual(marker.read_text(encoding="utf-8"), "keep")

    def test_raw_missing_properties_and_string_delays_remain_distinct(self):
        root = Node("2012017.img")
        Node("info", root)
        frame = Node("0", Node("stand", root))
        Node("origin", frame, (1, 2))
        source = npc.raw(root, Uol)
        self.assertIsNone(source["info"])
        self.assertNotIn("delay", source["stand"]["0"])
        self.assertEqual(source["stand"]["0"]["origin"], [1, 2])
        Node("delay", frame, "150")
        self.assertEqual(npc.raw(frame, Uol)["delay"], "150")
        Node("delay", frame, 0)
        self.assertEqual(npc.raw(frame, Uol)["delay"], 0)
        self.assertEqual(json.loads(json.dumps(source)), source)

    def test_uol_keeps_original_chain_and_shares_only_resolved_source(self):
        root = Node("2070000.img")
        action = Node("stand", root)
        target = Node("0", action)
        alias = Uol("1", action, "0")
        alias2 = Uol("2", action, "1")
        resolved, chain = npc.resolve_uol(alias2, Uol)
        self.assertIs(resolved, target)
        self.assertEqual(chain, [{"path": "2070000.img/stand/2", "value": "1"},
                                 {"path": "2070000.img/stand/1", "value": "0"}])
        self.assertEqual(npc.raw(alias, Uol), {"uol": "0"})
        first = npc.source_resource("Npc", npc.node_path(target))
        self.assertEqual(first, {"namespace": "resource.Npc", "key": "npc/2070000/stand/0"})
        self.assertNotEqual(first, npc.source_resource("Npc", "2070001.img/stand/0"))
        self.assertEqual(npc.source_resource("Npc", "2060000.img/brows/０")["key"],
                         "npc/2060000/brows/０")
        self.assertNotEqual(npc.source_resource("Npc", "2060000.img/brows/０"),
                            npc.source_resource("Npc", "2060000.img/brows/0"))

    def test_invalid_uol_and_nonreviewed_resource_paths_are_rejected(self):
        root = Node("x.img")
        alias = Uol("0", root, "0")
        with self.assertRaisesRegex(ValueError, "cyclic"):
            npc.resolve_uol(alias, Uol)
        alias.value = "missing"
        with self.assertRaisesRegex(ValueError, "missing"):
            npc.resolve_uol(alias, Uol)
        with self.assertRaisesRegex(ValueError, "unparented"):
            npc.resolve_uol(Uol("0", value="x"), Uol)
        for archive, path in (("Npc", "2070000.img/stand/../0"), ("UI", "Other.img/0"),
                              ("Npc", "2070000.img/stand/C:evil"), ("Quest", "Check.img/0")):
            with self.assertRaises(ValueError):
                npc.source_resource(archive, path)


if __name__ == "__main__":
    unittest.main()
