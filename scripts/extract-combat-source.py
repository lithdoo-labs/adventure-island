"""Reproduce the small, checked-in combat source slice from the accepted local archive.

Normal builds use the checked-in slice, not the 250 MB historical installation.
"""
import base64, hashlib, json
from pathlib import Path
from PIL import Image
import io

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / 'projects/world-travel'
OUT = GAME / 'content/lrss-combat'
PIN = '0e01d7899b1f0e016ae00c40e509090b25803a241fc35a152f5561d933ede8b3'
sha = lambda b: hashlib.sha256(b).hexdigest()

def main():
    raw = (GAME / '.work/m87-dr07/final-v2/staging/installation-bundle.json').read_bytes()
    assert sha(raw) == PIN
    archive = json.loads(raw)
    entries = {(e['namespace'], e['key']): e for e in archive['content']}
    skills = next(json.loads(base64.b64decode(e['body'])) for e in archive['content'] if e['namespace'] == 'struct.AdventureMobSkillPlan')
    audit_raw = (GAME / 'design/references/M8.6-CONTENT-AUDIT.json').read_bytes()
    assert sha(audit_raw) == 'ddf99d00a5f859c4b4d6e922f9d0cafcf33ad5f0281d44e30cbfb2e751c2556a'
    audit = json.loads(audit_raw)
    OUT.mkdir(parents=True, exist_ok=True)
    result = {'formatVersion': 1, 'sourceArchiveSha256': PIN, 'auditSha256': sha(audit_raw), 'templates': {}, 'definitions': {}, 'resources': []}
    for mob_id in ['3000001', '3000002']:
        binding = next(t for t in skills['templates'] if t['templateId'] == mob_id)['bindings'][0]
        rows_raw = (GAME / f'content/[FSDB]adventure/[group]mob.ActionFrame/mob.{mob_id}.jsonl').read_bytes()
        rows = [json.loads(l) for l in rows_raw.decode().splitlines() if l.strip()]
        actions = {a: [r for r in rows if r['action'] == a] for a in ['stand', 'hit1', 'die1', binding['action']]}
        assert all(actions.values())
        body_images = {}
        for frame in [f for frames in actions.values() for f in frames]:
            data = (GAME / f"content/[FSDB]adventure/[resource]Mob/{frame['resource']}.png").read_bytes()
            archived = base64.b64decode(entries['resource.Mob', frame['resource']]['body'])
            assert data == archived
            body_images[frame['resource']] = sha(data)
        result['templates'][mob_id] = {'actions': actions, 'binding': binding, 'sourceRowsSha256': sha(rows_raw.replace(b'\r\n', b'\n')), 'bodyImages': body_images}
        key = f"{binding['skillId']}/{binding['level']}"
        definition = next(d for d in audit['definitions'] if str(d['skillId']) + '/' + str(d['level']) == key)
        result['definitions'][key] = definition
        for canvas in definition['canvases']:
            suffix = canvas['sourcePath'].split('/level/')[1].split('/', 1)[1]
            resource = f'mobSkill/{key}/{suffix}'
            data = base64.b64decode(entries['resource.MobSkill', resource]['body'])
            image = Image.open(io.BytesIO(data)).convert('RGBA')
            assert sha(image.tobytes()) == canvas['rgbaSha256']
            path = resource + '.png'
            target = OUT / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            result['resources'].append({'key': resource, 'path': path, 'sha256': sha(data), 'width': image.width, 'height': image.height})
    data = (json.dumps(result, ensure_ascii=False, indent=2) + '\n').encode()
    (OUT / 'source.json').write_bytes(data)
    (OUT / 'source.sha256').write_text(sha(data) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps({'templates': list(result['templates']), 'definitions': list(result['definitions']), 'images': len(result['resources'])}))

if __name__ == '__main__':
    main()
