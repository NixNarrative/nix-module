// Offline check for the Court of Ravenloft v14 installers (copy of v14-offline-check.mjs):
// several actors selected at once (--select "Dracula,Lucian"), CAT stub, Nix Fix API with the
// Illrigger features, and a check of every flags.cat.macros reference (known macro, valid pass).
// usage: node v14-offline-check-court.mjs <installer.js> <export.json>... [--select a,b] [--runs 2] [--quiet] [--pre a.js,b.js]
// --dump <file>: the actors after the last run, as JSON.
// --pre: installers run once first, same selection (e.g. the Illrigger engine before Dracula's boss kit).
import fs from 'node:fs';
import {bareRolls} from './bare-roll.mjs';
 
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const flag = k => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const select = opt('--select', null), runs = Number(opt('--runs', 2)), quiet = flag('--quiet'), pre = (opt('--pre', '') || '').split(',').filter(Boolean), dump = opt('--dump', null);
const [installer, ...exportsList] = args;
 
// ---------------------------------------------------------------- utils
const clone = o => o === undefined ? undefined : structuredClone(o);
const getProperty = (o, p) => String(p).split('.').reduce((x, k) => x?.[k], o);
// 1.7.7: Foundry's own setProperty walk (`k in target`), so a number where an object belongs throws the same
// "Cannot use 'in' operator to search for 'rules' in 1" the live world gives (Valintina v14, 1.7.6).
const setProperty = (o, p, v) => { const ks = String(p).split('.'); const last = ks.pop(); const t = ks.reduce((x, k) => { if (!(k in x) || x[k] === undefined) x[k] = {}; return x[k]; }, o); if (!(last in t) || t[last] !== v) t[last] = v; return true; };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Set) && !(v instanceof Map);
const mergeObject = (a, b) => { const o = isObj(a) ? clone(a) : {}; for (const [k, v] of Object.entries(b ?? {})) {
    if (k.includes('.')) { setProperty(o, k, v); continue; }
    o[k] = isObj(v) && isObj(o[k]) ? mergeObject(o[k], v) : clone(v); } return o; };
let idn = 0; const randomID = () => 'mock' + String(++idn).padStart(12, '0');
class Collection extends Map {
    get contents() { return [...this.values()]; }
    find(f) { return this.contents.find(f); } filter(f) { return this.contents.filter(f); } some(f) { return this.contents.some(f); }
    map(f) { return this.contents.map(f); } reduce(f, i) { return this.contents.reduce(f, i); } forEach(f) { this.contents.forEach(f); }
    getName(n) { return this.find(x => x.name === n); } every(f) { return this.contents.every(f); }
    [Symbol.iterator]() { return this.values(); }
    get length() { return this.size; }
}
const log = {updates: 0, chat: [], warnings: []};
 
// Apply an update object with dotted keys and -= deletions.
function applyUpdate(doc, data) {
    for (const [k, v] of Object.entries(flatten(data))) {
        const parts = k.split('.');
        const last = parts.at(-1);
        if (last.startsWith('-=')) { const parent = parts.length > 1 ? getProperty(doc, parts.slice(0, -1).join('.')) : doc; if (parent) delete parent[last.slice(2)]; continue; }
        setProperty(doc, k, clone(v));
    }
    log.updates++;
}
function flatten(o, pre = '', out = {}) {
    for (const [k, v] of Object.entries(o)) {
        const key = pre ? pre + '.' + k : k;
        if (isObj(v) && !k.startsWith('-=') && Object.keys(v).length) flatten(v, key, out);
        else out[key] = v;
    }
    return out;
}
 
function docMethods(doc, collectionGetter) {
    doc.update = async data => { applyUpdate(doc, data); return doc; };
    doc.setFlag = async (s, k, v) => { doc.flags ??= {}; doc.flags[s] ??= {}; setProperty(doc.flags[s], k, clone(v)); log.updates++; return doc; };
    doc.getFlag = (s, k) => getProperty(doc.flags?.[s], k);
    doc.unsetFlag = async (s, k) => { const ks = k.split('.'); const p = getProperty(doc.flags?.[s], ks.slice(0, -1).join('.')) ?? (ks.length === 1 ? doc.flags?.[s] : null); if (p) delete p[ks.at(-1)]; return doc; };
    doc.delete = async () => { collectionGetter()?.delete(doc.id); return doc; };
    doc.toObject = () => JSON.parse(JSON.stringify(doc, (k, v) => typeof v === 'function' || ['parent', 'actor', 'item'].includes(k) ? undefined : (v instanceof Set ? [...v] : v)));
}
 
