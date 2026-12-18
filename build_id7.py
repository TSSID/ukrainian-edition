"""Build reversible resource deltas from matching stock and translated source trees."""
import base64
import difflib
import gzip
import hashlib
import json
import sys
from pathlib import Path

stock, translated, output = map(Path, sys.argv[1:])
blobs = {}
targets = {}

def digest(data):
    return hashlib.sha256(data).hexdigest()

def blob(data):
    key = digest(data)
    blobs.setdefault(key, base64.b64encode(data).decode())
    return key

def operations(before, after):
    # Line boundaries avoid bundling unchanged sections of program code.
    lines = before.splitlines(True)
    dest = after.splitlines(True)
    matcher = difflib.SequenceMatcher(None, lines, dest, autojunk=False)
    offsets = [0]
    for line in lines:
        offsets.append(offsets[-1] + len(line))
    result = []
    for tag, i, j, k, l in matcher.get_opcodes():
        if tag == 'equal':
            result.append([offsets[i], offsets[j]])
        elif k < l:
            result.append(blob(b''.join(dest[k:l])))
    return result

for directory in sorted(stock.iterdir()):
    a = directory / 'source'
    if not a.is_dir():
        continue
    b = translated / directory.name / 'source'
    pkg = json.loads((a / 'package.json').read_bytes())
    if pkg != json.loads((b / 'package.json').read_bytes()):
        raise ValueError(directory.name)
    changes = {}
    for p in sorted(b.rglob('*')):
        if not p.is_file():
            continue
        name = p.relative_to(b).as_posix()
        q = a / name
        old = q.read_bytes() if q.exists() else b''
        new = p.read_bytes()
        if old == new:
            continue
        if not name.startswith(('javascript/', 'rhmiData/variantGroups/Common/texts/')):
            raise ValueError(name)
        changes[name] = [digest(old) if q.exists() else None, digest(new),
                         operations(old,new), operations(new,old) if q.exists() else []]
    targets[pkg['name']+'@'+pkg['version']] = changes
if 'sys_monitor@1.0.9' not in targets or len(targets) != 16:
    raise ValueError(f'Expected 16 programs, found {len(targets)}')
output.write_bytes(gzip.compress(json.dumps(dict(targets=targets, blobs=blobs),
                                            separators=(',', ':')).encode(), mtime=0))
