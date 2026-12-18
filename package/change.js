'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const spawnSync = require('child_process').spawnSync;
const specs = require('./targets.json');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const exists = p => fs.existsSync(p);
const read = p => JSON.parse(fs.readFileSync(p,'utf8'));
const id7 = require('./id7');
const supported = Object.keys(specs).concat(id7.keys);
const tracked = [
    'renderer/kit/record.js', 'renderer/kit/fonts/ua.json', 'renderer/kit/uk-words.json',
    'rhmiData/strings/uk_UA.json', 'rhmiData/variantGroups/Common/texts/uk_UA.json'
];

// A manager-owned installation may be edited only through directories controlled
// by the manager or root. Never follow an app-writable path as the manager.
function trusted(st, manager) {
    return (st.uid === manager || st.uid === 0) && (st.mode & 0o022) === 0;
}
function managerTree(root, manager) {
    for (let p = root; ; p = path.dirname(p)) {
        const st = fs.lstatSync(p);
        if (!st.isDirectory() || !trusted(st, manager)) return false;
        if (p === path.dirname(p)) return true;
    }
}
const ownerMode = process.argv[2] === 'worker' && process.argv[6] === 'manager';
function checked(root, relative) {
    let p = root;
    const names = relative.split('/');
    names.forEach((name, i) => {
        p = path.join(p,name);
        let st;
        try { st = fs.lstatSync(p); } catch (error) {
            if (i === names.length-1 && error.code === 'ENOENT') return;
            throw error;
        }
        if (ownerMode && !trusted(st, process.getuid())) throw Error('Unexpected resource permissions: ' + relative);
        if (i === names.length-1 ? !st.isFile() || st.nlink !== 1 : !st.isDirectory()) {
            throw Error('Unsupported file layout: ' + relative);
        }
    });
    return p;
}

function worker(action, root, key, id) {
    const pkg = read(checked(root,'package.json'));
    if (pkg.name !== id) return false;
    if (id7.keys.indexOf(key) >= 0) return id7.apply(action, root, key, checked);
    const journal = checked(root,'.ua-edition.json');
    if (exists(journal)) {
        const saved = read(journal);
        if (saved.version !== pkg.version) return false;
        const original = Buffer.from(saved.record,'base64');
        if (!specs[key] || hash(original) !== specs[key].files[tracked[0]]) {
            throw Error('Original renderer checksum mismatch');
        }
        tracked.forEach(name => {
            const p = checked(root,name);
            if (!exists(p) || !saved.outputs || hash(fs.readFileSync(p)) !== saved.outputs[name]) return;
            if (name === tracked[0]) fs.writeFileSync(p,original);
            else fs.unlinkSync(p);
        });
        if (saved.outputs) fs.unlinkSync(journal);
        if (action === 'remove') return true;
        if (exists(journal)) throw Error('Incomplete previous installation');
    }
    if (action === 'remove' || !key || !specs[key]) return false;
    const fingerprints = specs[key].files;
    if (!Object.keys(fingerprints).every(name => {
        const p = checked(root,name);
        return exists(p) && hash(fs.readFileSync(p)) === fingerprints[name];
    })) return false;
    if (tracked.slice(1).some(name => exists(checked(root,name)))) return false;
    const record = fs.readFileSync(checked(root,tracked[0]));
    const before={version:pkg.version,record:record.toString('base64')};
    fs.writeFileSync(journal,JSON.stringify(before),{flag:'wx'});
    const had=new Set(tracked.filter(name=>exists(checked(root,name))));
    try {
        if (!require('./stage')({id,version:pkg.version,tree:root},specs[key].archive,__dirname)) throw Error('No matching resources');
        before.outputs={};
        tracked.forEach(name=>{before.outputs[name]=hash(fs.readFileSync(checked(root,name)));});
        fs.writeFileSync(journal,JSON.stringify(before));
    } catch (e) {
        fs.writeFileSync(checked(root,tracked[0]),record);
        tracked.forEach(name=>{const p=checked(root,name);if(!had.has(name)&&exists(p))fs.unlinkSync(p);});
        fs.unlinkSync(journal);
        throw e;
    }
    return true;
}

function main(action) {
    const oap = process.env.MGU_DEPLOY_OAP || '/var/opt/public/oap';
    const registry = path.join(oap,'oap_'+Number(process.env.MGU_DEPLOY_MAINAPP_UID || 12201),'data','apps');
    let count=0;
    for (const name of exists(registry) ? fs.readdirSync(registry) : []) {
        if (!/^[a-z0-9_][a-z0-9_-]+\.json$/i.test(name)) continue;
        const id=name.slice(0,-5);
        if (!supported.some(k=>k.indexOf(id+'@')===0)) continue;
        const manager=Number(process.env.MGU_DEPLOY_MAINAPP_UID || 12201);
        const uid=Number(read(path.join(registry,name)).userId);
        if (!Number.isSafeInteger(uid)||uid<1000||uid>65533||uid===manager) continue;
        const source=path.join(oap,'oap_'+uid,'source');
        const options={encoding:'utf8',env:{}};
        let role = 'app';
        if (process.getuid()===0 && process.env.MGU_DEPLOY_FAKE_ROOT!=='1') {
            if (!exists(source)) continue;
            const managed = fs.lstatSync(source).uid === manager && managerTree(source, manager);
            if (managed) role = 'manager';
            Object.assign(options, {uid: managed ? manager : uid, gid: uid});
        }
        const r=spawnSync(process.execPath,[__filename,'worker',action,source,id,role],options);
        if (r.status!==0) throw Error(id+': '+(r.stderr||String(r.error)));
        count+=Number(r.stdout.trim());
    }
    console.log(JSON.stringify({status:(action==='remove'?'Restored: ':'Translated: ')+count}));
}
if (process.argv[2]==='worker'){
    const [action,source,id]=process.argv.slice(3);
    const p=path.join(source,'package.json');
    console.log(exists(p) && worker(action,source,id+'@'+read(p).version,id)?1:0);
} else main(process.argv[2]);
