"""Import the pinned CMS079 Free Market slice; preserve all pre-existing source rows."""
from pathlib import Path
import argparse, hashlib, json, shutil, sys, tempfile

ROOT = Path(__file__).resolve().parents[2]
PINS = {'Map':'9e0d2a0fcecac2c99ee3cb15b03c41b5617d7d0637b55fb132f0eeed27155f69',
        'Npc':'19562193d7cb93213110f4a54cc62568ec536251e8b7d546bd3915b3a009df65',
        'String':'76aa28a540296c91633f097c9429caa2f16e0f7d0a8d9d0f449192ec51abc510'}
MAP_ID = '910000000'
ADOPTION = 'stand only, missing delay 180ms; TV uses existing m87 media/banner; no interactions'
def sha(data): return hashlib.sha256(data).hexdigest()
def save(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')

def verify_sources(wz_root):
    for name,expected in PINS.items():
        with (wz_root/(name+'.wz')).open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==expected,name

def read_source(wz_root, wzpy, npc_root, source_file):
    """Read the Free Market life rows and the NPC `stand` frames from the pinned WZ.

    Writes one original-size RGBA PNG per stand frame below `npc_root` and the
    reviewed source record to `source_file`. Reads no content tree, so the
    from-source generator and the historical import share exactly this code.
    """
    wzpy=Path(wzpy).resolve();sys.path.insert(0,str(wzpy))
    from wzpy import WzFile,WzUolProperty,WzCanvasProperty
    from wzpy.canvas import decode_canvas
    from PIL import Image
    import io
    verify_sources(wz_root)
    files={k:WzFile.open(str(wz_root/(k+'.wz')),region='EMS') for k in PINS}
    def raw(n):
        if n is None:return None
        if isinstance(n,WzUolProperty):return {'uol':n.value}
        c=n.children()
        return {x.name:raw(x) for x in c} if c else list(n.value) if isinstance(n.value,tuple) else n.value
    try:
        images={k:dict(w.root.walk_images()) for k,w in files.items()};m=images['Map']['Map/Map9/'+MAP_ID+'.img'].parse()
        placements=[{'sourceIndex':n.name,'sourceOrder':i,'fields':raw(n)} for i,n in enumerate(m.get('life').children())]
        assert len(placements)==11 and all(p['fields']['type']=='n' for p in placements)
        npc_names=images['String']['Npc.img'].parse();templates=[]
        for tid in sorted({p['fields']['id'] for p in placements}):
            r=images['Npc'][tid+'.img'].parse();assert not r.get('info/link'),tid
            frames=[]
            for f in r.get('stand').children():
                if not f.name.isdecimal():continue
                node=f;seen=set()
                while isinstance(node,WzUolProperty):
                    assert id(node) not in seen;seen.add(id(node));node=node.parent.get(str(node.value))
                assert isinstance(node,WzCanvasProperty)
                image=decode_canvas(node,region='EMS').convert('RGBA');rgba=image.tobytes();png=io.BytesIO();image.save(png,format='PNG')
                key=f'npc/{tid}/stand/{int(f.name)}';p=Path(npc_root)/(key+'.png');p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(png.getvalue())
                fields=raw(node)
                frames.append({'resource':{'namespace':'resource.Npc','key':key,'contentVersion':'sha256:'+sha(png.getvalue())},'width':node.width,'height':node.height,
                    'origin':fields['origin'],'sourceDelay':fields.get('delay'),'sourcePath':f'Npc.wz:{tid}.img/stand/{f.name}',
                    'resolvedPath':f'{tid}.img/stand/{node.name}','rgbaSha256':sha(rgba)})
            name=npc_names.get(str(int(tid)))
            templates.append({'templateId':tid,'properties':raw(r),'name':raw(name),'stand':frames})
        source={'schemaVersion':1,'mapId':MAP_ID,'sourceWzSha256':PINS,'placements':placements,'templates':templates,
            'sourcePortalCount':len(m.get('portal').children()),'adoption':ADOPTION}
        save(source_file,source)
        return {'mapId':MAP_ID,'sourcePins':PINS,'npcs':len(placements),'templates':len(templates)}
    finally:
        for w in files.values():w.close()

def main():
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('--wz-root',type=Path,required=True);a.add_argument('--converted',type=Path,required=True)
    a.add_argument('--wzpy',type=Path,default=ROOT/'.work/tools/wz-python')
    args=a.parse_args();sys.path.insert(0,str(args.wzpy.resolve()));sys.path.insert(0,str(ROOT/'scripts/wz_fsdb'))
    from wzpy import WzFile
    import import_adventure_field as imp
    dest=ROOT/'content/[FSDB]adventure';stage=Path(tempfile.mkdtemp(prefix='import-',dir=ROOT/'.work/test-hub'))/'content/[FSDB]adventure'
    verify_sources(args.wz_root)
    shutil.copytree(dest,stage);imp.DEST=stage
    ids=ROOT/'.work/test-hub/maps.txt';ids.write_text(MAP_ID+'\n',encoding='utf-8')
    sys.argv=[str(ROOT/'scripts/wz_fsdb/import_adventure_field.py'),'--source',str(args.converted.resolve()),'--maps-file',str(ids),'--keep-existing']
    imp.main()
    changed=[]
    for p in sorted(stage.rglob('*')):
        if not p.is_file():continue
        rel=p.relative_to(stage);target=dest/rel;body=p.read_bytes()
        if target.exists():
            old=target.read_bytes()
            if old==body or p.name.startswith('.'):continue
            assert str(rel).replace('\\','/').startswith(('[group]map.BackFrame/','[group]map.TileFrame/','[group]map.ObjFrame/','[group]map.HelperFrame/')),str(rel)
            before=[json.loads(l) for l in old.decode('utf-8').splitlines() if l.strip()]
            after=[json.loads(l) for l in body.decode('utf-8').splitlines() if l.strip()]
            assert after[:len(before)]==before,str(rel)
        target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(body);changed.append(str(rel).replace('\\','/'))
    result=read_source(args.wz_root,args.wzpy,dest/'[resource]Npc',ROOT/'content/test-hub/free-market-source.json')
    save(ROOT/'.work/test-hub/import.json',{**result,'mapFilesAddedOrExtended':changed})
    print(json.dumps({'mapFiles':len(changed),'npcs':result['npcs'],'templates':result['templates']},ensure_ascii=False))
if __name__=='__main__':main()
