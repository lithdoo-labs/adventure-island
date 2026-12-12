"""Export the source-pinned LRSS Map/Mob slice; not a full Avatar/runtime package."""
import argparse, hashlib, json, subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CANDIDATE = ROOT / 'lrss-msc/examples/minimal-map-content-v0'
sha = lambda b: hashlib.sha256(b).hexdigest()

def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')

def derive_ropes(map_id, rows):
    if not isinstance(rows, list) or not 0 < len(rows) <= 64:
        raise ValueError('Present Rope source must contain 1..64 rows')
    result, ids = [], set()
    for order, row in enumerate(rows):
        if set(row) != {'x','y1','y2','l','uf','page','id'}:
            raise ValueError('Invalid Rope source fields')
        if any(type(v) is not int or abs(v) > 1000000 for v in row.values()):
            raise ValueError('Invalid Rope source coordinates/integers')
        if row['y1'] >= row['y2'] or row['l'] not in (0,1) or row['uf'] not in (0,1) or not 0 <= row['page'] <= 7:
            raise ValueError('Invalid Rope source range/flags/page')
        if row['id'] <= 0 or row['id'] in ids:
            raise ValueError('Duplicate/invalid Rope identity')
        ids.add(row['id'])
        result.append({'stableId':f'rope:{map_id}:row:{order}','sourceOrder':order,**row})
    return result

