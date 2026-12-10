// node dev/burn-order.test.mjs : the Baleful Interdict window with a brawl choice on the same hit (1.8.0,
// Nix 2026-12-10, Sydmore vs Quez on v14).
//  - The window's burn (and its Exsanguinate) runs BEFORE the push / grapple: the grapple's save used to
//    offer Haemal Exchange, which burned the only seal first, and the picked burn then found none.
//  - A slow burn roll (manual dice, other windows) stays "in flight" until it has finished: its damage
//    gets no second Soul's Doom and opens no window, however long it took.
//  - The burn's damage, when the roll doesn't hand back a workflow, comes from the HP it took.
//  - v14: Nix Fix's burn and boon rolls stay on the GM's client (CAT userId), so CAT's reaction timeout
//    can't drop them.
import assert from 'node:assert/strict';
const clone = o => o === undefined ? o : JSON.parse(JSON.stringify(o));
const setPath = (o, p, v) => { const ks = p.split('.'); let x = o; for (const k of ks.slice(0, -1)) x = (x[k] ??= {}); x[ks.at(-1)] = v; };
const calls = [];
const log = (...a) => calls.push(a);
const hooks = {};
globalThis.Hooks = {on: (n, f) => { (hooks[n] ??= []).push(f); }, callAll: () => {}};
globalThis.CONST = {ACTIVE_EFFECT_MODES: {CUSTOM: 0, ADD: 2}};
globalThis.foundry = {utils: {deepClone: clone, setProperty: setPath, mergeObject: (a, b) => { for (const [k, v] of Object.entries(b)) setPath(a, k, v); return a; },
    hasProperty: (o, p) => p.split('.').reduce((x, k) => x?.[k], o) !== undefined}, applications: {api: {}}};
const socketHandlers = [];
globalThis.game = {user: {id: 'gm', isGM: true}, users: {activeGM: null}, combat: null,
    socket: {on: (c, f) => socketHandlers.push(f), emit: (c, m) => log('emit', m)}};
globalThis.ChatMessage = {create: async d => log('chat', d.content), getSpeaker: () => ({})};
globalThis.MidiQOL = {};
let uid = 0;
const registry = new Map();
globalThis.fromUuidSync = u => registry.get(u) ?? null;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const dialogs = [];
let answer = null;
globalThis.foundry.applications.api.DialogV2 = {wait: async cfg => {
    dialogs.push(cfg);
    const a = answer?.(cfg);
    if (a === undefined || a === null) return null;
    const btn = cfg.buttons.find(b => b.action === 'apply');
    const elements = {};
    for (const [k, v] of Object.entries(a)) elements[k] = typeof v === 'boolean' ? {checked: v} : {value: String(v)};
    return btn.callback(null, {form: {elements}});
}};

function mkItem(actor, data) {
    const it = {documentName: 'Item', id: 'i' + (++uid), img: '', ...clone(data), actor, effects: data.effects ?? [],
        get uuid() { return actor.uuid + '.Item.' + this.id; }};
    it.system.uses &&= {...it.system.uses, get value() { return Number(this.max) - (this.spent ?? 0); }};
    it.update = async u => { for (const [k, v] of Object.entries(u)) setPath(it, k, v); return it; };
    it.setFlag = async function (scope, k, v) { setPath(this.flags, scope + '.' + k, v); };
    registry.set(it.uuid, it);
    return it;
}
const tokens = [];
function mkActor(name, {flags = {}, hp = 90, disposition = -1} = {}) {
    const a = {documentName: 'Actor', id: 'a' + (++uid), name, flags, statuses: new Set(), effects: [], items: [],
        system: {traits: {size: 'med'}, attributes: {hp: {value: hp, max: hp, temp: 0}, prof: 5}, scale: {illrigger: {'baleful-interdict-damage': {number: 3, faces: 6}}}}};
    a.uuid = 'Actor.' + a.id;
    a.items.get = id => a.items.find(i => i.id === id);
    a.createEmbeddedDocuments = async (t, list) => list.map(d => { const e = {...clone(d), id: 'e' + (++uid), documentName: 'ActiveEffect'}; a.effects.push(e); return e; });
    a.deleteEmbeddedDocuments = async (t, ids) => { a.effects = a.effects.filter(e => !ids.includes(e.id)); log('deleteEffects', name, ids.length); };
    a.update = async u => { for (const [k, v] of Object.entries(u)) setPath(a, k, v); };
    a.token = {object: {id: 't' + a.id, actor: a, document: {name, disposition, uuid: 'Tok.' + a.id}}};
    tokens.push(a.token.object);
    registry.set(a.uuid, a);
    return a;
}
globalThis.canvas = {tokens: {placeables: tokens, get: id => tokens.find(t => t.id === id)}};
const seal = owner => ({documentName: 'ActiveEffect', name: 'Baleful Interdict: ' + owner.name, flags: {'nix-module': {seal: {owner: owner.uuid}}, 'chris-premades': {info: {identifier: 'balefulInterdictEffect'}}}, transfer: false});