function makeEffect(data, parent) {
    const e = clone(data);
    e.id = e._id ??= randomID();
    e.flags ??= {}; e.system ??= {}; e.system.changes ??= e.changes ?? []; delete e.changes;
    e.statuses = new Set(e.statuses ?? []);
    e.duration ??= {};
    Object.defineProperty(e, 'parent', {value: parent, enumerable: false});
    Object.defineProperty(e, 'changes', {get() { log.warnings.push('effect.changes read on ' + e.name); return e.system.changes; }, enumerable: false});
    e.uuid = (parent.uuid ?? 'X') + '.ActiveEffect.' + e.id;
    docMethods(e, () => parent.effects);
    return e;
}
function makeActivity(id, data, item) {
    // Foundry refuses an id that isn't 16 letters/digits (1.7.1's nixVengefulBld0 got through this mock).
    if (!/^[A-Za-z0-9]{16}$/.test(String(id)) || (data?._id && !/^[A-Za-z0-9]{16}$/.test(String(data._id)))) throw new Error('activity [' + (data?._id ?? id) + '] validation errors: _id: must be a valid 16-character alphanumeric ID');
    const a = clone(data);
    a.id = a._id = id;
    a.flags ??= {};
    a.uses ??= {};
    a.consumption ??= {targets: []};
    Object.defineProperty(a, 'item', {value: item, enumerable: false});
    Object.defineProperty(a, 'parent', {value: item, enumerable: false});
    a.uuid = item.uuid + '.Activity.' + id;
    a.update = async upd => { applyUpdate(a, upd); return a; };
    a.use = async () => null;
    a.toObject = () => JSON.parse(JSON.stringify(a, (k, v) => typeof v === 'function' || ['item', 'parent'].includes(k) ? undefined : v));
    return a;
}
function wrapActivities(item) {
    const raw = item.system.activities ?? {};
    const col = new Collection();
    for (const [id, d] of Object.entries(raw)) col.set(id, makeActivity(id, d, item));
    item.system.activities = col;
}
function makeItem(data, actor) {
    const i = clone(data);
    i.id = i._id ??= randomID();
    i.flags ??= {};
    Object.defineProperty(i, 'parent', {value: actor, enumerable: false});
    Object.defineProperty(i, 'actor', {value: actor, enumerable: false});
    i.uuid = actor.uuid + '.Item.' + i.id;
    const effs = new Collection();
    for (const e of i.effects ?? []) { const ef = makeEffect(e, i); effs.set(ef.id, ef); }
    i.effects = effs;
    wrapActivities(i);
    docMethods(i, () => actor.items);
    const baseUpdate = i.update;
    i.update = async data => {
        // activities: handle system.activities.<id>.x and -=id against the collection
        const flat = flatten(data);
        const rest = {};
        for (const [k, v] of Object.entries(flat)) {
            const m = k.match(/^system\.activities\.(-=)?([^.]+)(?:\.(.*))?$/);
            if (!m) { rest[k] = v; continue; }
            if (m[1]) { i.system.activities.delete(m[2]); continue; }
            let a = i.system.activities.get(m[2]);
            if (!a) { a = makeActivity(m[2], {}, i); i.system.activities.set(m[2], a); }
            if (m[3]) setProperty(a, m[3], clone(v)); else Object.assign(a, clone(v));
        }
        return baseUpdate(rest);
    };
    i.createEmbeddedDocuments = async (type, list) => list.map(d => { const ef = makeEffect(d, i); effs.set(ef.id, ef); return ef; });
    i.deleteEmbeddedDocuments = async (type, ids) => ids.forEach(id => effs.delete(id));
    i.createActivity = async (type, data) => { const id = randomID(); i.system.activities.set(id, makeActivity(id, {type, ...clone(data)}, i)); };
    // dnd5e 4+ (v13 and v14): Item5e#deleteActivity = update({system.activities.<id>: _del}).
    i.deleteActivity = async id => { if (i.system.activities.get(id)) await i.update({['system.activities.-=' + id]: null}); return i; };
    i.getRollData = () => ({});
    return i;
}
function makeActor(data) {
    const a = clone(data);
    a.id = a._id ??= randomID();
    a.uuid = 'Actor.' + a.id;
    a.flags ??= {};
    const items = new Collection();
    const effects = new Collection();
    const rawItems = a.items, rawEffects = a.effects;
    a.items = items; a.effects = effects;
    for (const d of rawItems ?? []) { const it = makeItem(d, a); items.set(it.id, it); }
    // Invalid (hidden) items, as Foundry keeps them: export key _invalidItems (test fixtures only).
    const invalid = new Map((a._invalidItems ?? []).map(d => [d._id, {_id: d._id, name: d.name, _source: clone(d)}]));
    delete a._invalidItems;
    Object.defineProperty(items, 'invalidDocumentIds', {get: () => new Set(invalid.keys())});
    items.getInvalid = id => invalid.get(id);
    for (const d of rawEffects ?? []) { const ef = makeEffect(d, a); effects.set(ef.id, ef); }
    Object.defineProperty(a, 'appliedEffects', {get: () => effects.filter(e => !e.disabled)});
    a.statuses = new Set();
    a.classes = Object.fromEntries(items.filter(i => i.type === 'class').map(c => [c.system.identifier, c]));
    a.prototypeToken ??= {};
    a._source = {prototypeToken: clone(a.prototypeToken)};
    a.isToken = false;
    a.hasPlayerOwner = true;
    docMethods(a, () => null);
    a.createEmbeddedDocuments = async (type, list) => {
        if (type === 'Item') return list.map(d => { const it = makeItem(d, a); items.set(it.id, it); return it; });
        return list.map(d => { const ef = makeEffect(d, a); effects.set(ef.id, ef); return ef; });
    };
    a.deleteEmbeddedDocuments = async (type, ids) => ids.forEach(id => { if (type === 'Item' && invalid.has(id)) invalid.delete(id); else (type === 'Item' ? items : effects).delete(id); });
    a.getRollData = () => ({});
    return a;
}
 
