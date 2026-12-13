"""Source-locked default Avatar and 5121003/5121005 build adapter, outside the runtime."""
import argparse
import hashlib
import io
import json
import subprocess
import tempfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
CANDIDATE = ROOT / 'lrss-msc/examples/minimal-player-content-v0'
GAME = ROOT / 'projects/world-travel'
sha = lambda b: hashlib.sha256(b).hexdigest()


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8', newline='\n')


def derive_skills(adoption, data):
    result = {}
    for skill_id, selected in adoption['skills'].items():
        record = data[f'[struct]skill.Skill/skill.{skill_id}.json']
        levels = data[f'[group]skill.Level/skill.{skill_id}.jsonl']
        matches = [r for r in levels if r['level'] == selected['sourceLevel']]
        if record['skillId'] != skill_id or len(matches) != 1:
            raise ValueError('Skill source identity/level mismatch')
        properties = matches[0]['properties']
        if selected['kind'] == 'body-selection':
            if properties['morph'] != 1001 or record['actions'] or record['visualNodes']:
                raise ValueError('Transform source mismatch')
        else:
            if (selected['action'] not in record['actions'] or properties['mobCount'] != selected['maxTargets']
                    or properties['lt']+properties['rb'] != selected['range']):
                raise ValueError('Attack adoption differs from selected source level')
            nodes = data['[group]skill.VisualNode/skill.5121005.jsonl']
            if set(selected['visualPaths']) != {r['path'] for r in nodes}:
                raise ValueError('Skill visual nodes mismatch')
            if selected['nodeTimesMs'] != [270] or selected['specialMovement'] is not False:
                raise ValueError('Unsupported single-node compatibility adoption')
        result[skill_id] = {'skillId': skill_id, **selected}
    return result


