"""Storage-scale decoding and BackFrame import contract without private WZ dependencies."""
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts/wz_fsdb"))
from canvas_scale import canvas_scale, decode_scaled_canvas
from import_adventure_field import Importer
import import_adventure_field as field_import


class BackScaleTests(unittest.TestCase):
    def test_scaled_pixels_expand_then_clip_partial_edge(self):
        for scale in [1, 2, 4]:
            factor = 2 ** scale
            node = SimpleNamespace(width=factor + 1, height=factor + 1, format=2, format2=scale)
            colors = [(1, 2, 3, 64), (4, 5, 6, 128), (7, 8, 9, 192), (10, 11, 12, 255)]
            def decoder(stored, region):
                self.assertEqual((stored.width, stored.height, stored.format, stored.format2), (2, 2, 2, 0))
                image = Image.new("RGBA", (2, 2))
                image.putdata(colors)
                return image
            image = decode_scaled_canvas(node, decoder)
            self.assertEqual(image.size, (factor + 1, factor + 1))
            for y in range(factor + 1):
                for x in range(factor + 1):
                    self.assertEqual(image.getpixel((x, y)), colors[(y // factor) * 2 + x // factor])
            self.assertEqual(node.format2, scale, "decoder must not mutate original metadata")

    def test_zero_and_invalid_scale(self):
        sentinel = object()
        self.assertIs(decode_scaled_canvas(SimpleNamespace(format2=0), lambda *a, **k: sentinel), sentinel)
        for value in [-1, 17, 1.5, True, None]:
            with self.assertRaises(ValueError):
                canvas_scale(SimpleNamespace(format2=value))
        tiny = SimpleNamespace(width=1, height=1, format=2, format2=16)
        self.assertEqual(decode_scaled_canvas(tiny, lambda *a, **k: Image.new("RGBA", (1, 1), (1, 2, 3, 4))).getpixel((0, 0)), (1, 2, 3, 4))

    def test_import_preserves_scale_and_rejects_unproven_old_conversion(self):
        node = {"resource": "Back/toy/back/0", "origin": [0, 0], "width": 17, "height": 17, "canvasScale": 4}
        old_load = field_import.load_json
        field_import.load_json = lambda path: {"back": {"0": node}}
        try:
            importer = Importer()
            importer.copy_png = lambda *args: None
            importer.add_back("toy", 0, 0)
            self.assertEqual(importer.back_frames["toy"][0]["canvasScale"], 4)
            del node["canvasScale"]
            importer = Importer()
            importer.copy_png = lambda *args: None
            with self.assertRaisesRegex(SystemExit, "reconvert"):
                importer.add_back("toy", 0, 0)
        finally:
            field_import.load_json = old_load


if __name__ == "__main__":
    unittest.main()