// ---------------------------------------------------------------- globals
const actors = new Collection();
for (const f of exportsList) { const ac = makeActor(JSON.parse(fs.readFileSync(f, 'utf8'))); actors.set(ac.id, ac); }
const selectedActors = select ? select.split(',').map(s => { const a = actors.find(a => a.name.toLowerCase().startsWith(s.trim().toLowerCase())); if (!a) throw new Error('no actor ' + s); return a; }) : [];
const settings = {};
const g = globalThis;
// 1.7.7: two Item compendiums, so installers that search compendiums run offline. getIndex projects the fields the way
// Foundry does (setProperty per field, dnd5e adds system.source / system.identifier / system.container to the defaults),
// and one entry carries a number where dnd5e's source object belongs: asking for a path under it throws, as live.
function mockPacks() {
    const DEFAULT_FIELDS = ['name', 'type', 'img', 'system.container', 'system.identifier', 'system.source'];
    const pack = (collection, packageName, packageType, docs) => ({collection, documentName: 'Item', metadata: {packageName, packageType, id: collection},
        async getIndex({fields = []} = {}) {
            return docs.map(d => { const e = {_id: d._id, uuid: 'Compendium.' + collection + '.Item.' + d._id};
                for (const f of new Set([...DEFAULT_FIELDS, ...fields])) setProperty(e, f, clone(getProperty(d, f))); return e; });
        },
        async getDocument(id) { return clone(docs.find(d => d._id === id)) ?? null; }});
    const spell = (id, name, rules) => ({_id: id, name, type: 'spell', img: '', system: {source: {book: '', rules}, identifier: name.toLowerCase().replace(/\s+/g, '-')}});
    return new Collection([
        ['world.odd-items', pack('world.odd-items', 'world', 'world', [{_id: 'oddSource000001', name: 'Blur', type: 'spell', img: '', system: {source: 1}}])],
        ['dnd-players-handbook.spells', pack('dnd-players-handbook.spells', 'dnd-players-handbook', 'module', [spell('phbBlur00000001', 'Blur', '2024'), spell('phbHypnotic0001', 'Hypnotic Pattern', '2024')])]
    ]);
}
// Fields the data models keep as objects (dnd5e 6.1.1 items / activities, Midi 14.7 activity fields, CAT macro lists).
const OBJECT_PATHS = {item: ['system', 'system.source', 'system.description', 'system.uses', 'system.activation', 'system.range', 'system.duration', 'system.target'],
    activity: ['activation', 'range', 'target', 'consumption', 'uses', 'duration', 'damage', 'save', 'attack', 'description', 'regionBehavior', 'regionLight', 'flags'],
    effect: ['duration', 'system', 'flags']};
