"""Stage exactly 21 pinned CMS079 NoRed glyphs, verified against the M8.3 audit.

Only writes a new staging directory. Promotion to FSDB is a separate operation.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
EFFECT_SHA = '46702f06c45a3198c36d810aabc4241ad267ee30346f541b76d802b64078ad82'


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--effect-wz', type=Path, required=True)
    parser.add_argument('--wzpy-root', type=Path, required=True)
    parser.add_argument('--audit', type=Path, default=ROOT / 'design/references/M8.3-DAMAGE-CONTENT-AUDIT.json')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    if args.out.exists() and any(args.out.iterdir()):
        raise ValueError('staging directory must be empty')
    if sha(args.effect_wz) != EFFECT_SHA:
        raise ValueError('Effect source fingerprint mismatch')
    historical = {r['path']: r for r in json.loads(args.audit.read_text('utf-8'))['glyphs']}
    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas
    from PIL import Image

    manifest = {'sourceMode': 'pinned-wz-redecoded', 'sourcePin': EFFECT_SHA,
                'sourceVersion': 79, 'region': 'EMS', 'auditSha256': sha(args.audit),
                'importScriptSha256': sha(Path(__file__)), 'glyphs': []}
    manifest['readerPythonSources'] = {p.relative_to(args.wzpy_root).as_posix(): sha(p)
        for p in sorted((args.wzpy_root / 'wzpy').rglob('*.py'))}
    wz = WzFile.open(str(args.effect_wz), region='EMS')
    rows = []
    try:
        if wz.version != 79:
            raise ValueError('expected CMS079 Effect')
        basic = dict(wz.root.walk_images())['BasicEff.img'].parse()
        for variant in (0, 1):
            for symbol in [*map(str, range(10)), *(['Miss'] if variant == 0 else [])]:
                source = f'BasicEff.img/NoRed{variant}/{symbol}'
                canvas = basic.child(f'NoRed{variant}').child(symbol)
                seen = set()
                while isinstance(canvas, WzUolProperty):
                    if id(canvas) in seen or canvas.parent is None:
                        raise ValueError('invalid UOL')
                    seen.add(id(canvas))
                    canvas = canvas.parent.get(str(canvas.value))
                if canvas is None or canvas.child('origin') is None:
                    raise ValueError('missing source glyph/origin')
                origin = list(canvas.child('origin').value)
                resource = f'basic/NoRed{variant}/{symbol}'
                path = args.out / '[resource]Effect' / (resource + '.png')
                expected = historical[source]
                with decode_canvas(canvas, region='EMS') as decoded, decoded.convert('RGBA') as rgba:
                    rgba_hash = hashlib.sha256(rgba.tobytes()).hexdigest()
                    if (list(rgba.size), origin, rgba_hash) != (expected['size'], expected['origin'], expected['rgbaSha256']):
                        raise ValueError(f'historical glyph mismatch: {source}')
                    path.parent.mkdir(parents=True, exist_ok=True)
                    rgba.save(path, format='PNG', compress_level=1)
                with Image.open(path) as saved, saved.convert('RGBA') as rgba:
                    if hashlib.sha256(rgba.tobytes()).hexdigest() != rgba_hash:
                        raise ValueError('PNG roundtrip mismatch')
                row = dict(family='NoRed', variant=variant, symbol=symbol, width=canvas.width,
                           height=canvas.height, originX=origin[0], originY=origin[1], resource=resource)
                rows.append(row)
                manifest['glyphs'].append({**row, 'source': f'Effect.wz/{source}',
                    'rgbaSha256': rgba_hash, 'pngSha256': sha(path), 'historicalMatch': True})
    finally:
        wz.close()
    group = args.out / '[group]effect.DamageGlyph/outgoing.red.jsonl'
    group.parent.mkdir(parents=True, exist_ok=True)
    group.write_text(''.join(json.dumps(r, separators=(',', ':')) + '\n' for r in rows), encoding='utf-8', newline='\n')
    manifest['groupSha256'] = sha(group)
    manifest['summary'] = {'glyphs': len(rows), 'decodedBytes': sum(r['width'] * r['height'] * 4 for r in rows),
                           'historicalMatches': len(rows), 'pngRoundtrips': len(rows)}
    (args.out / 'm84-outgoing-import-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps(manifest['summary']))


if __name__ == '__main__':
    main()
