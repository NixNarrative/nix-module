// node dev/boons-v14.test.mjs : Interdict Boons on v14 (CAT), 1.8.0 (Nix 2026-12-10 checklist).
//  - Bedevil (Valintina): the burn puts "Bedevil (−X)" on the creature (−prof to its next save, DAE isSave),
//    no item roll (that asked which activity to use and applied nothing); the save removes it (backup).
//  - Hellish Frenzy (Sydmore): start of his turn within 30 ft of a creature carrying his seal, with a seal and
//    the Interdict Boons use left: GM asked; yes spends both and gives him the frenzy (AC +2, speed x2).
//  - Mote of Hell (Valintina): the cast marks its Region + darkness animation; turn start inside 3d6 necrotic,
//    turn end inside Wis save or 3d6 psychic; animation ends with the Region.
import assert from 'node:assert/strict';
const clone = o => o === undefined ? o : JSON.parse(JSON.stringify(o));
const setPath = (o, p, v) => { const ks = p.split('.'); let x = o; for (const k of ks.slice(0, -1)) x = (x[k] ??= {}); x[ks.at(-1)] = v; };
const getPath = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
Set.prototype.first ??= function () { return this.values().next().value; };
const calls = [];
const log = (...a) => calls.push(a);
const hooks = {};
globalThis.Hooks = {on: (n, f) => { (hooks[n] ??= []).push(f); }, callAll: () => {}};
globalThis.foundry = {utils: {deepClone: clone, setProperty: setPath, getProperty: getPath, randomID: () => 'rid' + Math.random(),
    mergeObject: (a, b) => { for (const [k, v] of Object.entries(b)) setPath(a, k, v); return a; },
    expandObject: o => { const out = {}; for (const [k, v] of Object.entries(o)) setPath(out, k, v); return out; },
    hasProperty: (o, p) => getPath(o, p) !== undefined}, applications: {api: {DialogV2: {wait: async () => null}}}};
globalThis.game = {user: {id: 'gm', isGM: true, targets: new Set()}, users: Object.assign([{id: 'gm', isGM: true}], {activeGM: null}), combat: null, socket: {on() {}, emit() {}}};
globalThis.ui = {notifications: {warn: m => log('warn', m), info: m => log('info', m)}};
globalThis.ChatMessage = {create: async d => log('chat', d.content), getSpeaker: () => ({}), getWhisperRecipients: () => []};
globalThis.MidiQOL = {};
globalThis.Actor = class Actor {};
globalThis.CONFIG = {statusEffects: []};
const sleep = ms => new Promise(r => setTimeout(r, ms));
let uid = 0;
const registry = new Map();
globalThis.fromUuidSync = u => registry.get(u) ?? null;

const coll = list => Object.assign(list, {contents: list, get: id => list.find(x => x.id === id)});
function mkEffect(actor, d) {
    const e = {...clone(d), id: 'e' + (++uid), documentName: 'ActiveEffect', parent: actor};
    e.update = async u => { for (const [k, v] of Object.entries(u)) setPath(e, k, v); return e; };
    e.delete = async () => { const i = actor.effects.indexOf(e); if (i >= 0) actor.effects.splice(i, 1); };
    e.toObject = () => clone(e);
    actor.effects.push(e);
    return e;
}
function mkItem(actor, data, acts = []) {
    const it = {documentName: 'Item', id: 'i' + (++uid), img: '', flags: {}, ...clone(data), actor, effects: coll([])};
    Object.defineProperty(it, 'uuid', {get() { return actor.uuid + '.Item.' + it.id; }});
    it.system.activities = coll(acts.map(a => ({...a, item: it})));
    if (it.system.uses) it.system.uses = {...it.system.uses, get value() { return Number(this.max) - (this.spent ?? 0); }};
    it.update = async u => { for (const [k, v] of Object.entries(u)) setPath(it, k, v); return it; };
    registry.set(it.uuid, it);
    actor.items.push(it);
    return it;
}
const tokens = [];
function mkActor(name, {flags = {}, disp = -1, x = 0} = {}) {
    const a = Object.assign(new Actor(), {documentName: 'Actor', id: 'a' + (++uid), name, type: 'character', flags, statuses: new Set(), effects: coll([]), items: [],
        isOwner: true, system: {details: {level: 13}, attributes: {hp: {value: 90, max: 90, temp: 0}, prof: 5}, scale: {illrigger: {'baleful-interdict-damage': {number: 3, faces: 6}}}}});
    a.uuid = 'Actor.' + a.id;
    a.items.get = iid => a.items.find(i => i.id === iid);
    a.createEmbeddedDocuments = async (t, list) => list.map(d => { const e = mkEffect(a, d); log('createEffect', name, d.name); for (const f of hooks.createActiveEffect ?? []) f(e); return e; });
    a.deleteEmbeddedDocuments = async (t, ids) => { for (const id of ids) { const i = a.effects.findIndex(e => e.id === id); if (i >= 0) a.effects.splice(i, 1); } log('deleteEffects', name, ids.length); };
    a.update = async u => { for (const [k, v] of Object.entries(u)) setPath(a, k, v); };
    const tok = {id: 't' + a.id, actor: a, x, document: {name, disposition: disp, uuid: 'Tok.' + a.id}};
    tok.document.object = tok;
    a.token = {object: tok};
    tokens.push(tok);
    registry.set(a.uuid, a);
    registry.set(tok.document.uuid, tok.document);
    return a;
}
globalThis.canvas = {tokens: {get placeables() { return tokens; }, get: id => tokens.find(t => t.id === id)}};

