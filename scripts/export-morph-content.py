"""Export the five source-bound Morph1001 actions; no installed Body/runtime claim."""
import argparse
import hashlib
import io
import json
import subprocess
from pathlib import Path, PurePosixPath

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CANDIDATE = ROOT / 'lrss-msc/examples/minimal-morph-content-v0'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


def source_bytes(record, binary=False):
    path = (ROOT / record['path']).resolve()
    if not path.is_relative_to(ROOT / 'projects/world-travel/content'):
        raise ValueError('Source path outside game content')
    raw = subprocess.check_output(['git', 'cat-file', 'blob', record['gitBlobSha']], cwd=ROOT)
    if sha(raw) != record['contentSha256']:
        raise ValueError('Incorrect locked source digest: ' + record['path'])
    local = path.read_bytes()
    if (local != raw if binary else local.replace(b'\r\n', b'\n') != raw.replace(b'\r\n', b'\n')):
        raise ValueError('Source differs from locked Git bytes: ' + record['path'])
    return raw


def pair(value):
    return isinstance(value, list) and len(value) == 2 and all(type(n) is int for n in value)


def select_actions(morph, rows, profile, resources):
    if morph['morphId'] != profile['morphId']:
        raise ValueError('Morph identity mismatch')
    actions = {}
    for name, adoption in profile['actions'].items():
        if name not in morph['actions'] or adoption['playback'] not in ('loop', 'hold'):
            raise ValueError('Unsupported action or playback')
        frames, identities = [], set()
        for order, row in enumerate(rows):
            if row['action'] != name:
                continue
            frame = row['frame']
            if not isinstance(frame, str) or frame in identities:
                raise ValueError('Duplicate or non-string source frame')
            identities.add(frame)
            props = row['properties']
            if not all(pair(props.get(k)) for k in ('origin', 'lt', 'rb', 'head')):
                raise ValueError('Missing source geometry: ' + name + '/' + frame)
            if any(a >= b for a, b in zip(props['lt'], props['rb'])):
                raise ValueError('Invalid source body rectangle')
            if type(props.get('delay')) is not int or props['delay'] <= 0:
                raise ValueError('Invalid source delay')
            resource = resources.get(row['resource'])
            if resource is None:
                raise ValueError('Missing resource dependency: ' + row['resource'])
            if (row['width'], row['height']) != (resource['width'], resource['height']):
                raise ValueError('Frame dimensions differ from decoded PNG')
            frames.append({'sourceOrder': order, 'source': row, 'resource': resource})
        if len(frames) != adoption['frames']:
            raise ValueError('Action frame count mismatch: ' + name)
        actions[name] = {'playback': adoption['playback'], 'frames': frames}
    if sum(len(a['frames']) for a in actions.values()) != profile['logicalFrameCount']:
        raise ValueError('Logical frame count mismatch')
    used = {f['source']['resource'] for a in actions.values() for f in a['frames']}
    if used != set(resources) or len(used) != profile['resourceCount']:
        raise ValueError('Resource closure mismatch')
    return actions


def export(output):
    output = output.resolve()
    if not output.is_relative_to(ROOT / '.work') or output == ROOT / '.work':
        raise ValueError('Output must be a dedicated directory under repository .work')
    if output.exists() and any(output.iterdir()):
        raise ValueError('Output directory must be empty')
    profile = json.loads((CANDIDATE / 'profile.json').read_text(encoding='utf-8'))
    lock = json.loads((CANDIDATE / 'source-lock.json').read_text(encoding='utf-8'))
    if lock['morphId'] != profile['morphId'] or len(lock['records']) != 2:
        raise ValueError('Source lock identity mismatch')
    source = [source_bytes(record) for record in lock['records']]
    morph = json.loads(source[0])
    rows = [json.loads(line) for line in source[1].decode('utf-8').splitlines() if line.strip()]
    resources, pngs = {}, {}
    for record in lock['resources']:
        key = record['key']
        parts = PurePosixPath(key).parts
        if (record['namespace'] != 'resource.Skill' or not parts or key.startswith('/')
                or '\\' in key or ':' in key or any(p in ('..', '.') for p in key.split('/'))
                or any(not p for p in key.split('/')) or key in resources):
            raise ValueError('Invalid resource identity')
        raw = source_bytes(record, binary=True)
        with Image.open(io.BytesIO(raw)) as image:
            image.load()
            if image.format != 'PNG':
                raise ValueError('Expected PNG')
            resources[key] = {'namespace': 'resource.Skill', 'key': key,
                              'contentVersion': 'sha256:' + sha(raw),
                              'width': image.width, 'height': image.height}
        pngs['resources/Skill/' + key + '.png'] = raw
    actions = select_actions(morph, rows, profile, resources)
    # Validate everything before writing the export, including linked-action images.
    for relative, raw in pngs.items():
        path = output / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    for record, raw in zip(lock['records'], source):
        path = output / 'sources' / Path(record['path']).name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    dump(output / 'profile.json', profile)
    dump(output / 'source-lock.json', lock)
    dump(output / 'body.candidate.json', {'formatVersion': 1, 'morphId': profile['morphId'],
         'status': 'source-bound-static-candidate-runtime-pending', 'actions': actions,
         'scope': 'Source geometry and timing retained; body installation, movement and player skills pending.'})
    files = [{'path': p.relative_to(output).as_posix(), 'sha256': sha(p.read_bytes()), 'bytes': p.stat().st_size}
             for p in sorted(output.rglob('*'), key=lambda p: p.relative_to(output).as_posix()) if p.is_file()]
    dump(output / 'manifest.json', {'formatVersion': 1, 'profileId': profile['profileId'],
         'logicalFrames': profile['logicalFrameCount'], 'resources': list(resources.values()), 'files': files})
    return {'logicalFrames': profile['logicalFrameCount'], 'resources': len(resources),
            'manifestSha256': sha((output / 'manifest.json').read_bytes())}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(export(args.output)))
