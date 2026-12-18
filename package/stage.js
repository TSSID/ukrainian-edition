'use strict';
const fs = require('fs');
const path = require('path');
function stage(app, hash, resources) {
    const spec = path.join(resources, 'iterio.json');
    if (!fs.existsSync(spec)) return false;
    const data = JSON.parse(fs.readFileSync(spec, 'utf8'));
    const key = app.id + '@' + app.version + '.tgz';
    if (data.sha256[key] !== hash) return false;
    const kit = path.join(app.tree, 'renderer', 'kit');
    const record = path.join(kit, 'record.js');
    let source = fs.readFileSync(record, 'utf8');
    for (const signature of ['text(str, x, y, size, c, opts) {', 'textWidth(str, size, opts) {']) {
        if (source.split(signature).length !== 2) throw Error('Unexpected renderer layout');
        source = source.replace(signature, signature + '\n        str = ukrainianText(str);');
    }
    source = source.replace("const family = opts.font || 'label';",
        "const family = readableFamily(str, opts.font || 'label');")
        .replace("fonts.get((opts && opts.font) || 'label',", "fonts.get(readableFamily(str, (opts && opts.font) || 'label'),");
    if ((source.match(/readableFamily\(/g) || []).length !== 2) throw Error('Unexpected font selector');
    const write = (file, value) => fs.writeFileSync(file, value, {flag:'wx'});
    for (const sub of ['strings','variantGroups/Common/texts']) {
        const dir = path.join(app.tree,'rhmiData',sub);
        const strings = JSON.parse(fs.readFileSync(path.join(dir,'en_GB.json'),'utf8'));
        Object.keys(strings).forEach(id => {
            if (!data.words[strings[id]]) throw Error('Missing title ' + strings[id]);
            strings[id] = data.words[strings[id]];
        });
        write(path.join(dir,'uk_UA.json'), JSON.stringify(strings));
    }
    write(path.join(kit,'fonts','ua.json'),fs.readFileSync(path.join(resources,'ua.json')));
    write(path.join(kit,'uk-words.json'),JSON.stringify(data.words));
    fs.writeFileSync(record,source + '\n' + fs.readFileSync(path.join(resources,'renderer.js'),'utf8'));
    return true;
}
module.exports = stage;