// ---- CAT (v14): no chrisPremades.utils
let answer = () => false;
let failSaves = true;
const anims = [];
globalThis.Sequence = class { constructor() { this.o = {}; } effect() { return this; } file(f) { this.o.file = f; return this; } atLocation(l) { this.o.at = l; return this; }
    size(z) { this.o.size = z; return this; } belowTokens() { return this; } persist() { return this; } name(n) { this.o.name = n; return this; } play() { anims.push(this.o); } };
globalThis.Sequencer = {EffectManager: {endEffects: ({name}) => log('endAnim', name)}};
globalThis.cat = {utils: {
    workflowUtils: {
        syntheticItemDataRoll: async (data, owner, toks) => {
            const act = Object.values(data.system?.activities ?? {})[0] ?? {};
            if (act.type === 'save') { log('save', data.name, act.save.ability[0], act.save.dc.formula, toks.map(t => t.document.name).join()); return {failedSaves: new Set(failSaves ? toks : [])}; }
            if (act.type === 'damage') log('damage', data.name, act.damage.parts[0].custom.formula, act.damage.parts[0].types[0], toks.map(t => t.document.name).join());
            return {damageTotal: 12};
        },
        syntheticItemRoll: async (item) => { log('itemRoll', item.name); return {}; },
        syntheticActivityRoll: async (act) => { log('actRoll', act.name); return {}; },
        isAttackType: () => false, applyDamage: async () => {}, getDamageTypes: () => new Set()
    },
    tokenUtils: {getDistance: (a, b) => Math.abs((a.object ?? a).x - (b.object ?? b).x)},
    actorUtils: {hasUsedReaction: () => false, setReactionUsed: async () => {}, typeOrRace: () => 'humanoid'},
    dialogUtils: {buttonDialog: async (title, content, buttons) => { log('ask', title, content); return answer(title, buttons); }},
    effectUtils: {}, genericUtils: {}, rollUtils: {}, itemUtils: {}, socketUtils: {}
}};

const E = await import(new URL('../scripts/court/illrigger.mjs', import.meta.url));
const S = await import(new URL('../scripts/court/illrigger-spells.mjs', import.meta.url));
E.registerIllrigger();
S.registerIllriggerSpells();
const all = async (n, ...args) => { for (const f of hooks[n] ?? []) await f(...args); };

const cfg = {range: 30, classId: 'illrigger', damageScale: 'baleful-interdict-damage'};
const seal = owner => ({name: 'Baleful Interdict: ' + owner.name, transfer: false, flags: {'nix-module': {seal: {owner: owner.uuid}}, 'chris-premades': {info: {identifier: 'balefulInterdictEffect'}}}});

