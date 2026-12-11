"""Independent PNG readback and lossless background reconstruction; no WZ dependency."""
from pathlib import Path
import hashlib,json
from PIL import Image
root=Path(__file__).resolve().parents[2]
sha=lambda b:hashlib.sha256(b).hexdigest()
source=json.loads((root/'content/test-hub/free-market-source.json').read_text(encoding='utf-8'));frames=0
for t in source['templates']:
    for f in t['stand']:
        path=root/'content/[FSDB]adventure/[resource]Npc'/(f['resource']['key']+'.png')
        assert 'sha256:'+sha(path.read_bytes())==f['resource']['contentVersion']
        image=Image.open(path).convert('RGBA');assert list(image.size)==[f['width'],f['height']]
        assert sha(image.tobytes())==f['rgbaSha256'];frames+=1
layout=json.loads((root/'content/test-hub/back-layout.json').read_text(encoding='utf-8'));base=root/'content/[FSDB]adventure/[resource]Map'
original=Image.open(base/(layout['sourceResource']+'.png')).convert('RGBA');rebuilt=Image.new('RGBA',original.size)
for p in layout['pieces']:
    path=base/(p['resource']+'.png');assert sha(path.read_bytes())==p['sha256']
    image=Image.open(path).convert('RGBA');x,y,w,h=p['sourceRect'];assert image.size==(w,h) and max(w,h)<=2048
    rebuilt.paste(image,(x,y))
assert original.tobytes()==rebuilt.tobytes();assert sha(rebuilt.tobytes())==layout['rgbaSha256']
print(json.dumps({'npcFrames':frames,'backgroundReconstructed':True,'sourceSize':original.size}))
