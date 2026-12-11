"""Report whether each tab-separated PNG pair decodes to identical RGBA pixels.

Used only to diagnose a byte difference between a regenerated PNG and the
reviewed one: it never admits a file.
"""
import json
import sys

from PIL import Image


def same(left, right):
    with Image.open(left) as first, Image.open(right) as second:
        if first.size != second.size:
            return False
        with first.convert("RGBA") as a, second.convert("RGBA") as b:
            return a.tobytes() == b.tobytes()


if __name__ == "__main__":
    pairs = [line.split("\t") for line in sys.stdin.read().splitlines() if line]
    print(json.dumps([same(a, b) for a, b in pairs]))
