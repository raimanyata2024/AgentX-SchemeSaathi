"""Bundle backend/data/schemes/*.json into frontend/src/services/demo/schemes.json for offline demo mode.
Usage (from repo root): python3 frontend/scripts/gen-demo-catalogue.py
"""
import glob, json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
out = []
for f in sorted(glob.glob(os.path.join(ROOT, 'backend/data/schemes/*.json'))):
    d = json.load(open(f))
    slug = os.path.basename(f)[:-5]
    d['id'] = slug
    for i, x in enumerate(d.get('required_documents', [])):
        x['id'] = f"{slug}-doc-{i}"
        x['scheme_id'] = slug
        x['last_verified_at'] = d['last_verified_at']
    out.append(d)
target = os.path.join(ROOT, 'frontend/src/services/demo/schemes.json')
json.dump(out, open(target, 'w'), ensure_ascii=False, separators=(',', ':'))
print(f"wrote {len(out)} schemes to {target}")