// Damage lands on an actor the way dnd5e reports it (options.dnd5e.hp = before).
let onUpdate = null;
function hurt(actor, n) {
    const before = {...actor.system.attributes.hp};
    actor.system.attributes.hp.value -= n;
    for (const f of hooks.updateActor) f(actor, {system: {attributes: {hp: {value: actor.system.attributes.hp.value}}}}, {dnd5e: {hp: before}});
}

// Chris's Premades 1 shape (the hit flow is the same on both; the CAT adapter is checked at the end).
let burnRoll = async () => ({damageTotal: 18});
globalThis.chrisPremades = {utils: {
    workflowUtils: {
        isAttackType: (wf, t) => ({weaponAttack: wf.item?.type === 'weapon', meleeWeaponAttack: wf.item?.type === 'weapon'})[t] ?? false,
        syntheticItemDataRoll: async (data, owner, targets, o) => { log('burnRoll', data.system.activities.nixBurnActivity0.damage.parts[0].custom.formula, o); return burnRoll(targets[0]); },
        syntheticItemRoll: async (item, targets, opts) => log('boonRoll', item.name, opts),
        syntheticActivityRoll: async (act, targets) => { log('grapple', targets[0].actor.effects.filter(e => /Baleful/.test(e.name)).length); },
        getActionType: wf => wf.activity.actionType,
        bonusDamage: async () => {},
        applyDamage: async (toks, n) => { log('soulsDoom', n); hurt(toks[0].actor, n); }
    },
    tokenUtils: {getDistance: () => 10, pushToken: async () => log('push')},
    actorUtils: {hasUsedReaction: () => false, setReactionUsed: async () => {}, typeOrRace: () => 'humanoid', getSize: () => 2},
    combatUtils: {perTurnCheck: () => true, setTurnCheck: async () => {}},
    activityUtils: {getActivityByIdentifier: () => null},
    rollUtils: {makeCritical: r => r}
}};

const E = await import(new URL('../scripts/court/illrigger.mjs', import.meta.url));
const B = await import(new URL('../scripts/court/brawl.mjs', import.meta.url));
E.registerIllrigger();
B.registerBrawl();
const run = async (key, wf) => { for (const [n, fs] of Object.entries(hooks)) if (n.includes(key)) for (const f of fs) await f(wf); };

// Sydmore (Exsanguinate, Grappler), Valintina beside him, Quez with ONE of his seals.
const syd = mkActor('Sydmore', {disposition: -1, flags: {'nix-module': {brawl: true, illrigger: {range: 30, classId: 'illrigger', damageScale: 'baleful-interdict-damage', exsanguinate: true}}}});
const bi = mkItem(syd, {name: 'Baleful Interdict', type: 'feat', system: {uses: {max: '6', spent: 0}}, flags: {'chris-premades': {info: {identifier: 'balefulInterdict'}}}});
const grappler = mkItem(syd, {name: 'Grappler', type: 'feat', system: {}, flags: {'chris-premades': {}}});
const fist = mkItem(syd, {name: 'Unarmed Strike', type: 'weapon', system: {type: {value: 'simpleM'}, activities: [{name: 'Grapple', type: 'check'}]}, flags: {'chris-premades': {info: {identifier: 'unarmedStrike'}}}});
fist.system.activities.find = fist.system.activities.find.bind(fist.system.activities);
syd.items.push(bi, grappler, fist);
const val = mkActor('Valintina', {disposition: -1});
const quez = mkActor('Quez', {disposition: 1});
quez.effects.push({...seal(syd), id: 'seal1'});
const quezTok = quez.token.object;

