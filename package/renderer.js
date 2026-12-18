function ukrainianText(value) {
    const text = String(value);
    const words = require('./uk-words.json');
    if (Object.prototype.hasOwnProperty.call(words, text)) return words[text];
    const match = /^(Camera|Clip|Seat|Core|Cylinder|Page|Gear|Trip|Zone|Channel|Icon) (\d+)$/.exec(text);
    if (match && words[match[1]]) return words[match[1]] + ' ' + match[2];
    const rules = [
        [/^Last scan (\d+) min ago$/, 'Остання перевірка $1 хв тому'],
        [/^Last (\d+) min$/, 'Останні $1 хв'],
        [/^Today (\d+:\d+)$/, 'Сьогодні $1'],
        [/^Yesterday (\d+:\d+)$/, 'Учора $1'],
        [/^([+-]?[0-9.,]+) bar$/, '$1 бар'],
        [/^(\d+) rpm$/, '$1 об/хв'],
        [/^(\d+) m ahead$/, 'За $1 м'],
        [/^(\d+) m in front of the car$/, '$1 м перед авто'],
        [/^Moving to M([123]) · tap M\1 to stop$/, 'Рух до M$1 · натисніть M$1 для зупинки'],
        [/^([0-9]+) s · all cameras$/, '$1 с · усі камери'],
        [/^([0-9]+) s · front \+ rear$/, '$1 с · спереду й ззаду'],
        [/^Red zone from (\d+) rpm$/, 'Червона зона від $1 об/хв'],
        [/^([0-9]+) of ([0-9]+)$/, '$1 із $2']
    ];
    for (const rule of rules) if (rule[0].test(text)) return text.replace(rule[0],rule[1]);
    return text;
}

function readableFamily(text, family) {
    if (/^(?:0x)?[0-9A-F]{6}$/i.test(text)) return family;
    if (/[А-Яа-яІіЇїЄєҐґ]/.test(text)) return 'ua';
    if (/[A-Za-z]/.test(text) && /^(?:label|bold|light)$/.test(family)) return 'ua';
    if (/^(?:label|bold|light|num)$/.test(family) && /[0-9]/.test(text)) return "ua";

    return family;
}
