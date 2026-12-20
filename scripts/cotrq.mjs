// =====================================================================
//  NIX FIX: Nethtari, Champion of the Raven Queen (CotRQ), 1.8.1, Foundry v14 (dnd5e 6.1, CAT).
//  Only on her CotRQ copy ("Nethtari (CotRQ)"): everything here keys off items the CotRQ installer marked
//  (flags.nix-module.identifier), so the real Nethtari and every other actor are left alone.
//
//  Stage 1, Raven Queen's Spellbook (worn = equipped and attuned):
//   - +2 spell attack, +1 spell save DC: a transferred effect on the book (dnd5e applies it only while worn).
//   - Spell points instead of Pact Magic slots. The points are the book's own uses (5 per pact slot she would
//     have: 15 at Warlock 11-16, 20 at 17+), back on a short or long rest. While worn:
//       * her pact slots read 0 and her 1st-5th level slot rows show how many casts the points pay for at each level
//         (derived data only, dnd5e.preparePactSlots / dnd5e.prepareSpellSlots; nothing is written to her sheet);
//       * casting at level N spends N points (dnd5e.activityConsumption swaps the slot for the book's uses);
//       * a cast that skips the usage window gets the lowest level she can pay for (dnd5e.preUseActivity);
//       * Magical Cunning gives back half her maximum points (rounded up); Vestige Recovery costs 5 points;
//       * clicking a slot pip on the sheet spends or refunds the matching points.
//     Not worn: nothing here runs, her pact slots come back as dnd5e works them out.
//  Stage 2, Knowledge of Past Lives: after a long rest with the book worn (or from the book's
//   "Knowledge of Past Lives" activity), she picks one of five expanded spell lists. The GM's client swaps
//   the spells: from the "DDB Spells" compendium, pact spells, always prepared, CAT's preferred automation applied
//   (Chris's Premades 2 or Gambit's Premades, by CAT's source order). Spells on both lists stay; spells she has
//   from anywhere else are never added or removed; Destiny's Knowledge prepares her own pact Darkness while it lasts.
//   What the swap added is kept on her actor (flags.nix-module.cotrq), by item id (CAT keeps the id when it
//   applies an automation; it does not keep our item flags).
//  API: game.modules.get('nix-module').api.cotrq
// =====================================================================
import {MODULE_ID, TITLE} from './constants.mjs';

export const BOOK = 'rqSpellbook';
export const BOOK_NAME = 'Raven Queen\'s Spellbook';
export const PICKER_FLAG = 'cotrqListPicker';
export const ACTOR_FLAG = 'cotrq';
export const PACK_LABEL = 'DDB Spells';
export const MAX_POINT_LEVEL = 5;
export const RECOVERY_COST = 5;
// 5 points per pact slot: 1 slot at Warlock 1, 2 at 2, 3 at 11, 4 at 17.
export const POINTS_FORMULA = '5 * (1 + min(1, floor(@classes.warlock.levels / 2)) + min(1, floor(@classes.warlock.levels / 11)) + min(1, floor(@classes.warlock.levels / 17)))';
export const pointsFor = warlockLevel => {
    const l = Number(warlockLevel) || 0;
    return 5 * (1 + Math.min(1, Math.floor(l / 2)) + Math.min(1, Math.floor(l / 11)) + Math.min(1, Math.floor(l / 17)));
};