function shapeProblems(where, d, kind) {
    const out = [];
    for (const p of OBJECT_PATHS[kind] ?? []) {
        const v = getProperty(d, p);
        if (v !== undefined && v !== null && (typeof v !== 'object')) out.push(where + ': ' + p + ' is ' + JSON.stringify(v) + ' (an object belongs there)');
    }
    for (const [type, list] of Object.entries(d?.flags?.cat?.macros ?? {})) {
        if (!Array.isArray(list)) { out.push(where + ': flags.cat.macros.' + type + ' is not a list'); continue; }
        for (const r of list) if (!r || typeof r !== 'object') out.push(where + ': flags.cat.macros.' + type + ' holds ' + JSON.stringify(r) + ' (an object belongs there)');
    }
    const auto = d?.flags?.cat?.automation;
    if (auto !== undefined && auto !== null && typeof auto !== 'object') out.push(where + ': flags.cat.automation is ' + JSON.stringify(auto));
    return out;
}
const expandObject = o => { const out = {}; for (const [k, v] of Object.entries(o ?? {})) setProperty(out, k, isObj(v) ? expandObject(v) : clone(v)); return out; };
g.foundry = {utils: {deepClone: clone, getProperty, setProperty, mergeObject, expandObject, isEmpty: o => !o || !Object.keys(o).length, randomID,
    escapeHTML: s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])), AsyncFunction: Object.getPrototypeOf(async function () {}).constructor},
    applications: {api: {DialogV2: {prompt: async () => null, wait: async () => null, confirm: async () => false}}}};
g.game = {actors, scenes: new Collection(), user: {id: 'gm', isGM: true, character: null}, users: new Collection(),
    settings: {get: (n, k) => settings[n + '.' + k], set: async (n, k, v) => { settings[n + '.' + k] = v; }, settings: new Map()},
    modules: new Collection([['chris-premades', {id: 'chris-premades', active: true, version: '2.1.9', title: 'CPR'}], ['cat', {id: 'cat', active: true, version: '0.1.9', title: 'CAT'}],
        ['midi-qol', {id: 'midi-qol', active: true, version: '14.7.0', title: 'Midi QOL'}], ['dae', {id: 'dae', active: true, version: '14.6.10', title: 'DAE'}]]),
    i18n: {localize: s => s, format: s => s}, system: {id: 'dnd5e', version: '6.1.1'}, release: {generation: 14}, combat: null, packs: mockPacks()};