// 1. Hit, damage, window: burn 1 + Exsanguinate Valintina + Grapple.
const wf = {id: 'wf1', actor: syd, item: fist, token: syd.token.object, isCritical: false, activity: {type: 'attack', actionType: 'mwak'},
    hitTargets: Object.assign(new Set([quezTok]), {first: () => quezTok}), damageRolls: [{options: {type: 'bludgeoning'}}], d20AttackRoll: 13, workflowOptions: {}};
await run('postAttackRollComplete', wf);
await run('preDamageRollComplete', wf);
answer = cfg => {
    assert.match(cfg.content, /Exsanguinate/);
    assert.match(cfg.content, /Grapple/, 'the brawl choice sits in the same window');
    const radio = /name="(brawl\d*)"/.exec(cfg.content)[1];
    return {'r0.n': 1, 'r0.type': 'necrotic', 'r0.exsanguinate': val.token.object.id, [radio]: 'grapple'};
};
// The burn roll: Quez loses the HP while the roll runs; slow (manual dice) and no workflow back (CAT gave up).
burnRoll = async t => { await sleep(30); hurt(t.actor, 18); await sleep(30); return undefined; };
hurt(quez, 7);
await sleep(700);
assert.equal(dialogs.length, 1, 'one window for the hit');
const burnAt = calls.findIndex(c => c[0] === 'burnRoll');
const grappleAt = calls.findIndex(c => c[0] === 'grapple' || c[0] === 'push');
assert.ok(burnAt >= 0, 'the picked burn ran');
assert.ok(grappleAt < 0 || burnAt < grappleAt, 'burn before the grapple');
const g = calls.find(c => c[0] === 'grapple');
if (g) assert.equal(g[1], 0, 'the grapple (and its Haemal Exchange) comes after the seal is burned');
assert.equal(val.system.attributes.hp.temp, 18, 'Exsanguinate: the burn\'s damage (from the HP it took) as temp HP');
assert.ok(calls.some(c => c[0] === 'chat' && /Exsanguinate/.test(c[1])));
assert.equal(calls.filter(c => c[0] === 'soulsDoom').length, 0, 'no Soul\'s Doom here (none on Quez)');

// 2. In flight: held while the roll runs, released after, then gone after the grace.
{
    const fakeOwner = syd;
    quez.effects.push({...seal(syd), id: 'seal2'});
    let during = -1;
    burnRoll = async t => { await sleep(20); during = E._test.inFlightCount(t.actor); return {damageTotal: 9}; };
    dialogs.length = 0;
    const dealt = await E.executeRow({owner: fakeOwner, token: quezTok, n: 1, type: 'fire', boons: {}});
    assert.equal(dealt, 9);
    assert.equal(during, 1, 'held while the roll runs');
    assert.equal(E._test.inFlightCount(quez), 1, 'kept a moment after the roll (late HP update)');
    hurt(quez, 9);      // the burn's own HP update, late
    await sleep(500);
    assert.equal(dialogs.length, 0, 'the late burn damage opens nothing');
    assert.equal(E._test.inFlightCount(quez), 0, 'used up');
}

// 3. Soul's Doom on the target: added once (in the burn formula), not again when the slow burn lands.
{
    const doom = {documentName: 'ActiveEffect', id: 'doom', name: 'Soul\'s Doom', origin: bi.uuid, flags: {}, disabled: false};
    quez.effects.push(doom, {...seal(syd), id: 'seal3'});
    calls.length = 0; dialogs.length = 0;
    burnRoll = async t => { await sleep(50); hurt(t.actor, 15); return {damageTotal: 15}; };
    await E.executeRow({owner: syd, token: quezTok, n: 1, type: 'necrotic', boons: {}});
    assert.match(calls.find(c => c[0] === 'burnRoll')[1], /^3d6 \+ 5$/, 'Soul\'s Doom in the burn roll');
    await sleep(500);
    assert.equal(calls.filter(c => c[0] === 'soulsDoom').length, 0, 'no second Soul\'s Doom');
    assert.equal(dialogs.length, 0);
    quez.effects = quez.effects.filter(e => e !== doom);
}

