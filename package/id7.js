'use strict';
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const data = JSON.parse(require('zlib').gunzipSync(fs.readFileSync(path.join(__dirname, 'id7.json.gz'))));
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function apply(action, root, key, checked) {
    const spec = data.targets[key];
    if (!spec) return false;
    const journal = checked(root, '.ua-id7.json');
    const active = fs.existsSync(journal);
    const remove = action === 'remove';
    if (!active && remove) return false;
    if (active && fs.readFileSync(journal, 'utf8') !== key) return false;

    const pending = [];
    for (const name of Object.keys(spec)) {
        const file = checked(root, name);
        const [oldHash, newHash, forward, reverse] = spec[name];
        const exists = fs.existsSync(file);
        const bytes = exists ? fs.readFileSync(file) : Buffer.alloc(0);
        const current = exists ? digest(bytes) : null;
        if (current !== oldHash && (!active || current !== newHash)) return false;
        const target = remove ? oldHash : newHash;
        if (current === target) continue;
        const ops = remove ? reverse : forward;
        const next = target === null ? null : Buffer.concat(ops.map(op =>
            Array.isArray(op) ? bytes.slice(op[0], op[1]) : Buffer.from(data.blobs[op], 'base64')));
        if (next !== null && digest(next) !== target) throw Error('Invalid resource delta: ' + name);
        fs.accessSync(path.dirname(file), fs.constants.W_OK);
        pending.push({file, next, mode: exists ? fs.statSync(file).mode & 511 : 420});
    }
    if (!active) fs.writeFileSync(journal, key, {flag:'wx'});
    for (const item of pending) {
        if (item.next === null) { fs.unlinkSync(item.file); continue; }
        const temp = item.file + '.ua-' + crypto.randomBytes(12).toString('hex');
        const fd = fs.openSync(temp, 'wx', item.mode);
        try {
            try { fs.writeFileSync(fd, item.next); fs.fchmodSync(fd, item.mode); }
            finally { fs.closeSync(fd); }
            fs.renameSync(temp, item.file);
        } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
    }
    if (remove) fs.unlinkSync(journal);
    return true;
}
module.exports = {apply, keys: Object.keys(data.targets)};