// ---------------------------------------------------------------- the five lists
export const LISTS = {
    ravenQueen: {name: 'Raven Queen', spells: ['False Life', 'Sanctuary', 'Silence', 'Spiritual Weapon', 'Feign Death', 'Speak with Dead',
        'Ice Storm', 'Locate Creature', 'Commune', 'Cone of Cold']},
    willow: {name: 'Willow\'s Knowledge', spells: ['Starry Wisp', 'Cure Wounds', 'Moonbeam', 'Conjure Animals', 'Fount of Moonlight', 'Mass Cure Wounds']},
    liliana: {name: 'Liliana\'s Knowledge', spells: ['Spare the Dying', 'Detect Evil and Good', 'False Life', 'Gentle Repose', 'Ray of Enfeeblement',
        'Revivify', 'Vampiric Touch', 'Blight', 'Death Ward', 'Dispel Evil and Good', 'Raise Dead']},
    destiny: {name: 'Destiny\'s Knowledge', spells: ['Bane', 'Inflict Wounds', 'Darkness', 'Pass Without Trace', 'Hunger of Hadar', 'Nondetection',
        'Greater Invisibility', 'Phantasmal Killer', 'Contagion', 'Creation']},
    lenore: {name: 'Lenore\'s Knowledge', spells: ['Dissonant Whispers', 'Shadow Word: Pain', 'Crown of Madness', 'Mind Spike', 'Summon Undead',
        'Vampiric Touch', 'Evard\'s Black Tentacles', 'Psychic Horror', 'Dominate Person', 'Void Eruption']}
};
export const DEFAULT_LIST = 'ravenQueen';
// Spells of hers (not added by a list) that a list prepares while it is active.
export const PREPARE_OWN = {destiny: ['Darkness']};
export const norm = s => String(s ?? '').toLowerCase().replace(/[\u2018\u2019\u02bc`]/g, '\'').replace(/\s*\((legacy|2014|2024)\)\s*$/, '')
    .replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- small helpers
export const ident = doc => doc?.flags?.[MODULE_ID]?.identifier ?? null;
const items = actor => Array.from(actor?.items ?? []);
export const bookOf = actor => items(actor).find(i => ident(i) === BOOK) ?? null;
export const worn = item => !!item?.system?.equipped && (item.system.attunement !== 'required' || !!item.system.attuned);
const isFeat = (item, id, re) => item?.type === 'feat' && (item.system?.identifier === id || re.test(String(item.name ?? '').trim()));
export const isMagicalCunning = item => isFeat(item, 'magical-cunning', /^magical cunning\b/i);
export const isVestigeRecovery = item => isFeat(item, 'vestige-recovery', /^vestige recovery\b/i);
export const isPearl = item => /^pearl of power\b/i.test(String(item?.name ?? '').trim());
const usesOf = item => {
    const u = item?.system?.uses ?? {};
    const max = Number(u.max) || 0;
    const spent = Math.max(0, Number(u.spent) || 0);
    return {max, spent, left: Math.max(0, Number.isFinite(Number(u.value)) && u.value !== undefined && u.value !== null ? Number(u.value) : max - spent)};
};

// The points while the book is worn, else null (then nothing here changes her casting).
export function pointsState(actor) {
    const book = bookOf(actor);
    if (!book || !worn(book)) return null;
    const {max, spent, left} = usesOf(book);
    return {book, max, spent, left: Math.min(left, max)};
}
// What her 1st-9th level slot rows show: casts the points pay for at each level (none above 5th).
export function slotRows(max, left) {
    const rows = {};
    for (let l = 1; l <= 9; l++) rows[l] = l <= MAX_POINT_LEVEL ? {max: Math.floor(max / l), value: Math.floor(Math.max(0, left) / l)} : {max: 0, value: 0};
    return rows;
}
export const cunningRestore = max => Math.ceil((Number(max) || 0) / 2);
// The book's new uses.spent after spending (+) or regaining (-) points, kept inside 0..max.
export const spentAfter = (state, delta) => Math.min(state.max, Math.max(0, state.spent + delta));
// Lowest level from `from` to 5th that the points pay for, or null.
export function affordableLevel(left, from) {
    for (let l = Math.max(1, from); l <= MAX_POINT_LEVEL; l++) if (left >= l) return l;
    return null;
}

// ---------------------------------------------------------------- item data (installer + tests)
const ART = 'icons/sundries/books/book-embossed-bound-purple.webp';
export const BOOK_TEXT = '<p><em>Legendary wondrous item (requires attunement). Spellcasting focus.</em></p>'
    + '<p>When Nethtari gains the Raven Queen\'s favor, this book replaces her Book of Shadows. While attuned to it, she gains a +2 bonus to spell '
    + 'attack rolls and a +1 bonus to her spell save DC.</p>'
    + '<p><strong>Spell Points.</strong> While attuned, she casts her warlock spells with spell points instead of Pact Magic slots. She has 5 spell points '
    + 'for each Pact Magic slot she would have (15 now, 20 once she would have a fourth slot) and regains all of them when she finishes a Short or Long Rest. '
    + 'Casting a spell of 1st to 5th level costs points equal to the level it is cast at (cast it at a higher level by paying that level\'s cost). '
    + 'Her Mystic Arcanum is unchanged. Magical Cunning restores half her maximum spell points (rounded up), and a Pearl of Power restores 3.</p>'
    + '<p><strong>Knowledge of Past Lives.</strong> Through the book she touches the magical knowledge of her past lives and of the Raven Queen. '
    + 'When she finishes a Long Rest while attuned, she can replace her expanded spell list with one of these: Raven Queen, Willow\'s Knowledge, '
    + 'Liliana\'s Knowledge, Destiny\'s Knowledge or Lenore\'s Knowledge.</p>';
export const BOOK_EFFECT = BOOK_NAME + ': +2 spell attack, +1 spell save DC';
export const bookData = () => ({name: BOOK_NAME, type: 'equipment', img: ART,
    system: {type: {value: 'trinket', baseItem: ''}, rarity: 'legendary', attunement: 'required', attuned: false, equipped: true,
        properties: ['mgc', 'foc'], weight: {value: 3, units: 'lb'}, description: {value: BOOK_TEXT},
        uses: {spent: 0, max: POINTS_FORMULA, recovery: [{period: 'sr', type: 'recoverAll'}]},
        activities: {nixCotrqPastLive: {_id: 'nixCotrqPastLive', type: 'utility', name: 'Knowledge of Past Lives', img: ART,
            activation: {type: 'special', value: null, condition: 'After a Long Rest', override: false},
            consumption: {targets: [], scaling: {allowed: false}, spellSlot: false},
            description: {chatFlavor: 'Choose her expanded spell list (normally after a Long Rest).'},
            flags: {[MODULE_ID]: {[PICKER_FLAG]: true}}}}},
    effects: [{name: BOOK_EFFECT, img: ART, transfer: true, disabled: false,
        system: {changes: [
            // dnd5e 6 moved bonuses.msak.attack / rsak.attack here (common.mjs #BONUS_FIELD_PATHS).
            {key: 'system.rolls.attack.msak.bonus', type: 'add', value: '+2', priority: 20, phase: 'initial'},
            {key: 'system.rolls.attack.rsak.bonus', type: 'add', value: '+2', priority: 20, phase: 'initial'},
            {key: 'system.bonuses.spell.dc', type: 'add', value: '+1', priority: 20, phase: 'initial'}]},
        flags: {[MODULE_ID]: {effect: 'rqBookBonus'}}}],
    flags: {[MODULE_ID]: {identifier: BOOK}, cat: {ignoreItem: true}}});

// Create the book on her, or refresh it (keeps equipped, attuned, points spent and her name / art).
export async function ensureBook(actor) {
    const data = bookData();
    const old = bookOf(actor);
    if (!old) { const [item] = await actor.createEmbeddedDocuments('Item', [data]); return {item, created: true}; }
    const {effects, name, img, ...rest} = data;
    for (const k of ['system.equipped', 'system.attuned', 'system.uses.spent']) foundry.utils.setProperty(rest, k, foundry.utils.getProperty(old, k));
    await old.update(rest);
    const mine = Array.from(old.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.effect === 'rqBookBonus');
    if (mine.length) await old.deleteEmbeddedDocuments('ActiveEffect', mine.map(e => e.id));
    await old.createEmbeddedDocuments('ActiveEffect', effects);
    return {item: old, created: false};
}

// ---------------------------------------------------------------- list swap plan (pure)
// state: {list, added: [itemId], prepared: {itemId: previous prepared value}}
// spells: her spell items [{id, name, prepared, method}]. Returns what to do, nothing done.
export function planSwap(state, spells, toKey) {
    const target = LISTS[toKey];
    if (!target) throw new Error('Unknown list ' + toKey);
    const byId = new Map(spells.map(s => [s.id, s]));
    const added = (state?.added ?? []).filter(id => byId.has(id));
    const addedSet = new Set(added);
    const want = new Set(target.spells.map(norm));
    const keep = added.filter(id => want.has(norm(byId.get(id).name)));
    const remove = added.filter(id => !want.has(norm(byId.get(id).name)));
    const keptNames = new Set(keep.map(id => norm(byId.get(id).name)));
    const own = name => spells.filter(s => !addedSet.has(s.id) && norm(s.name) === norm(name));
    const create = [], skipped = [];
    for (const name of target.spells) {
        const n = norm(name);
        if (keptNames.has(n)) continue;
        if (own(name).length) { skipped.push(name); continue; }
        create.push(name);
    }
    // Her own spells a list prepares (Darkness under Destiny): the pact copy, if it isn't prepared already.
    const prepareNow = {};
    for (const name of PREPARE_OWN[toKey] ?? []) {
        const s = own(name).find(x => x.method === 'pact');
        if (s && Number(s.prepared) !== 2) prepareNow[s.id] = state?.prepared?.[s.id] ?? Number(s.prepared) ?? 0;
    }
    const restore = {};
    for (const [id, was] of Object.entries(state?.prepared ?? {})) if (!(id in prepareNow) && byId.has(id)) restore[id] = was;
    return {to: toKey, keep, remove, create, skipped, prepareNow, restore};
}

// Her starting state: the Raven Queen spells D&D Beyond gave her (pact, always prepared), one per name.
export function seedState(spells) {
    const want = new Set(LISTS[DEFAULT_LIST].spells.map(norm));
    const seen = new Set(), added = [];
    for (const s of spells) {
        const n = norm(s.name);
        if (!want.has(n) || seen.has(n) || s.method !== 'pact' || Number(s.prepared) !== 2) continue;
        seen.add(n); added.push(s.id);
    }
    return {list: DEFAULT_LIST, added, prepared: {}};
}

// A compendium spell copied onto her as a list spell.
export function listSpellData(source, key) {
    const data = foundry.utils.deepClone(source);
    delete data._id; delete data.folder; delete data.sort; delete data.ownership;
    foundry.utils.setProperty(data, 'system.method', 'pact');
    foundry.utils.setProperty(data, 'system.prepared', 2);
    foundry.utils.setProperty(data, 'system.sourceItem', 'class:warlock');
    foundry.utils.setProperty(data, 'flags.' + MODULE_ID + '.expandedList', key);
    return data;
}
// The best compendium entry for a name: the 2024 version first.
export function pickEntry(index, name) {
    const n = norm(name);
    const hits = Array.from(index ?? []).filter(e => norm(e.name) === n && (!e.type || e.type === 'spell'));
    const rules = e => String(e.system?.source?.rules ?? '');
    return hits.find(e => rules(e) === '2024') ?? hits.find(e => !/legacy/i.test(e.name)) ?? hits[0] ?? null;
}

// ---------------------------------------------------------------- Foundry wiring
const isActiveGM = () => !!game.users?.activeGM?.isSelf;
const CHANNEL = 'module.' + MODULE_ID;
const FLAG = 'cotrq';
const waiting = new Map();
const HANDLERS = {
    async applyList({actor, key}) { const a = await fromUuid(actor); return a ? applyList(a, key) : null; },
    async addPoints({actor, amount}) { const a = await fromUuid(actor); return a ? addPoints(a, amount) : null; }
};
export function addGmHandler(name, fn) { HANDLERS[name] = fn; }
export function gm(action, data) {
    if (isActiveGM()) return Promise.resolve(HANDLERS[action](data));
    if (!game.users?.activeGM) { ui.notifications.warn(TITLE + ': a GM must be logged in for this.'); return Promise.resolve(null); }
    const id = foundry.utils.randomID();
    return new Promise(resolve => {
        const timer = setTimeout(() => { waiting.delete(id); resolve(null); }, 60000);
        waiting.set(id, v => { clearTimeout(timer); waiting.delete(id); resolve(v); });
        game.socket.emit(CHANNEL, {nix: FLAG, action, data, id, from: game.user.id});
    });
}
function onSocket(msg) {
    if (msg?.nix !== FLAG) return;
    if (msg.reply) { if (msg.to === game.user.id) waiting.get(msg.id)?.(msg.value); return; }
    if (!isActiveGM() || !HANDLERS[msg.action]) return;
    Promise.resolve(HANDLERS[msg.action](msg.data)).catch(err => { console.error(TITLE + ' | CotRQ ' + msg.action, err); return null; })
        .then(value => game.socket.emit(CHANNEL, {nix: FLAG, reply: true, id: msg.id, to: msg.from, value: value ?? null}));
}

// Spend (+) or regain (-) points on the book. Returns the points left, or null.
export async function addPoints(actor, amount) {
    const st = pointsState(actor);
    if (!st) return null;
    const spent = spentAfter(st, -Number(amount || 0));
    await st.book.update({'system.uses.spent': spent});
    return st.max - spent;
}

// Flattened read / delete of an update key, whichever shape dnd5e left it in.
const readKey = (obj, key) => key in (obj ?? {}) ? obj[key] : foundry.utils.getProperty(obj ?? {}, key);
function dropKey(obj, key) {
    if (!obj) return;
    if (key in obj) { delete obj[key]; return; }
    const parts = key.split('.');
    const parent = foundry.utils.getProperty(obj, parts.slice(0, -1).join('.'));
    if (parent && parts.at(-1) in parent) delete parent[parts.at(-1)];
}
const flatKeys = obj => Object.keys(foundry.utils.flattenObject?.(obj ?? {}) ?? obj ?? {});
function chargeBook(updates, st, delta) {
    const spent = spentAfter(st, delta);
    const row = updates.item.find(u => u._id === st.book.id);
    if (row) row['system.uses.spent'] = spent; else updates.item.push({_id: st.book.id, 'system.uses.spent': spent});
}

// Before consumption: take the pact-slot targets out of Magical Cunning / Vestige Recovery and remember the points.
function preConsume(activity, config) {
    const actor = activity?.actor;
    const st = pointsState(actor);
    if (!st) return;
    const item = activity.item;
    let delta = null;
    if (isMagicalCunning(item)) delta = -cunningRestore(st.max);
    else if (isVestigeRecovery(item)) delta = RECOVERY_COST;
    if (delta === null) return;
    const targets = Array.from(activity.consumption?.targets ?? []);
    const pactIdx = targets.map((t, i) => (t.type === 'attribute' && /^spells\.pact\.value$/.test(t.target)) ? i : -1).filter(i => i >= 0);
    if (!pactIdx.length) return;
    if (config.consume === false) return;
    if (delta > 0 && st.left < delta) {
        ui.notifications.warn(item.name + ': needs ' + delta + ' spell points (' + st.left + ' left).');
        return false;
    }
    if (config.consume === true) config.consume = {action: true, resources: targets.map((t, i) => i), spellSlot: true};
    const res = Array.isArray(config.consume.resources) ? config.consume.resources : targets.map((t, i) => i);
    config.consume.resources = res.filter(i => !pactIdx.includes(i));
    config[MODULE_ID] = {...(config[MODULE_ID] ?? {}), points: delta};
}

// After dnd5e worked out the updates: a slot spent becomes points spent.
function onConsume(activity, config, message, updates) {
    const actor = activity?.actor;
    const st = pointsState(actor);
    if (!st || !updates) return;
    let delta = 0;
    for (const key of flatKeys(updates.actor)) {
        const m = key.match(/^system\.spells\.spell(\d)\.value$/);
        if (!m) continue;
        const level = Number(m[1]);
        const derived = actor.system.spells?.['spell' + level]?.value ?? 0;
        const after = Number(readKey(updates.actor, key));
        dropKey(updates.actor, key);
        delta += Math.max(0, derived - after) * level;
    }
    if (config?.[MODULE_ID]?.points) delta += config[MODULE_ID].points;
    if (!delta) return;
    if (delta > 0 && st.left < delta) {
        ui.notifications.warn(activity.item.name + ': needs ' + delta + ' spell points (' + st.left + ' left).');
        return false;
    }
    chargeBook(updates, st, delta);
}

// A leveled pact spell cast without the window still gets a level the points pay for.
function preUse(activity, config) {
    const actor = activity?.actor;
    const st = pointsState(actor);
    if (!st || !activity.isSpell || !activity.requiresSpellSlot) return;
    const lvl = Number(activity.item.system.level) || 0;
    if (lvl < 1 || lvl > MAX_POINT_LEVEL) return;
    config.spell ??= {};
    const cur = config.spell.slot;
    const m = /^spell(\d)$/.exec(cur ?? '');
    if (m && Number(m[1]) >= lvl && Number(m[1]) <= MAX_POINT_LEVEL) return;
    const level = affordableLevel(st.left, lvl + Math.max(0, Number(config.scaling) || 0)) ?? affordableLevel(st.left, lvl) ?? lvl;
    config.spell.slot = 'spell' + level;
    if (config.scaling !== false) config.scaling = level - lvl;
}

// A slot pip clicked on the sheet: spend / refund the matching points instead.
function preActorUpdate(actor, changes, options, userId) {
    if (userId !== game.user.id) return;
    const st = pointsState(actor);
    if (!st) return;
    let delta = 0;
    for (const key of flatKeys(changes)) {
        const m = key.match(/^system\.spells\.(spell(\d)|pact)\.value$/);
        if (!m) continue;
        const v = Number(readKey(changes, key));
        dropKey(changes, key);
        if (!m[2]) continue;
        const level = Number(m[2]);
        const derived = actor.system.spells?.['spell' + level]?.value ?? 0;
        if (Number.isFinite(v)) delta += (derived - v) * level;
    }
    if (delta) setTimeout(() => st.book.update({'system.uses.spent': spentAfter(pointsState(actor) ?? st, delta)}), 0);
}

function preparePact(spells, actor) {
    if (!pointsState(actor)) return;
    const model = CONFIG.DND5E.spellcasting?.pact;
    const slot = spells.pact ??= {value: 0};
    Object.assign(slot, {type: 'pact', label: model?.label ?? slot.label ?? 'Pact Magic', max: 0, level: 0, value: 0});
    return false;
}
function prepareLeveled(spells, actor) {
    const st = pointsState(actor);
    if (!st) return;
    const model = CONFIG.DND5E.spellcasting?.spell;
    const rows = slotRows(st.max, st.left);
    for (let l = 1; l <= 9; l++) {
        const slot = spells['spell' + l] ??= {value: 0};
        slot.label = model?.getLabel?.({level: l}) ?? slot.label;
        slot.level = l;
        slot.type = 'spell';
        slot.max = rows[l].max;
        slot.value = rows[l].value;
    }
    return false;
}

// ---------------------------------------------------------------- Knowledge of Past Lives
export const stateOf = actor => actor?.flags?.[MODULE_ID]?.[ACTOR_FLAG] ?? {};
export function findPack() {
    const packs = Array.from(game.packs ?? []).filter(p => p.documentName === 'Item');
    return packs.find(p => p.metadata?.label === PACK_LABEL) ?? packs.find(p => /^ddb spells$/i.test(String(p.metadata?.label ?? p.title ?? '').trim()))
        ?? packs.find(p => /ddb.*spells?$/i.test(String(p.metadata?.name ?? ''))) ?? null;
}

let busy = false;
export async function applyList(actor, key) {
    if (!LISTS[key]) return {error: 'unknown list'};
    if (busy) return {error: 'busy'};
    busy = true;
    try {
        const state = stateOf(actor);
        const spells = items(actor).filter(i => i.type === 'spell').map(i => ({id: i.id, name: i.name, prepared: i.system.prepared, method: i.system.method}));
        const plan = planSwap(state, spells, key);
        const report = {list: LISTS[key].name, added: [], kept: plan.keep.map(id => actor.items.get(id)?.name), removed: [], skipped: plan.skipped, missing: [], automation: []};
        if (plan.remove.length) {
            report.removed = plan.remove.map(id => actor.items.get(id)?.name).filter(Boolean);
            await actor.deleteEmbeddedDocuments('Item', plan.remove);
        }
        for (const [id, was] of Object.entries(plan.restore)) await actor.items.get(id)?.update({'system.prepared': Number(was) || 0});
        for (const id of Object.keys(plan.prepareNow)) await actor.items.get(id)?.update({'system.prepared': 2});
        const added = [...plan.keep];
        for (const id of plan.keep) await actor.items.get(id)?.setFlag(MODULE_ID, 'expandedList', key);
        if (plan.create.length) {
            const pack = findPack();
            if (!pack) report.missing.push(...plan.create.map(n => n + ' (no "' + PACK_LABEL + '" compendium)'));
            else {
                const index = await pack.getIndex({fields: ['system.source.rules', 'type']});
                const datas = [];
                for (const name of plan.create) {
                    const entry = pickEntry(index, name);
                    if (!entry) { report.missing.push(name); continue; }
                    const doc = await pack.getDocument(entry._id);
                    if (doc) datas.push(listSpellData(doc.toObject(), key));
                }
                const made = datas.length ? await actor.createEmbeddedDocuments('Item', datas) : [];
                const au = globalThis.cat?.utils?.automationUtils;
                for (const item of made) {
                    added.push(item.id);
                    report.added.push(item.name);
                    if (au?.updateItem) {
                        try { await au.updateItem(item, {massApply: true}); } catch (err) { console.warn(TITLE + ' | CotRQ automation for ' + item.name, err); }
                    }
                    const now = actor.items.get(item.id);
                    if (!now) continue;
                    const upd = {};
                    if (now.system.method !== 'pact') upd['system.method'] = 'pact';
                    if (Number(now.system.prepared) !== 2) upd['system.prepared'] = 2;
                    if (now.flags?.[MODULE_ID]?.expandedList !== key) upd['flags.' + MODULE_ID + '.expandedList'] = key;
                    if (Object.keys(upd).length) await now.update(upd);
                    const src = now.flags?.cat?.automation?.source;
                    report.automation.push(now.name + ': ' + (src ? (game.modules.get(src)?.title ?? src) : 'no automation'));
                }
            }
        }
        await actor.update({['flags.' + MODULE_ID + '.' + ACTOR_FLAG]: {...state, list: key, added, prepared: plan.prepareNow}});
        await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}), whisper: chatWhisper(actor), content: swapMessage(actor, report)});
        return report;
    } finally { busy = false; }
}
const chatWhisper = actor => game.users.filter(u => u.isGM || actor.testUserPermission?.(u, 'OWNER')).map(u => u.id);
export function swapMessage(actor, r) {
    const esc = s => foundry.utils.escapeHTML?.(String(s)) ?? String(s);
    const li = (label, list) => list.length ? '<li>' + label + ': ' + list.map(esc).join(', ') + '</li>' : '';
    return '<b>Knowledge of Past Lives:</b> ' + esc(actor.name) + ' draws on <b>' + esc(r.list) + '</b>.<ul>'
        + li('Added', r.added) + li('Kept', r.kept.filter(Boolean)) + li('Removed', r.removed) + li('Already hers', r.skipped)
        + li('<b>Not found</b>', r.missing) + li('Automation', r.automation) + '</ul>';
}

// The vestige's forms (cotrq-vestige.mjs has the rest; kept here so the one long-rest window can offer them).
export const VESTIGE_FORMS = {celestial: 'Celestial (radiant)', fiend: 'Fiend (fire)', undead: 'Undead (necrotic)'};
export const hasVestige = actor => items(actor).some(i => i.type === 'feat' && (i.system?.identifier === 'vestige-companion' || /^vestige companion\b/i.test(String(i.name ?? '').trim())));
const select = (name, label, entries, cur) => '<div class="form-group"><label>' + label + '</label><div class="form-fields"><select name="' + name + '">'
    + entries.map(([k, l]) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + l + (k === cur ? ' (current)' : '') + '</option>').join('')
    + '</select></div></div>';

// The choice window (on the client that rested or used the activity): spell list (book worn) and / or vestige form.
export async function pickRest(actor, {list = worn(bookOf(actor)), form = hasVestige(actor)} = {}) {
    if (!list && !form) return null;
    const st = stateOf(actor);
    const curList = st.list ?? DEFAULT_LIST, curForm = st.form ?? 'undead';
    const name = foundry.utils.escapeHTML(actor.name);
    let content = '';
    if (list) content += '<p>Which knowledge does ' + name + ' draw on until her next Long Rest?</p>'
        + select('list', 'Expanded spell list', Object.entries(LISTS).map(([k, l]) => [k, l.name]), curList);
    if (form) content += '<p>Her vestige\'s form until her next Long Rest:</p>' + select('form', 'Vestige form', Object.entries(VESTIGE_FORMS), curForm);
    const DialogV2 = foundry.applications.api.DialogV2;
    const picked = await DialogV2.prompt({window: {title: list ? 'Knowledge of Past Lives' : 'Vestige Companion'}, content, rejectClose: false,
        ok: {label: 'Choose', callback: (event, button) => ({list: button.form.elements.list?.value, form: button.form.elements.form?.value})}});
    if (!picked) return null;
    const out = {};
    if (list && picked.list && picked.list !== curList) out.list = await gm('applyList', {actor: actor.uuid, key: picked.list});
    if (form && picked.form && (picked.form !== curForm || !st.vestige)) {
        out.form = await gm('vestigeForm', {her: actor.uuid, form: picked.form});
        if (out.form) await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}),
            content: '<b>Vestige Companion:</b> her vestige takes a ' + VESTIGE_FORMS[picked.form].replace(/ \(.*/, '') + ' form.'});
    }
    return out;
}
export const pickList = actor => pickRest(actor, {list: true, form: false});

let registered = false;
export function registerCotrq() {
    if (registered) return api();
    registered = true;
    const safe = (name, fn) => (...args) => { try { return fn(...args); } catch (err) { console.error(TITLE + ' | CotRQ ' + name, err); } };
    Hooks.on('dnd5e.preparePactSlots', safe('pact slots', preparePact));
    Hooks.on('dnd5e.prepareSpellSlots', safe('slot rows', prepareLeveled));
    Hooks.on('dnd5e.preUseActivity', safe('cast level', preUse));
    Hooks.on('dnd5e.preActivityConsumption', safe('pre consumption', preConsume));
    Hooks.on('dnd5e.activityConsumption', safe('consumption', onConsume));
    Hooks.on('preUpdateActor', safe('slot pips', preActorUpdate));
    Hooks.on('dnd5e.restCompleted', safe('long rest', (actor, result) => {
        if (!result?.longRest || !actor.isOwner) return;
        if (worn(bookOf(actor)) || hasVestige(actor)) pickRest(actor);
    }));
    Hooks.on('dnd5e.postUseActivity', safe('picker', activity => {
        const actor = activity?.actor;
        if (!actor) return;
        if (activity.flags?.[MODULE_ID]?.[PICKER_FLAG] || activity.id === 'nixCotrqPastLive') {
            if (ident(activity.item) !== BOOK) return;
            if (!worn(activity.item)) return ui.notifications.warn(BOOK_NAME + ': attune to the book first.');
            return pickRest(actor, {list: true, form: false});
        }
        if (activity.flags?.[MODULE_ID]?.vestigeAct === 'nixVestForm00001') return pickRest(actor, {list: false, form: true});
    }));
    // Registered at init (her slot rows are prepared before ready); the socket exists from ready.
    if (game.socket) game.socket.on(CHANNEL, onSocket);
    else Hooks.once('ready', () => game.socket?.on(CHANNEL, onSocket));
    return api();
}
export const api = () => ({BOOK, LISTS, pointsState, slotRows, addPoints, applyList, pickList, pickRest, planSwap, seedState, bookData, ensureBook,
    findPack, gm, stateOf, isMagicalCunning, isPearl});
// For dev/cotrq.test.mjs.
export const _internal = {preConsume, onConsume, preUse, preparePact, prepareLeveled, preActorUpdate};