def export(output, update_lock=False):
    if output.exists() and any(output.iterdir()): raise ValueError('Output directory must be empty')
    lock_path = CANDIDATE / 'source-lock.json'
    lock = json.loads(lock_path.read_text(encoding='utf-8'))
    sources, digest_by_blob, corrections = {}, {}, []
    for record in lock['records']:
        blob = record['gitBlobSha']
        raw = subprocess.check_output(['git', 'cat-file', 'blob', blob], cwd=ROOT)
        actual = sha(raw)
        # Working paths may have a reviewed CRLF checkout. Their Git content must agree.
        local = (ROOT / record['path']).read_bytes()
        if local.replace(b'\r\n', b'\n') != raw.replace(b'\r\n', b'\n'):
            raise ValueError('Source content differs from locked Git blob: ' + record['path'])
        if record['contentSha256'] != actual:
            if not update_lock:
                raise ValueError('Incorrect source digest: ' + record['path'])
            corrections.append({'path': record['path'], 'previousSha256': record['contentSha256'], 'gitBlobSha256': actual})
            record['contentSha256'] = actual
        rows = [json.loads(line) for line in raw.decode('utf-8').splitlines() if line.strip()] if record['path'].endswith('.jsonl') else json.loads(raw)
        if 'recordCount' in record and len(rows) != record['recordCount']:
            if not update_lock: raise ValueError('Source row count mismatch: ' + record['path'])
            corrections.append({'path':record['path'],'previousRecordCount':record['recordCount'],'gitBlobRecordCount':len(rows)})
            record['recordCount'] = len(rows)
        sources[record['path']] = (raw, rows)
        digest_by_blob[blob] = actual
    if update_lock:
        lock['digestSemantics'] = 'contentSha256 hashes exact Git blob bytes pinned by gitBlobSha; path locates the current checkout, which may use explicitly reviewed CRLF.'
        dump(lock_path, lock)
        def fix(value):
            if isinstance(value, dict):
                if 'contentSha256' in value and value.get('gitBlobSha') in digest_by_blob:
                    value['contentSha256'] = digest_by_blob[value['gitBlobSha']]
                for child in value.values(): fix(child)
            elif isinstance(value, list):
                for child in value: fix(child)
        for path in CANDIDATE.rglob('*.json'):
            if path == lock_path: continue
            value = json.loads(path.read_text(encoding='utf-8')); before = json.dumps(value)
            fix(value)
            if before != json.dumps(value): dump(path, value)
        if corrections: dump(CANDIDATE / 'source-digest-corrections.json', {'basis': 'Existing gitBlobSha identities retained; independently recomputed exact object bytes.', 'records': corrections})
    spatial = json.loads((CANDIDATE / 'spatial/spatial-definitions.candidate.json').read_text(encoding='utf-8'))
    ropes = {}
    for map_id in spatial['maps']:
        records = [r for r in lock['records'] if r.get('mapId') == map_id and '/[group]map.Rope/' in r['path']]
        if len(records) != 1: raise ValueError('Exactly one locked Rope source required per map')
        record = records[0]
        ropes[map_id] = {'source':record, 'segments':derive_ropes(map_id,sources[record['path']][1])}
    for map_id, entry in spatial['maps'].items():
        rows = sources[entry['source']['path']][1]
        expected = [dict(sourceOrder=i, footholdId=row['id'], **{k: row[k] for k in ['layer','platform','x1','y1','x2','y2','prev','next']}) for i, row in enumerate(rows)]
        if entry['footholds'] != expected: raise ValueError('Spatial candidate drift: ' + map_id)
        ids = {row['id'] for row in rows}
        if len(ids) != len(rows): raise ValueError('Duplicate Foothold identity')
        for row in rows:
            if any(row[k] and row[k] not in ids for k in ['prev','next']): raise ValueError('Dangling Foothold')
            if (row['x1'],row['y1']) == (row['x2'],row['y2']): raise ValueError('Zero-length Foothold')
    definitions = {p.stem.split('.')[-1]:json.loads(p.read_text(encoding='utf-8')) for p in (CANDIDATE/'maps').glob('*.json')}
    for map_id, definition in definitions.items():
        rows = sources[definition['definitions']['interaction']['source']['path']][1]
        for entry in definition['entryPoints']:
            row=rows[entry['sourceOrder']]
            if (row['pn'],row['x'],row['y']) != (entry['sourceName'],entry['position']['x'],entry['position']['y']): raise ValueError('EntryPoint source drift')
        for portal in definition['portals']:
            row = rows[portal['sourceOrder']]
            if (row['pn'],row['pt'],row['x'],row['y']) != (portal['sourceName'],portal['sourceType'],portal['position']['x'],portal['position']['y']): raise ValueError('Portal source drift')
            target = portal['target']
            if str(row['tm']) != target['mapId']: raise ValueError('Portal target map drift')
            if 'entryPointId' in target:
                entries = [e for e in definitions[target['mapId']]['entryPoints'] if e['entryPointId']==target['entryPointId']]
                if len(entries)!=1 or entries[0]['sourceName']!=row['tn']: raise ValueError('Portal target entry drift')
    fixture = json.loads((CANDIDATE/'fixtures/map.222000000.mob-slots.json').read_text(encoding='utf-8'))
    for slot in fixture['slots']:
        segment = next(r for r in spatial['maps'][fixture['mapId']]['footholds'] if r['footholdId']==slot['spatialAnchor']['footholdId'])
        if (segment['x1']+segment['x2'])/2 != slot['spawnAnchor']['x'] or segment['y1']!=segment['y2'] or segment['y1']!=slot['spawnAnchor']['y']: raise ValueError('Fixture static anchor drift')
    mob = json.loads((CANDIDATE / 'mob/mob-template.2230108.candidate.json').read_text(encoding='utf-8'))
    frames = [frame for frames in mob['selectedActions'].values() for frame in frames]
    expected_frames = sources[mob['sources']['actionFrames']['path']][1]
    # Action selection groups rows; retain order within each source action.
    selected = [row for action in mob['selectedActions'] for row in expected_frames if row['action'] == action]
    if frames != selected: raise ValueError('Mob action candidate drift')
    if mob['ordinaryAttacks'] != sources[mob['sources']['ordinaryAttacks']['path']][1]: raise ValueError('Ordinary attack drift')
    if mob['attackVisualFrames'] != sources[mob['sources']['attackVisualFrames']['path']][1]: raise ValueError('Attack visual drift')
    all_frames = frames + mob['attackVisualFrames']
    keys = {frame['resource'] for frame in all_frames}
    if keys != {item['key'] for item in mob['resourceDependencies']}: raise ValueError('Resource closure drift')
    output.mkdir(parents=True, exist_ok=True)
    resources = []
    for key in sorted(keys):
        relative = 'resources/' + key + '.png'
        source = ROOT / 'projects/world-travel/content/[FSDB]adventure/[resource]Mob' / (key + '.png')
        raw = source.read_bytes()
        with Image.open(source) as image:
            image.load()
            if image.format != 'PNG': raise ValueError('Expected PNG: ' + key)
            for frame in all_frames:
                if frame['resource'] == key and image.size != (frame['width'],frame['height']): raise ValueError('PNG dimensions mismatch: ' + key)
            resources.append({'namespace':'resource.Mob','key':key,'path':relative,'contentVersion':'sha256:'+sha(raw),'bytes':len(raw),'width':image.width,'height':image.height,'decoded':True})
        target = output / relative; target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(raw)
    for path, (raw, _) in sources.items():
        target = output / 'sources' / Path(path).relative_to('projects/world-travel/content')
        target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(raw)
    for path in CANDIDATE.rglob('*.json'):
        target = output / 'definitions' / path.relative_to(CANDIDATE); target.parent.mkdir(parents=True, exist_ok=True); dump(target,json.loads(path.read_text(encoding='utf-8')))
    dump(output/'definitions/spatial/rope-definitions.json',{'formatVersion':1,'maps':ropes})
    manifest = {'formatVersion':1,'scope':'Map/Mob source-bound slice; Avatar, skills, Portal arrival and runtime validation pending','sources':len(sources),'footholds':{k:len(v['footholds']) for k,v in spatial['maps'].items()},'resources':resources,'files':[{'path':p.relative_to(output).as_posix(),'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size} for p in sorted(output.rglob('*'),key=lambda p:p.relative_to(output).as_posix()) if p.is_file()]}
    dump(output / 'manifest.json', manifest)
    return {'sources':len(sources),'resources':len(resources),'manifestSha256':sha((output/'manifest.json').read_bytes())}

if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('--output', type=Path, required=True); parser.add_argument('--update-lock', action='store_true'); args=parser.parse_args()
    output=args.output.resolve()
    if not output.is_relative_to(ROOT/'.work'): raise ValueError('Output must be a dedicated directory under repository .work')
    print(json.dumps(export(output,args.update_lock)))