// ======================================================= Bedevil (Valintina)
{
    const val = mkActor('Valintina', {flags: {'nix-module': {illrigger: cfg}}});
    mkItem(val, {name: 'Baleful Interdict', type: 'feat', system: {uses: {max: '6', spent: 0}}, flags: {'chris-premades': {info: {identifier: 'balefulInterdict'}}}});
    const pool = mkItem(val, {name: 'Interdict Boons', type: 'feat', system: {uses: {max: '1', spent: 0}}});
    // D&D Beyond's copy with three activities (the popup).
    mkItem(val, {name: 'Interdict Boons: Bedevil', type: 'feat', system: {}}, [{id: 'a1', name: 'Dis\'s Onslaught (Passive)'}, {id: 'a2', name: 'Bedevil'}, {id: 'a3', name: 'Conflagrant Channel'}]);
    const quez = mkActor('Quez', {disp: 1, x: 10});
    mkEffect(quez, seal(val));
    const d = E.bedevilData(val, null);
    assert.equal(d.name, 'Bedevil (−5)');
    assert.deepEqual(d.system.changes, [{key: 'system.bonuses.abilities.save', type: 'add', value: '-5', priority: 20}], 'v14 change: −prof to saves');
    assert.deepEqual(d.flags.dae.specialDuration, ['isSave']);
    calls.length = 0;
    await E.executeRow({owner: val, token: quez.token.object, n: 1, type: 'fire', boons: {bedevil: true}});
    assert.ok(!calls.some(c => c[0] === 'itemRoll'), 'no item roll (no activity popup)');
    const bev = quez.effects.find(e => e.flags?.['nix-module']?.bedevil);
    assert.ok(bev, 'Bedevil on Quez');
    assert.equal(pool.system.uses.spent, 1, 'Interdict Boons use spent');
    assert.ok(calls.some(c => c[0] === 'chat' && /Bedevil:<\/b> Quez has −5/.test(c[1])));
    // Again: replaced, not stacked.
    pool.system.uses.spent = 0;
    mkEffect(quez, seal(val));
    await E.executeRow({owner: val, token: quez.token.object, n: 1, type: 'fire', boons: {bedevil: true}});
    assert.equal(quez.effects.filter(e => e.flags?.['nix-module']?.bedevil).length, 1, 'one Bedevil at a time');
    // Its next save removes it.
    await all('dnd5e.rollSavingThrow', [{total: 9}], {ability: 'wis', subject: quez});
    await sleep(300);
    assert.equal(quez.effects.filter(e => e.flags?.['nix-module']?.bedevil).length, 0, 'removed after the save');
    // A save by someone without it: nothing.
    await all('dnd5e.rollSavingThrow', [{total: 9}], {ability: 'wis', subject: val});
}