// 5. Soul's Doom folded INTO the damage roll (Nix 2026-12-10): "+5" in the roll, no separate line.
{
    const doom = {documentName: 'ActiveEffect', id: 'doom2', name: 'Soul\'s Doom', origin: bi.uuid, flags: {}, disabled: false};
    quez.effects = quez.effects.filter(e => !/Baleful/.test(e.name));
    quez.effects.push(doom);
    const preRoll = cfg => { for (const [n, fs] of Object.entries(hooks)) if (n === 'dnd5e.preRollDamageV2') for (const f of fs) f(cfg); };
    const mkCfg = (targets, {type = 'attack', itemFlags = {}} = {}) => ({
        subject: {type, uuid: 'Act.x', item: {type: 'weapon', flags: itemFlags}, actor: syd},
        workflow: {hitTargets: new Set(targets), targets: new Set(targets)},
        rolls: [{parts: ['1d8', '@mod'], options: {type: 'bludgeoning'}}]});
    calls.length = 0; dialogs.length = 0; answer = () => null;
    // a) Sydmore hits doomed Quez: +5 in the roll, the damage lands, no separate Soul's Doom.
    let cfg = mkCfg([quezTok]);
    preRoll(cfg);
    assert.deepEqual(cfg.rolls[0].parts, ['1d8', '@mod', '5'], 'Soul\'s Doom inside the damage roll');
    assert.equal(cfg.rolls[0].options.nixSoulsDoom, true);
    preRoll(cfg);
    assert.equal(cfg.rolls[0].parts.length, 3, 'added once');
    hurt(quez, 12);
    await sleep(500);
    assert.equal(calls.filter(c => c[0] === 'soulsDoom').length, 0, 'no separate Soul\'s Doom line');
    // b) the next damage that wasn't rolled (an effect, a macro) still gets the separate line.
    hurt(quez, 3);
    await sleep(500);
    assert.deepEqual(calls.filter(c => c[0] === 'soulsDoom'), [['soulsDoom', 5]], 'unrolled damage: separate line');
    // c) mixed targets (Valintina has no Soul's Doom): not folded, Quez gets the separate line.
    calls.length = 0;
    cfg = mkCfg([quezTok, val.token.object], {type: 'save'});
    preRoll(cfg);
    assert.equal(cfg.rolls[0].parts.length, 2, 'mixed targets: not folded');
    hurt(quez, 6);
    await sleep(500);
    assert.equal(calls.filter(c => c[0] === 'soulsDoom').length, 1, 'separate line instead');
    // d) the burn roll carries it in its formula already, and healing never gets it.
    cfg = mkCfg([quezTok], {itemFlags: {'nix-module': {burnRoll: true}}});
    preRoll(cfg);
    assert.equal(cfg.rolls[0].parts.length, 2, 'burn roll left alone');
    cfg = mkCfg([quezTok], {type: 'heal'});
    preRoll(cfg);
    assert.equal(cfg.rolls[0].parts.length, 2, 'healing left alone');
    // e) a player rolls: folded there, the GM told by socket, and the GM skips the line.
    calls.length = 0;
    game.user.isGM = false;
    cfg = mkCfg([quezTok]);
    preRoll(cfg);
    game.user.isGM = true;
    const sent = calls.find(c => c[0] === 'emit')?.[1];
    assert.deepEqual(sent, {nix: 'soulsDoomFolded', uuids: [quez.uuid]});
    assert.ok(!E._test.doomFolded.has(quez.uuid), 'not noted on the player\'s side');
    for (const f of socketHandlers) f(sent);
    assert.ok(E._test.doomFolded.has(quez.uuid), 'the GM noted it');
    hurt(quez, 9);
    await sleep(500);
    assert.equal(calls.filter(c => c[0] === 'soulsDoom').length, 0, 'GM: no separate line for the player\'s folded roll');
    quez.effects = quez.effects.filter(e => e !== doom);
}

// 4. v14 (CAT): the burn roll is asked on this (the GM's) client. v13: no userId passed.
assert.equal(E._test.onThisClient({a: 1}).userId, undefined, 'v13: options unchanged');
{
    const v13 = globalThis.chrisPremades;
    delete globalThis.chrisPremades;
    globalThis.cat = {utils: {}};
    assert.deepEqual(E._test.onThisClient({a: 1}), {a: 1, userId: 'gm'});
    globalThis.chrisPremades = v13;
    delete globalThis.cat;
}
console.log('burn order: all passed');
