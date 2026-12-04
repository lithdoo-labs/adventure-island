"""Stage audited CMS079 contact rectangles and 21 incoming damage glyphs.

Does not run client binaries or alter the input FSDB. Only rect subtrees are
repaired; existing Mob PNGs, other metadata and all Morph bytes are preserved.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys
from import_mob_content import property_value, EXPECTED_MOB_SHA256

EFFECT_SHA = "46702f06c45a3198c36d810aabc4241ad267ee30346f541b76d802b64078ad82"
ROOT = Path(__file__).resolve().parents[2]


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--wz-root', type=Path, required=True)
    parser.add_argument('--wzpy-root', type=Path, required=True)
    parser.add_argument('--fsdb', type=Path, default=ROOT / 'content/[FSDB]adventure')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    if args.out.exists() and any(args.out.iterdir()):
        raise ValueError('staging directory must be empty')
    for name, expected in [('Mob', EXPECTED_MOB_SHA256), ('Effect', EFFECT_SHA)]:
        if sha(args.wz_root / f'{name}.wz') != expected:
            raise ValueError(f'{name} source fingerprint mismatch')
    sys.path.insert(0, str(args.wzpy_root.resolve()))
    from wzpy import WzFile, WzUolProperty
    from wzpy.canvas import decode_canvas

    def resolve(node):
        seen = set()
        while isinstance(node, WzUolProperty):
            if id(node) in seen or node.parent is None:
                raise ValueError('invalid UOL')
            seen.add(id(node))
            node = node.parent.get(str(node.value))
        if node is None:
            raise ValueError('missing source node')
        return node

    def write(relative, data):
        path = args.out / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    manifest = {'sourcePins': {'Mob': EXPECTED_MOB_SHA256, 'Effect': EFFECT_SHA},
                'changes': [], 'glyphs': [], 'patrolFramesChecked': 0, 'templatesChecked': 0}
    counts = Counter()
    mob = WzFile.open(str(args.wz_root / 'Mob.wz'), region='EMS')
    try:
        if mob.version != 79:
            raise ValueError('expected CMS079')
        images = dict(mob.root.walk_images())
        for path in sorted((args.fsdb / '[group]mob.ActionFrame').glob('*.jsonl')):
            before = path.read_bytes()
            rows = [json.loads(line) for line in before.decode('utf-8').splitlines()]
            template = json.loads((args.fsdb / '[struct]mob.Mob' / (path.stem + '.json')).read_text('utf-8'))
            source = images[template['artworkId'] + '.img'].parse()
            actions = template['actions']
            patrol = ['fly'] if 'fly' in actions else ['stand', 'move'] if 'move' in actions else ['stand']
            changed = False
            for row in rows:
                canvas = resolve(source.child(row['action']).child(row['frame']))
                if row['action'] in patrol:
                    manifest['patrolFramesChecked'] += 1
                    if [canvas.width, canvas.height] != [row['width'], row['height']]:
                        raise ValueError('source dimensions differ')
                    for key in ('lt', 'rb', 'origin', 'delay'):
                        node = canvas.child(key)
                        if (None if node is None else property_value(node)) != row['properties'].get(key):
                            raise ValueError(f'non-rect source drift: {path.name}/{row["action"]}/{row["frame"]}/{key}')
                rect = canvas.child('rect')
                if rect is None:
                    if 'rect' in row['properties']:
                        raise ValueError('unexpected published rect')
                    continue
                value = property_value(rect)
                if not isinstance(value, dict):
                    raise ValueError('rect must preserve its child list')
                for index, bounds in value.items():
                    if not index.isdigit() or set(bounds) != {'lt', 'rb'}:
                        raise ValueError('invalid authored rect')
                    lt, rb = bounds['lt'], bounds['rb']
                    if len(lt) != 2 or len(rb) != 2 or lt[0] >= rb[0] or lt[1] >= rb[1]:
                        raise ValueError('invalid authored rectangle')
                if row['action'] in patrol:
                    counts[template['mobId']] += 1
                if row['properties'].get('rect') != value:
                    if row['properties'].get('rect') is not None:
                        raise ValueError('unexpected rect drift')
                    row['properties']['rect'] = value
                    changed = True
            manifest['templatesChecked'] += 1
            if changed:
                relative = '[group]mob.ActionFrame/' + path.name
                after = ''.join(json.dumps(row, ensure_ascii=False, separators=(',', ':')) + '\n' for row in rows).encode('utf-8')
                write(relative, after)
                manifest['changes'].append({'path': relative, 'beforeSha256': sha(path), 'afterSha256': sha(args.out / relative)})
    finally:
        mob.close()
    if dict(counts) != {'4230123': 24, '4230124': 24, '7130102': 8} or manifest['patrolFramesChecked'] != 759 or manifest['templatesChecked'] != 68:
        raise ValueError(f'unexpected contact source scope: {counts}')
    manifest['extraRectPatrolFrames'] = dict(counts)
    manifest['morph1001Sha256'] = sha(args.fsdb / '[group]skill.MorphFrame/morph.1001.jsonl')
    effect = WzFile.open(str(args.wz_root / 'Effect.wz'), region='EMS')
    rows = []
    try:
        if effect.version != 79:
            raise ValueError('expected CMS079 Effect')
        basic = dict(effect.root.walk_images())['BasicEff.img'].parse()
        for variant in (0, 1):
            for symbol in [*map(str, range(10)), *(['Miss'] if variant == 0 else [])]:
                canvas = resolve(basic.child(f'NoViolet{variant}').child(symbol))
                origin = property_value(canvas.child('origin'))
                resource = f'basic/NoViolet{variant}/{symbol}'
                path = args.out / '[resource]Effect' / (resource + '.png')
                path.parent.mkdir(parents=True, exist_ok=True)
                with decode_canvas(canvas, region='EMS') as decoded, decoded.convert('RGBA') as rgba:
                    rgba.save(path, format='PNG', compress_level=1)
                    rgba_hash = hashlib.sha256(rgba.tobytes()).hexdigest()
                row = dict(family='NoViolet', variant=variant, symbol=symbol, width=canvas.width,
                           height=canvas.height, originX=origin[0], originY=origin[1], resource=resource)
                rows.append(row)
                manifest['glyphs'].append({**row, 'pngSha256': sha(path), 'rgbaSha256': rgba_hash,
                                          'source': f'Effect.wz/BasicEff.img/NoViolet{variant}/{symbol}'})
    finally:
        effect.close()
    write('[group]effect.DamageGlyph/incoming.violet.jsonl', ''.join(json.dumps(row, separators=(',', ':')) + '\n' for row in rows).encode())
    write('[group]effect.DamageGlyph/.desc.meta', 'CMS079 incoming NoViolet digit and MISS source glyphs.\n'.encode())
    schema = {'type': 'object', 'additionalProperties': False, 'required': list(rows[0]), 'properties': {
        'family': {'const': 'NoViolet'}, 'variant': {'enum': [0, 1]}, 'symbol': {'enum': [*map(str, range(10)), 'Miss']},
        'width': {'type': 'integer', 'minimum': 1, 'maximum': 128}, 'height': {'type': 'integer', 'minimum': 1, 'maximum': 64},
        'originX': {'type': 'integer'}, 'originY': {'type': 'integer'}, 'resource': {'type': 'string'}}}
    write('[group]effect.DamageGlyph/.info.meta', (json.dumps(schema, indent=2) + '\n').encode())
    write('m83-contact-import-manifest.json', (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
    print(json.dumps({'templates': 68, 'patrolFrames': 759, 'changedMobFiles': len(manifest['changes']), 'rectFrames': dict(counts), 'glyphs': len(rows)}))


if __name__ == '__main__':
    main()