// ======================================================= Hellish Frenzy (Sydmore)
{
    const syd = mkActor('Sydmore', {flags: {'nix-module': {illrigger: cfg}}, x: 0});
    const bi = mkItem(syd, {name: 'Baleful Interdict', type: 'feat', system: {uses: {max: '6', spent: 0}}, flags: {'chris-premades': {info: {identifier: 'balefulInterdict'}}}});
    const pool = mkItem(syd, {name: 'Interdict Boons', type: 'feat', system: {uses: {max: '1', spent: 0}}});
    const hf = mkItem(syd, {name: 'Interdict Boons: Hellish Frenzy', type: 'feat', system: {}}, [{id: 'hf1', name: 'Hellish Frenzy', flags: {'nix-module': {hellishFrenzy: true}}}]);
    const far = mkActor('Far', {disp: 1, x: 40});
    const near = mkActor('Near', {disp: 1, x: 25});
    mkEffect(far, seal(syd));
    const combat = {id: 'c1', started: true, round: 1, turn: 0, previous: {}, combatants: {get: () => null}};
    game.combat = combat;
    const startTurn = async () => { combat.combatant = {actor: syd, tokenId: syd.token.object.id}; combat.turn++; await all('updateCombat', combat, {turn: combat.turn}); };
    calls.length = 0;
    // 1) Sealed creature only 40 ft away: not offered.
    answer = () => 'yes';
    await startTurn();
    assert.ok(!calls.some(c => c[0] === 'ask'), 'no seal within 30 ft: no offer');
    // 2) Seal on a creature 25 ft away: offered; No -> nothing.
    mkEffect(near, seal(syd));
    answer = () => false;
    await startTurn();
    assert.ok(calls.some(c => c[0] === 'ask' && /Hellish Frenzy/.test(c[1]) && /Near/.test(c[2])), 'offered');
    assert.equal(bi.system.uses.spent, 0); assert.equal(pool.system.uses.spent, 0);
    assert.ok(!syd.effects.some(e => /hellish frenzy/i.test(e.name)));
    // 3) Yes: a seal and the boon use spent, the frenzy on him (AC +2, speed x2), tagged to end at his next turn.
    answer = () => 'yes';
    calls.length = 0;
    await startTurn();
    assert.equal(bi.system.uses.spent, 1, 'a seal expended');
    assert.equal(pool.system.uses.spent, 1, 'Interdict Boons use spent');
    const fr = syd.effects.find(e => /hellish frenzy/i.test(e.name));
    assert.ok(fr, 'frenzy on him');
    assert.deepEqual(fr.system.changes.map(c => [c.key, c.type, c.value]),
        [['system.attributes.ac.bonus', 'add', '+2'], ['system.attributes.movement.multiplier', 'multiply', '2']]);
    assert.equal(fr.origin, hf.uuid);
    await sleep(10);
    assert.ok(fr.flags['nix-module']?.frenzy, 'tagged by the turn-start ending');
    // 4) His next turn: the frenzy ends; boon use left at 0 (per turn, not reset in this mock) -> not offered again.
    calls.length = 0;
    await startTurn();
    assert.ok(!syd.effects.some(e => /hellish frenzy/i.test(e.name)), 'ended at the start of his next turn');
    assert.ok(!calls.some(c => c[0] === 'ask'), 'no Interdict Boons use left: no offer');
    // 5) Boon use back, no seals left in his pool: not offered.
    pool.system.uses.spent = 0; bi.system.uses.spent = 6;
    await startTurn();
    assert.ok(!calls.some(c => c[0] === 'ask'), 'no seal left: no offer');
    // 6) Not his turn's actor: nothing.
    bi.system.uses.spent = 0;
    combat.combatant = {actor: near, tokenId: near.token.object.id}; combat.turn++;
    await all('updateCombat', combat, {turn: combat.turn});
    assert.ok(!calls.some(c => c[0] === 'ask'), 'only at his own turn');
    // Data from the item's own effect (the installer's) when it is there.
    hf.effects.push({flags: {'nix-module': {hellishFrenzyEffect: true}}, toObject: () => ({_id: 'x', name: 'Hellish Frenzy', system: {changes: [{key: 'k', type: 'add', value: '1'}]}, transfer: true})});
    const d = S.frenzyEffectData(syd, hf);
    assert.equal(d._id, undefined); assert.equal(d.transfer, false); assert.equal(d.origin, hf.uuid); assert.equal(d.system.changes[0].key, 'k');
}
// ======================================================= Mote of Hell (Valintina)
{
    const val = mkActor('Valintina M', {flags: {'nix-module': {illrigger: cfg}}});
    const inside = mkActor('Inside', {disp: 1, x: 10}), outside = mkActor('Outside', {disp: 1, x: 90});
    const region = {id: 'reg1', uuid: 'Scene.s.Region.reg1', flags: {}, shapes: [{type: 'circle', x: 500, y: 400, radius: 300}],
        tokens: new Set([inside.token.object.document]), update: async u => { for (const [k, v] of Object.entries(u)) setPath(region, k, v); }};
    registry.set(region.uuid, region);
    canvas.scene = {regions: [region]};
    calls.length = 0;
    await all('midi-qol.premades.postRollFinished', {actor: val, item: {img: 'm.webp', uuid: 'I.mote'}, activity: {flags: {'nix-module': {court: 'moteOfHell'}}, save: {dc: {value: 18}}}, templateUuid: region.uuid});
    assert.deepEqual(region.flags['nix-module'].mote, {owner: val.uuid, item: 'I.mote', dc: 18, img: 'm.webp'}, 'region marked');
    assert.equal(anims.at(-1).name, 'nixMoteOfHell-reg1'); assert.deepEqual(anims.at(-1).at, {x: 500, y: 400}); assert.deepEqual(anims.at(-1).size, {width: 600, height: 600});
    assert.ok(!calls.some(c => c[0] === 'damage'), 'no damage on the cast');
    const combat = {id: 'c2', started: true, round: 1, turn: 0, previous: {}, combatants: {get: id => id}};
    game.combat = combat;
    const turn = async (prevActor, curActor) => { combat.previous = {combatantId: prevActor ? {actor: prevActor} : null}; combat.combatant = {actor: curActor, tokenId: curActor.token.object.id}; combat.turn++; await all('updateCombat', combat, {turn: combat.turn}); };
    // Inside starts its turn: 3d6 necrotic.
    calls.length = 0;
    await turn(null, inside);
    assert.deepEqual(calls.filter(c => c[0] === 'damage'), [['damage', 'Mote of Hell (turn start)', '3d6', 'necrotic', 'Inside']]);
    // Inside ends its turn (failed save): 3d6 psychic. Outside starts: nothing.
    calls.length = 0; failSaves = true;
    await turn(inside, outside);
    assert.deepEqual(calls.filter(c => c[0] === 'save'), [['save', 'Mote of Hell (turn end)', 'wis', '18', 'Inside']]);
    assert.deepEqual(calls.filter(c => c[0] === 'damage'), [['damage', 'Mote of Hell (turn end)', '3d6', 'psychic', 'Inside']]);
    // Outside ends its turn: no save; inside starts again; then ends with a success: no psychic.
    calls.length = 0;
    await turn(outside, inside);
    assert.ok(!calls.some(c => c[0] === 'save'), 'outside: no save');
    calls.length = 0; failSaves = false;
    await turn(inside, outside);
    assert.equal(calls.filter(c => c[0] === 'save').length, 1);
    assert.ok(!calls.some(c => c[0] === 'damage'), 'saved: no psychic');
    // The area goes (concentration): the animation ends.
    calls.length = 0;
    await all('deleteRegion', region);
    assert.ok(calls.some(c => c[0] === 'endAnim' && c[1] === 'nixMoteOfHell-reg1'));
    canvas.scene = {regions: []};
    calls.length = 0;
    await turn(outside, inside);
    assert.ok(!calls.some(c => c[0] === 'damage'), 'gone: nothing');
}
console.log('boons v14: all passed');
