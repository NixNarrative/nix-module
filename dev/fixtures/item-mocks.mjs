// 1.8.1: small in-memory actors / items / effects for the homebrew item tests (scripts/nix-items.mjs).
// Updates take dotted keys or nested objects, and system.activities.<id> / system.activities.-=<id> like dnd5e.
const clone = v => v === undefined ? v : structuredClone(v);
const getProperty = (o, k) => k.split('.').reduce((x, p) => x?.[p], o);
const setProperty = (o, k, v) => { const ps = k.split('.'); let x = o; for (const p of ps.slice(0, -1)) x = x[p] ??= {}; x[ps.at(-1)] = v; };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const flatten = (o, pre = '', out = {}) => { for (const [k, v] of Object.entries(o)) { const key = pre ? pre + '.' + k : k;
    if (isObj(v) && Object.keys(v).length && !/\.?activities(\.[^.]+)?$/.test(key) && !k.startsWith('-=')) flatten(v, key, out); else out[key] = v; } return out; };
let n = 0;
const id = () => 'mock' + String(++n).padStart(12, '0');
globalThis.foundry ??= {utils: {deepClone: clone, getProperty, setProperty, hasProperty: (o, k) => getProperty(o, k) !== undefined}};
export const log = {chat: [], warn: []};
globalThis.ChatMessage ??= {create: async d => { log.chat.push(d.content); return d; }, getSpeaker: () => ({})};
globalThis.ui ??= {notifications: {warn: m => log.warn.push(m), info: () => {}}};

class List extends Map {
    find(f) { return [...this.values()].find(f); } filter(f) { return [...this.values()].filter(f); } some(f) { return [...this.values()].some(f); }
    [Symbol.iterator]() { return this.values(); }
}
export function makeEffect(data, parent) {
    const e = {...clone(data), id: data._id ?? id()};
    e.parent = parent;
    e.update = async d => { for (const [k, v] of Object.entries(flatten(d))) setProperty(e, k, clone(v)); return e; };
    return e;
}
function setActivities(item, raw) {
    const col = new List();
    for (const [k, a] of Object.entries(raw ?? {})) col.set(k, Object.assign(clone(a), {id: k, item}));
    item.system.activities = col;
}
export function makeItem(data, actor) {
    const i = {...clone(data), id: data._id ?? id()};
    i.flags ??= {}; i.system ??= {};
    i.actor = actor;
    Object.defineProperty(i, 'documentName', {value: 'Item'});
    const effects = new List();
    for (const e of data.effects ?? []) { const ef = makeEffect(e, i); effects.set(ef.id, ef); }
    i.effects = effects;
    setActivities(i, data.system?.activities);
    i.update = async d => {
        for (const [k, v] of Object.entries(flatten(d))) {
            const m = k.match(/^system\.activities\.(-=)?([^.]+)$/);
            if (m) { if (m[1]) i.system.activities.delete(m[2]); else i.system.activities.set(m[2], Object.assign(clone(v), {id: m[2], item: i})); continue; }
            if (k === 'system.activities') { setActivities(i, v); continue; }
            const deep = k.match(/^system\.activities\.([^.]+)\.(.+)$/);
            if (deep && i.system.activities.get(deep[1])) { setProperty(i.system.activities.get(deep[1]), deep[2], clone(v)); continue; }
            setProperty(i, k, clone(v));
        }
        return i;
    };
    i.createEmbeddedDocuments = async (t, list) => list.map(d => { const ef = makeEffect(d, i); effects.set(ef.id, ef); return ef; });
    i.deleteEmbeddedDocuments = async (t, ids) => ids.forEach(x => effects.delete(x));
    return i;
}
export function makeActor({name = 'Test', classes = [], items = [], effects = [], system = {}, flags = {}} = {}) {
    const a = {documentName: 'Actor', name, id: id(), flags: clone(flags), system: clone(system)};
    a.uuid = 'Actor.' + a.id;
    a.items = new List();
    a.effects = new List();
    for (const d of items) { const it = makeItem(d, a); a.items.set(it.id, it); }
    for (const c of classes) { const it = makeItem({name: c, type: 'class', system: {identifier: c.toLowerCase()}}, a); a.items.set(it.id, it); }
    for (const d of effects) { const ef = makeEffect(d, a); a.effects.set(ef.id, ef); }
    a.classes = Object.fromEntries(a.items.filter(i => i.type === 'class').map(c => [c.system.identifier, c]));
    a.createEmbeddedDocuments = async (t, list) => list.map(d => { const it = makeItem(d, a); a.items.set(it.id, it); return it; });
    a.update = async d => { for (const [k, v] of Object.entries(flatten(d))) setProperty(a, k, clone(v)); return a; };
    return a;
}