def export(output):
    output = output.resolve()
    if output == ROOT/'.work' or not output.is_relative_to(ROOT/'.work'):
        raise ValueError('Output must be a dedicated directory under .work')
    if output.exists() and any(output.iterdir()):
        raise ValueError('Output must be empty')
    lock = json.loads((CANDIDATE/'source-lock.json').read_text(encoding='utf-8'))
    adoption = json.loads((CANDIDATE/'adoption.json').read_text(encoding='utf-8'))
    files, data, images = {}, {}, {}
    for item in lock['records']:
        recorded = (ROOT/item['path']).resolve()
        if not recorded.is_relative_to(GAME):
            raise ValueError('Source outside game')
        relocations = {
            'projects/world-travel/systems/adventure-map/content-database.mjs': 'projects/world-travel/systems/adventure-map/map/content-database.mjs',
            'projects/world-travel/components/cms-actor/src/adventure-adapter.mjs': 'src/presentation/components/cms-actor/src/adventure-adapter.mjs',
            'projects/world-travel/components/cms-actor/src/avatar-model.mjs': 'src/presentation/components/cms-actor/src/avatar-model.mjs',
        }
        p = (ROOT/relocations.get(item['path'], item['path'])).resolve()
        raw = subprocess.check_output(['git', 'cat-file', 'blob', item['gitBlobSha']], cwd=ROOT)
        if sha(raw) != item['contentSha256']:
            raise ValueError('Locked source digest mismatch')
        local = p.read_bytes()
        if item['path'] == 'projects/world-travel/components/cms-actor/src/adventure-adapter.mjs':
            # Compare the recorded implementation exactly, allowing only the
            # reviewed dependency relocation; retain original bytes as evidence.
            local = local.replace(b'from "../../../../../msc/compat/content-database.mjs"',
                                  b'from "../../../systems/adventure-map/content-database.mjs"')
        if item['path'] == 'projects/world-travel/scripts/pwa/read-adventure-fsdb.mjs':
            for name in (b'adventure-adapter.mjs', b'avatar-model.mjs'):
                local = local.replace(b'from "../../../../src/presentation/components/cms-actor/src/' + name + b'"',
                                      b'from "../../components/cms-actor/src/' + name + b'"')
        if (local != raw if p.suffix == '.png' else local.replace(b'\r\n', b'\n') != raw.replace(b'\r\n', b'\n')):
            raise ValueError('Source drift: '+item['path'])
        relative = recorded.relative_to(GAME).as_posix()
        files['sources/'+relative] = raw
        if '/[FSDB]adventure/' not in relative:
            continue
        name = relative.split('/[FSDB]adventure/', 1)[1]
        if p.suffix == '.png':
            table, key = name.split('/', 1)
            namespace = 'resource.'+table.removeprefix('[resource]')
            with Image.open(io.BytesIO(raw)) as image:
                image.load()
                if image.format != 'PNG':
                    raise ValueError('Expected PNG')
                images[namespace+'/'+key[:-4]] = {'namespace': namespace, 'key': key[:-4],
                    'contentVersion': 'sha256:'+sha(raw), 'width': image.width, 'height': image.height,
                    'path': 'sources/'+relative}
        elif p.suffix == '.jsonl':
            data[name] = [json.loads(line) for line in raw.decode('utf-8').splitlines() if line.strip()]
        elif p.suffix == '.json':
            data[name] = json.loads(raw)
    with tempfile.TemporaryDirectory(dir=ROOT/'.work') as temp:
        prepared = Path(temp)/'avatar.json'
        subprocess.run(['node', str(ROOT/'tools/content/prepare-avatar-input.mjs'), str(prepared)], cwd=ROOT, check=True)
        avatar = json.loads(prepared.read_text(encoding='utf-8'))
    for source in avatar['sources']:
        if 'sources/'+source not in files:
            raise ValueError('Avatar adapter read an unlocked source')
    used = set()
    for clip in [*avatar['plan']['actions'].values(), avatar['plan']['expression']]:
        for frame in clip['frames']:
            for layer in frame['layers']:
                ref = layer['resource']; key = ref['namespace']+'/'+ref['key']; image = images[key]
                if ref['contentVersion'] != image['contentVersion']:
                    raise ValueError('Avatar atlas version mismatch')
                rect = layer['source']
                if rect['x'] < 0 or rect['y'] < 0 or rect['x']+rect['w'] > image['width'] or rect['y']+rect['h'] > image['height']:
                    raise ValueError('Atlas crop outside decoded image')
                used.add(key)
    visuals = {}
    for name, namespace, identity in [('[group]skill.VisualFrame/skill.5121005.jsonl', 'resource.Skill', '5121005'),
                                      ('[group]effect.Frame/basic.Transform.jsonl', 'resource.Effect', 'basic.Transform')]:
        frames = data[name]
        seen = set()
        for row in frames:
            row_id = (row.get('path', identity), row['frame'])
            if row_id in seen:
                raise ValueError('Duplicate visual frame')
            seen.add(row_id)
            props = row['properties']; image = images[namespace+'/'+row['resource']]
            if (row['width'], row['height']) != (image['width'], image['height']) or props['delay'] <= 0:
                raise ValueError('Visual dimensions/timing mismatch')
            used.add(namespace+'/'+row['resource'])
        visuals[identity] = frames
    if used != set(images):
        raise ValueError('Player image closure mismatch')
    skills = derive_skills(adoption, data)
    for name, raw in files.items():
        p = output/name; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(raw)
    dump(output/'avatar-appearance.json', avatar)
    dump(output/'player-skills.json', skills)
    dump(output/'visuals.json', visuals)
    dump(output/'adoption.json', adoption)
    dump(output/'source-lock.json', lock)
    manifest = {'formatVersion': 1, 'scope': 'Default Avatar appearance and two player skill inputs; runtime definitions are experimental.',
        'resources': list(images.values()), 'files': [{'path': p.relative_to(output).as_posix(), 'sha256': sha(p.read_bytes()), 'bytes': p.stat().st_size}
        for p in sorted(output.rglob('*'), key=lambda p: p.relative_to(output).as_posix()) if p.is_file()]}
    dump(output/'manifest.json', manifest)
    return {'sourceFiles': len(files), 'images': len(images), 'avatarFrames': len(avatar['layoutEvidence']),
            'manifestSha256': sha((output/'manifest.json').read_bytes())}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('--output', type=Path, required=True)
    print(json.dumps(export(parser.parse_args().output)))