g.CONST = {ACTIVE_EFFECT_CHANGE_TYPES: {ADD: 'add', OVERRIDE: 'override', UPGRADE: 'upgrade', CUSTOM: 'custom'}};
g.CONFIG = {Canvas: {darknessAnimations: {}}, DND5E: {senses: {devilsSight: 'Devil\'s Sight'}}, Dice: {fulfillment: {methods: {}}}};
g.ChatMessage = {create: async d => { log.chat.push(d.content); return d; }, getSpeaker: () => ({}), getWhisperRecipients: () => []};
g.ui = {notifications: {info: m => log.chat.push('[info] ' + m), warn: m => log.chat.push('[warn] ' + m), error: m => log.chat.push('[error] ' + m)}};
g.Hooks = {on: () => 1, once: () => 1, off: () => {}, callAll: () => {}};
g.fromUuidSync = u => null; g.fromUuid = async u => null;
// 1.8.0: installers that read a macro file from the module: served from this checkout.
foundry.utils.getRoute = p => '/' + String(p).replace(/^\/+/, '');
g.fetch = async url => {
    const rel = String(url).replace(/[?#].*$/, '').replace(/^\/?modules\/nix-module\//, '');
    const file = new URL('../' + rel, import.meta.url);
    if (!fs.existsSync(file)) return {ok: false, status: 404, text: async () => ''};
    const body = fs.readFileSync(file, 'utf8');
    return {ok: true, status: 200, text: async () => body};
};
g.MidiQOL = {};
// World actors created by an installer (summon templates) join the mock world.
g.Actor = {create: async d => { const a = makeActor(d); actors.set(a.id, a); return a; }};
g.Folder = {create: async d => ({id: randomID(), ...d})};
game.folders = new Collection();
g.Roll = class { constructor(f) { this.formula = f; } async evaluate({maximize} = {}) { const m = String(this.formula).match(/(\d+)d(\d+)\s*(?:\+\s*(\d+))?/); this.total = m ? (maximize ? +m[1] * +m[2] : +m[1]) + (+m[3] || 0) : Number(this.formula) || 0; return this; } };
// 1.7.9: the Nix Fix roll tool (scripts/roll-tool.mjs) and CAT's manualRoll query, as globals the macros call.
g.nixRolls = async (specs, o = {}) => { const out = []; for (const sp of specs) out.push(await new g.Roll(typeof sp === 'string' ? sp : sp.formula).evaluate()); return out; };
g.nixRoll = async (formula, o = {}) => (await g.nixRolls([formula], o))[0];
CONFIG.queries = {'cat.manualRoll': async () => []};
const tokenFor = a => ({actor: a, document: {...a.prototypeToken, actor: a, name: a.name, uuid: 'Scene.x.Token.' + a.id, detectionModes: a.prototypeToken.detectionModes ?? []}, name: a.name, id: 'tok' + a.id});
const canvasMock = {tokens: {controlled: selectedActors.map(tokenFor), placeables: [], get: () => null}, scene: null, ready: false};
 
// 1.8.0: CAT 0.1.9's dialogUtils answer shapes (scripts/utilities/dialogUtils.mjs): selectTargetDialog returns
// {result, skip} (result: a TokenDocument for type 'one', a list otherwise), never CPR1's [result, skip]; closed = null.
g.cat = {utils: {dialogUtils: {
    selectTargetDialog: async (title, content, targets, {type = 'one', skipDeadAndUnconscious = true} = {}) =>
        ({result: type === 'one' ? targets?.[0] : (type === 'multiple' ? [...(targets ?? [])] : (targets ?? []).map(d => ({document: d, value: 1}))),
            skip: skipDeadAndUnconscious}),
    selectDocumentDialog: async () => null, buttonDialog: async () => false, confirm: async () => false
}}, api: {}};
Math.clamp ??= (n, lo, hi) => Math.min(Math.max(n, lo), hi);
g.Sequencer = {Database: {entryExists: () => false}};
const F = await import(new URL('../scripts/court/illrigger-features.mjs', import.meta.url));
const BR = await import(new URL('../scripts/court/bloodrift.mjs', import.meta.url));
const BOSS = await import(new URL('../scripts/court/boss.mjs', import.meta.url));
const PS = await import(new URL('../scripts/court/petra-spells.mjs', import.meta.url));
// Runtime APIs the installers check for (registering them needs a canvas; the installers only test they exist).
game.modules.set('nix-module', {id: 'nix-module', active: true, api: {illriggerFeatures: F, bloodrift: BR.registerBloodrift(), boss: BOSS.registerBoss(),
    petraSpells: {LAYERS: PS.LAYERS, cpr2Owns: PS.cpr2Owns}, court: {stub: true}, statBlock: {stub: true}, juggernaut: {stub: true},
    illrigger: {stub: true}, dispelMagic: {stub: true}, sunlight: {stub: true}, vampireWeakness: {stub: true}}});
// ---------------------------------------------------------------- run
const code = fs.readFileSync(installer, 'utf8');
const AsyncFn = g.foundry.utils.AsyncFunction;
try { new AsyncFn('canvas', code); } catch (e) { console.log('INSTALLER SYNTAX ERROR', e.message); process.exit(1); }
for (const p of pre) { log.chat = []; await new AsyncFn('canvas', fs.readFileSync(p, 'utf8'))(canvasMock); if (!quiet) console.log('pre-ran', p); }
// 1.7.9: macro texts already on the exports before this installer ran (the bare-roll check counts only what it wrote).
const macrosBefore = new Set();
for (const [, d] of docs()) for (const m of d.flags?.cat?.embeddedMacros ?? []) for (const x of m.macros ?? []) macrosBefore.add(x.macro);
const staleBare = new Set(), stalePicker = new Set();
const counts = [];
let threw = 0;
for (let r = 0; r < runs; r++) {
    log.chat = [];
    // 1.7.7: an installer that throws is a problem (it shows as "<title> failed: ..." in the Nix Fix window).
    try { await new AsyncFn('canvas', code)(canvasMock); }
    catch (e) { threw++; console.log('INSTALLER THREW (run ' + (r + 1) + '):', e.message, String(e.stack ?? '').split('\n').slice(1, 4).join(' | ')); }
    counts.push(countMacros());
}
function* docs() {
    for (const a of actors) {
        yield [a.name, a];
        for (const e of a.effects) yield [a.name + ' > ' + e.name, e];
        for (const i of a.items) {
            yield [a.name + ' > ' + i.name, i];
            for (const e of i.effects) yield [a.name + ' > ' + i.name + ' > fx ' + e.name, e];
            for (const ac of i.system.activities) yield [a.name + ' > ' + i.name + ' > act ' + (ac.name || ac.type), ac];
        }
    }
}
function countMacros() { let n = 0; for (const [, d] of docs()) { n += (d.flags?.cat?.embeddedMacros ?? []).length; for (const l of Object.values(d.flags?.cat?.macros ?? {})) n += l.length; } return n; }
 
const SCOPE = ['actor', 'token', 'item', 'scene', 'document', 'workflow', 'ditem', 'targetToken', 'config', 'options', 'roll', 'rolls', 'saveId', 'skillId', 'checkId', 'toolId',
    'result', 'dialog', 'message', 'activity', 'region', 'event', 'combat', 'data', 'updates',
    'activityUtils', 'actorUtils', 'animationUtils', 'automationUtils', 'combatUtils', 'compendiumUtils', 'crosshairUtils', 'dataUtils', 'dialogUtils', 'documentUtils',
    'effectUtils', 'folderUtils', 'genericUtils', 'itemUtils', 'queryUtils', 'regionUtils', 'rollUtils', 'summonUtils', 'tokenUtils', 'uiUtils', 'workflowUtils',
    'constants', 'D20Bonus', 'DamageBonus'];
// Comments are stripped before the helper tests: a header comment naming an old helper is not a use of it.
const stripComments = c => String(c).replace(/(^|[^:\w'"`])\/\/[^\n]*/g, '$1');
// CAT 0.1.9 / Midi 14.7 / dnd5e 6.1 API changes: consumeUsage is gone from the roll helpers, and a damage item's
// damageDetail / rawDamageDetail became calculatedDamages / damages (old names only as a v13 fallback after ??).
const API_0_1_9 = c => {
    const out = [];
    if (/\bconsumeUsage\b/.test(c)) out.push('consumeUsage (dropped in CAT 0.1.9: use consumeResources)');
    if (/\.damageDetail\b/.test(c.replace(/calculatedDamages\s*\?\?\s*[\w.?]*\.damageDetail/g, ''))) out.push('ditem.damageDetail without "calculatedDamages ??" first');
    if (/\.rawDamageDetail\b/.test(c.replace(/\.damages\s*\?\?\s*[\w.?]*\.rawDamageDetail/g, ''))) out.push('ditem.rawDamageDetail without "damages ??" first');
    return out;
};
// 1.8.0: selectTargetDialog's answer is {result, skip}; reading it with [0] (CPR1's [result, skip]) without looking at
// .result picks nothing (Eldritch Blast with 2+ targets, 1.8.0). A helper that takes the whole answer is fine.
function pickerReads(c) {
    const out = [];
    for (const m of c.matchAll(/([A-Za-z_$][\w$]*)\s*=\s*await\s+dialogUtils\.selectTargetDialog\s*\(/g)) {
        const after = c.slice(m.index, m.index + 1500);
        const zero = new RegExp('\\b' + m[1] + '\\s*(\\?\\.)?\\[0\\]').test(after);
        const result = new RegExp('\\b' + m[1] + '\\s*\\??\\.\\s*result\\b').test(after);
        if (zero && !result) out.push('selectTargetDialog answer "' + m[1] + '" read with [0] (CAT 0.1.9 returns {result, skip})');
    }
    if (/\[[^\]=]*\]\s*=\s*await\s+dialogUtils\.selectTargetDialog\b/.test(c)) out.push('selectTargetDialog answer destructured as [result, skip] (CAT 0.1.9 returns {result, skip})');
    return out;
}
const BANNED = [/\btrigger\.(entity|actor|token|config|options|roll|data|saveId|skillId)/, /\bsocketUtils\./, /genericUtils\.(remove|update|setFlag|deleteEmbeddedDocuments)\b/,
    /effectUtils\.createEffect\(/, /combatUtils\.inCombat/, /\bDialogApp\b/, /preventDeath/, /ACTIVE_EFFECT_MODES/, /rollUtils\.remoteRoll/, /activityUtils\.getActivityByIdentifier/,
    /templateUtils\./, /\bchrisPremades\./, /effectUtils\.addDependent/, /dialogUtils\.selectDocumentsDialog/, /tokenUtils\.pushToken/, /workflowUtils\.replaceDamage/, /\bSummons\./];
let bad = threw, total = 0;
const seen = new Set();
// 1.7.7: a number (or string) written where the data model keeps an object.
for (const a of actors) for (const i of a.items) {
    const shape = [...shapeProblems(a.name + ' > ' + i.name, i, 'item'),
        ...i.system.activities.contents.flatMap(ac => shapeProblems(a.name + ' > ' + i.name + ' > act ' + (ac.name || ac.type), ac, 'activity')),
        ...i.effects.contents.flatMap(e => shapeProblems(a.name + ' > ' + i.name + ' > fx ' + e.name, e, 'effect'))];
    for (const s of shape) { console.log('NUMBER WHERE AN OBJECT BELONGS', s); bad++; }
}
for (const a of actors) for (const e of a.effects) for (const s of shapeProblems(a.name + ' > ' + e.name, e, 'effect')) { console.log('NUMBER WHERE AN OBJECT BELONGS', s); bad++; }
for (const [where, d] of docs()) {
    for (const m of d.flags?.cat?.embeddedMacros ?? []) {
        const label = where + ' :: ' + m.name + ' [' + m.event + '/' + m.pass + ']';
        if (!m.name || !m.event || !m.pass || !Array.isArray(m.macros)) { console.log('BAD SHAPE', label); bad++; continue; }
        for (const x of m.macros) {
            total++;
            try { new AsyncFn(...SCOPE, x.macro); } catch (e) { console.log('COMPILE FAIL', label, e.message); bad++; }
            const bare = stripComments(x.macro);
            for (const b of BANNED) if (b.test(bare)) { console.log('V13 HELPER', label, b); bad++; }
            for (const a of API_0_1_9(bare)) { console.log('CAT 0.1.9 API', label, a); bad++; }
            for (const a of pickerReads(bare)) {
                if (macrosBefore.has(x.macro)) { stalePicker.add(label + ': ' + a); continue; }
                console.log('CAT 0.1.9 API', label, a); bad++;
            }
            for (const r of bareRolls(bare)) {
                if (macrosBefore.has(x.macro)) { staleBare.add(label + ': new Roll(' + r.formula + ')'); continue; }
                console.log('BARE ROLL (use nixRoll)', label, 'new Roll(' + r.formula + ')'); bad++;
            }
            if (!/^\s*(\/\/[^\n]*\n\s*)*return await \(/.test(x.macro) && !/\nreturn await \(/.test(x.macro)) { console.log('NOT WRAPPED', label); bad++; }
            if (!quiet && !seen.has(label)) { seen.add(label); console.log('  ok', label, 'p' + x.priority); }
        }
    }
    const old = d.flags?.['chris-premades']?.embeddedMacros;
    // 1.7.6: v13 installers (Chris's Premades 1) are checked too: each embedded macro must compile.
    for (const m of old ?? []) { total++; try { new AsyncFn(...SCOPE, 'trigger', 'socketUtils', m.macro); } catch (e) { console.log('COMPILE FAIL (CPR1)', where + ' :: ' + m.name, e.message); bad++; } }
    if (old?.length && !quiet) console.log('  (old CPR1 macros left)', where, old.map(m => m.name).join(', '));
    const oldAct = d.flags?.['chris-premades']?.embeddedActivityMacros;
    if (oldAct && !quiet) for (const [id, l] of Object.entries(oldAct)) if (l?.length) console.log('  (old CPR1 activity macros left)', where, id, l.map(m => m.name).join(', '));
}
for (const b of BANNED) if (b.test(stripComments(code))) console.log('V13 HELPER in installer body', b);
for (const a of [...API_0_1_9(stripComments(code)), ...pickerReads(stripComments(code))]) console.log('CAT 0.1.9 API in installer body:', a);
// 1.7.9: bare dice rolls in a v14 installer's own code (v13 installers keep theirs).
if (/[\\/]v14[\\/]/.test(installer)) for (const r of bareRolls(stripComments(code))) { console.log('BARE ROLL in installer body (use nixRoll), line ' + r.line + ': new Roll(' + r.formula + ')'); bad++; }
if (stalePicker.size) console.log('\n(info, not counted) old selectTargetDialog reads in macros already on the exports, not written by this installer (re-apply their own installer):\n'
    + [...stalePicker].map(x => '   - ' + x).join('\n'));
if (staleBare.size) console.log('\n(info, not counted) bare rolls in macros already on the exports, not written by this installer (re-apply their own installer):\n'
    + [...staleBare].map(x => '   - ' + x).join('\n'));
console.log('\nmacros per run:', counts.join(' -> '), counts.every(c => c === counts[0]) ? '(stable)' : '(CHANGED: stacking?)');
console.log('compiled', total, 'macros,', bad, 'problems;', log.warnings.length ? [...new Set(log.warnings)].slice(0, 5).join('; ') : 'no v13 effect.changes reads');
console.log('\nCHAT (last run):');
for (const c of log.chat) console.log(' ', String(c).replace(/<li>/g, '\n   - ').replace(/<br\s*\/?>/g, '\n   ').replace(/<[^>]+>/g, '').slice(0, 3000));
 
// ---- function-macro references
const PREFIX = {roll: ['activity', 'item', 'actor', 'target', 'scene', 'nearby'], save: ['actor', 'scene', 'nearby'], combat: ['actor', 'scene', 'nearby'], effect: ['']};   // CAT 0.1.11 effectPasses are unprefixed
const ROLLPASS = ['preTargeting','preItemRoll','targeting','preambleComplete','attackRollConfig','attackRoll','attackRollBonuses','attackRollMissedBonuses','optionalBonusAttack','attackRollComplete','savesComplete','damageRoll','optionalBonusDamage','damageRollBonuses','damageRollComplete','damage','damageBonuses','damageFlatReductions','damagePercentReductions','damageComplete','rollFinished','onHit','cleanup'];
const SAVEPASS = ['situational','context','bonus','optionalBonus','post','targetSituational'];
const COMBATPASS = ['preInitiative','turnEnd','everyTurn','turnStart','combatStart','combatEnd'];
const EFFECTPASS = ['created', 'deleted', 'updated', 'preCreated', 'preDeleted', 'preUpdated', 'doCreated', 'doDeleted'];
const PASSES = {roll: ROLLPASS, save: SAVEPASS, combat: COMBATPASS, effect: EFFECTPASS};
let refBad = 0, refs = 0;
for (const [id, m] of Object.entries(F.MACROS)) for (const [type, list] of Object.entries(m)) for (const x of list) {
    const pre = PREFIX[type].find(p => x.pass.startsWith(p));
    const rest = pre !== undefined ? x.pass.slice(pre.length) : null;
    if (pre === undefined || !PASSES[type].includes(rest[0].toLowerCase() + rest.slice(1))) { console.log('BAD PASS', id, type, x.pass); refBad++; }
    if (typeof x.macro !== 'function') { console.log('NO FN', id, x.pass); refBad++; }
}
for (const [where, d] of docs()) for (const [type, list] of Object.entries(d.flags?.cat?.macros ?? {})) for (const r of list) {
    if (r.source !== 'nix-module') continue;
    refs++;
    const m = F.MACROS[r.identifier];
    if (!m?.[type]) { console.log('REF TO UNKNOWN', where, type, r.identifier); refBad++; continue; }
    const isAct = where.includes(' > act ');
    const isEff = / > fx |^[^>]+ > [^>]+$/.test(where) && d.documentName !== 'Item' && !d.system?.activities;
    for (const x of m[type]) if (x.pass.startsWith('activity') && !isAct) { console.log('ACTIVITY PASS ON NON-ACTIVITY', where, r.identifier); refBad++; }
    if (!quiet) console.log('  ref', where, '->', type, r.identifier);
}
console.log('\nfunction-macro refs:', refs, '| problems:', refBad);
if (dump) fs.writeFileSync(dump, JSON.stringify(actors.contents.map(a => ({...a, items: a.items.contents.map(i => ({...i, effects: i.effects.contents, system: {...i.system, activities: Object.fromEntries(i.system.activities.contents.map(x => [x.id, x]))}})), effects: a.effects.contents})), (k, v) => v instanceof Set ? [...v] : v, 1));
