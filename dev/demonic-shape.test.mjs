// 1.8.0: Quez's Demons Rage on v14. Demonic Shape (form list, Wild Shape use, gear, which effects carry over, revert),
// the Rage damage bonus (and no double bonus), and Demonic Gamble only in Demonic Rage.
// The macros are read out of the installer / embedded file themselves and run with a mocked CAT scope.
// usage: node dev/demonic-shape.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
// 1.8.1: the installer macros call nixFast() (registered by Nix Fix at load, scripts/fast-attack.mjs).
import {registerFastAttackGlobal} from '../scripts/fast-attack.mjs';
registerFastAttackGlobal();

const read = f => fs.readFileSync(new URL('../automations/fools-journey/quez/v14/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('install-quez-fixes.js');
const a = SRC.indexOf('const nixDemons14 = function () {'), b = SRC.indexOf('// ---- Great Weapon Master ---', a);
assert.ok(a > 0 && b > a, 'Demons Rage block found in the installer');
const {D, changesOf, rendUpdate, text} = new Function(SRC.slice(a, b) + `
    return {D: nixDemons14(), changesOf: demonicRageChanges, rendUpdate, text: {pre: withDemons(shapePre), post: withDemons(shapePost), revert: withDemons(shapeRevert), expire: withAura(shapeExpire), created: withAura(auraCreated), deleted: withAura(auraDeleted), onForm: withAura(auraOnForm), damage: withDemons(demonsRageDamage), spells: withDemons(demonsRageSpells), conc: 'return await (' + demonsRageConcentration.toString() + ')();'}};`)();
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const run = (code, scope) => new AsyncFn(...Object.keys(scope), code)(...Object.values(scope));

const DR = 'Dhkr8xQhpZbZ9wKJ', RAGE = 'itXokunihN6iXiJX', Q = 'Actor.quez';
class Coll extends Array {
    static get [Symbol.species]() { return Array; }
    get(id) { return this.find(x => x.id === id); }
    get contents() { return [...this]; }
}
const coll = list => Object.assign(new Coll(), list.length ? list : {}, {length: list.length});
let n = 0;
const fx = (name, o = {}) => {
    const e = {id: o.id ?? 'fx' + (++n), name, disabled: false, active: true, flags: {}, system: {origin: {}}, ...o};
    e.toObject = () => { const {toObject, parent, id, active, ...d} = e; return structuredClone({...d, _id: id}); };
    return e;
};
// As Midi / dnd5e 6.1.1 apply them: origin in system.origin (the activity), or in the old origin field.
const demonic = (o = {}) => fx('Demonic Rage', {system: {origin: {activity: Q + '.Item.' + DR + '.Activity.utilityRageclass', item: null}}, ...o});
const strength = (o = {}) => fx('Demonic Strength', {system: {origin: {item: Q + '.Item.' + DR}}, ...o});
const fire = (o = {}) => fx('Demonic Resistance Fire', {origin: Q + '.Item.' + DR, ...o});
const cprRage = () => fx('Rage', {origin: Q + '.Item.' + RAGE + '.ActiveEffect.x', flags: {cat: {identifier: 'rage', macros: {roll: [{source: 'chris-premades', identifier: 'raging', rules: 'all'}]}}}});
const marker = () => fx('Transform: Demons Rage', {origin: Q + '.Item.' + DR, flags: {'midi-qol': {transformedActorUuids: [Q]}}});

// ---- which effects are Demons Rage's, and which one is the rage
{
    assert.ok(D.demonRage([demonic()], DR));
    assert.equal(D.demonRage([cprRage()], DR), null, 'normal Rage is not it, though it is named Rage');
    assert.equal(D.demonRage([fx('Demonic Rage')], DR), null, 'the name alone is not enough');
    assert.equal(D.demonRage([strength(), fire()], DR), null, 'Strength / Resistance are not the rage');
    assert.equal(D.demonRage([marker()], DR), null, 'Midi\'s transform marker is not the rage');
    assert.equal(D.demonRage([demonic({disabled: true})], DR), null);
    assert.ok(D.demonRage([fx('Renamed', {system: {origin: {activity: '.Item.' + DR + '.Activity.utilityRageclass'}}})], DR), 'relative origin, by the rage activity');
    assert.ok(D.demonRage([fx('Rage', {system: {changes: [{key: 'flags.chris-premades.raging'}], origin: {effect: Q + '.Item.' + DR + '.ActiveEffect.ThMOHzshB2077nV6'}}})], DR));
}

// ---- the Demonic Rage effect's changes
{
    const bl = id => ({_id: id, key: 'system.traits.dr.value', type: 'add', value: 'bludgeoning'}), own = {_id: 'o', key: 'system.attributes.ac.bonus', type: 'add', value: '1'};
    const fixed = changesOf([bl('a'), bl('b'), bl('c'), own]);
    assert.deepEqual(fixed.filter(c => c.key === 'system.traits.dr.value').map(c => c.value).sort(), ['bludgeoning', 'piercing', 'slashing']);
    assert.ok(fixed.includes(own), 'his own changes stay');
    assert.equal(fixed.filter(c => /^system\.abilities\.str\.(check|save)\.roll\.mode$/.test(c.key)).length, 2);
    assert.deepEqual(changesOf(fixed), fixed, 're-running changes nothing');
    assert.equal(fixed.filter(c => c.key === 'flags.chris-premades.raging' && c.value === 1).length, 1, 'Branches of the Tree sees the rage');
    const his = {key: 'flags.chris-premades.raging', type: 'override', value: '1'};
    assert.deepEqual(changesOf([his]).filter(c => c.key === his.key), [his], 'already there: not added twice');
    // the flag alone does not count as CPR's Rage: the damage stays ours
    const flagged = demonic({system: {origin: {item: Q + '.Item.' + DR}, changes: fixed}});
    assert.equal(D.cprRage([flagged]), false);
    assert.equal(D.rageBonus({actor: {effects: [flagged], system: {scale: {barbarian: {'rage-damage': {value: 2}}}}}, itemId: DR, ability: 'str', weaponAttack: true, hits: 1}), 2);
}

// ---- Rend (as imported in the world)
{
    const rend = {attack: {flat: true, type: {value: 'melee', classification: ''}, ability: 'none', bonus: '+ @srd5e.userchar.spellAttackRanged'},
        damage: {parts: [{types: ['slashing'], number: 1, denomination: 8, bonus: '@srd5e.userchar.abilities.wis.mod'}]}};
    const u = rendUpdate(rend);
    assert.deepEqual(u, {'attack.ability': 'str', 'attack.flat': false, 'attack.bonus': '', 'attack.type.classification': 'weapon',
        'damage.parts': [{types: ['slashing'], number: 1, denomination: 8, bonus: '@mod'}]});
    const again = {attack: {ability: 'str', flat: false, bonus: '', type: {value: 'melee', classification: 'weapon'}}, damage: {parts: u['damage.parts']}};
    assert.deepEqual(rendUpdate(again), u, 're-running changes nothing');
    assert.equal(rendUpdate({damage: {parts: [{bonus: '3'}]}})['damage.parts'][0].bonus, '3', 'a bonus of his own stays');
}

// ---- Vitality of the Tree and Earth Shatter know a Demonic Rage
{
    const fnOf = name => { const i = SRC.indexOf('const ' + name + ' = async () => {'); return 'return await (' + SRC.slice(SRC.indexOf('async', i), SRC.indexOf('\n};\n', i) + 2) + ')();'; };
    globalThis.ui = {notifications: {warn: () => {}}};
    const r = demonic(), gate = {item: {name: 'Chieftain\'s Fury'}, activity: {name: 'Earth Shatter'}, actor: {effects: [marker(), r]}};
    assert.notEqual(await run(fnOf('shatterGate'), {workflow: gate}), true); assert.equal(gate.nixShatterRage, r.id);
    assert.equal(await run(fnOf('shatterGate'), {workflow: {...gate, actor: {effects: [marker(), strength()]}}}), true, 'not raging: refused');
    const mark = {item: {name: 'Demons Rage'}, actor: {effects: [marker(), r]}};
    await run(fnOf('vitalityMark'), {workflow: mark}); assert.deepEqual(mark.nixRageBefore, [r.id]);
    // a new Demonic Rage starts the Vitality Surge and Life-Giving Force
    const upd = [], started = demonic({update: async d => upd.push(d)});
    const findAnim = () => null;
    globalThis.foundry = {utils: {deepClone: structuredClone}};
    globalThis.ChatMessage = {create: async () => {}, getSpeaker: () => ({})};
    const me = {name: 'Quez', effects: [marker(), started], classes: {barbarian: {system: {levels: 8}}}, system: {attributes: {hp: {temp: 0}}}};
    let temp = 0;
    await run('const findAnim = () => null;\n' + fnOf('vitalityAuto'), {document: {name: 'Vitality', flags: {world: {nixLifeGiving: {turn: 'T', fade: 'F'}}}},
        workflow: {item: {name: 'Demons Rage'}, actor: me, nixRageBefore: [], token: {}}, documentUtils: {update: async (d, u) => { temp = u['system.attributes.hp.temp']; }},
        actorUtils: {}, genericUtils: {sleep: async () => {}}});
    assert.equal(temp, 8); assert.deepEqual(upd[0]['flags.cat.embeddedMacros'].map(m => m.name), ['Life-Giving Force', 'Life-Giving Force: fade']);
}

// ---- which effects carry over
{
    const r = demonic(), s = strength(), f = fire(), bless = fx('Bless', {origin: 'Actor.x.Item.y'});
    const from = [r, s, f, bless, marker(), cprRage(), fx('off', {origin: Q + '.Item.' + DR, disabled: true}),
        fx('Demonic Gamble: 2d6 Fire', {origin: Q + '.Item.' + DR, flags: {cat: {identifier: 'demonicGambleEffect'}}})];
    assert.deepEqual(D.toCarry(from, [], DR), [r, s, f]);
    assert.deepEqual(D.toCarry(from, [demonic({id: r.id}), strength()], DR), [f], 'what dnd5e already brought is not doubled (same id or same name)');
    // back: rage ended on the form -> ends on him; started there -> joins him; never carried -> left alone
    const started = fx('Demonic Resistance Poison', {origin: 'Actor.form.Item.' + DR});
    const back = D.syncBack([r, s, f], [strength({id: s.id}), started], DR, [r.id, s.id]);
    assert.deepEqual(back.remove, [r]); assert.deepEqual(back.add, [started]);
    assert.deepEqual(D.syncBack([r, s], [demonic({id: r.id}), strength({id: s.id})], DR, [r.id, s.id]), {remove: [], add: []}, 'reverting alone ends nothing');
}

// ---- Wild Shape use, form list, gear
const wild = (value, extra = {}) => ({id: 'wild', type: 'feat', name: 'Wild Shape', system: {identifier: 'wild-shape', uses: {value, max: 2, spent: 2 - value}}, flags: {}, ...extra});
{
    const act = {consumption: {targets: [{type: 'itemUses', value: '1', target: 'wild'}]}};
    assert.equal(D.wildShape({items: coll([wild(1)])}, act).ok, true);
    assert.equal(D.wildShape({items: coll([wild(0)])}, act).ok, false);
    assert.equal(D.wildShape({items: coll([wild(1)])}, {consumption: {targets: [{type: 'itemUses', value: '1', target: ''}]}}).item.name, 'Wild Shape', 'found by its identifier too');
    assert.equal(D.wildShape({items: coll([])}, act).item, null);
    const forms = [{id: 'p1', actor: {name: 'Behemoth', img: 'b'}}, {id: 'p2', actor: {name: 'Leviathan', img: 'l'}}];
    assert.deepEqual(D.formRows(forms, 'p2', () => []).map(r => r.options.isChecked), [false, true], 'last form pre-picked');
    assert.deepEqual(D.formRows(forms, 'gone', () => []).map(r => r.options.isChecked), [true, false], 'else the first');
    globalThis.dnd5e = {utils: {formatCR: c => String(c)}};
    const loc = (k, d) => d ? k + d.cr : k;
    const npc = {system: {details: {cr: 5}, attributes: {ac: {value: 15}, movement: {speeds: {walk: 40, swim: '40', fly: '0'}}, senses: {ranges: {darkvision: 60, blindsight: 0}}}}};
    const cfg = {movementTypes: {walk: {label: 'Walk'}, swim: {label: 'Swim'}, fly: {label: 'Fly'}}, senses: {darkvision: {label: 'Darkvision'}, blindsight: {label: 'Blindsight'}}};
    assert.deepEqual(D.tags(npc, loc, cfg).map(t => t.label), ['DND5E.CRLabel5', 'DND5E.AC 15', 'Walk 40', 'Swim 40', 'Darkvision 60']);
    const belt = {id: 'belt', name: 'Belt', type: 'equipment', system: {equipped: true}, flags: {'chris-premades': {wildShape: {wear: true}}}};
    const bag = {id: 'bag', name: 'Bag', type: 'container', system: {equipped: true}, flags: {}};
    const axe = {id: 'axe', name: 'Axe', type: 'weapon', system: {equipped: true}, flags: {'nix-module': {demonicShape: {wear: false}}, 'chris-premades': {wildShape: {wear: true}}}};
    const me = {items: coll([belt, bag, axe, {id: 'x', name: 'X', type: 'weapon', system: {equipped: false}, flags: {}}])};
    assert.deepEqual(D.gear(me).map(i => i.id), ['belt', 'axe'], 'equipped, no containers, sorted as Chris\'s Premades 2 does');
    assert.equal(D.worn(belt), true); assert.equal(D.worn(axe), false, 'his own Demonic Shape choice wins');
    const plan = D.gearPlan(me, {belt: false, axe: true, gone: true});
    assert.deepEqual(plan.keep.map(i => i.id), ['axe']); assert.equal(plan.updates.length, 2);
}

// ---- Rage damage
{
    const quez = (effects, o = {}) => ({effects, appliedEffects: effects, system: {scale: {barbarian: {'rage-damage': {value: 2}}}}, flags: {}, ...o});
    const bonus = (actor, o = {}) => D.rageBonus({actor, itemId: DR, ability: 'str', weaponAttack: true, hits: 1, ...o});
    assert.equal(bonus(quez([demonic()])), 2);
    assert.equal(bonus(quez([demonic()], {system: {scale: {barbarian: {'rage-damage': {value: 3}}}}})), 3, 'read from the scale');
    assert.equal(bonus(quez([])), 0, 'not raging');
    assert.equal(bonus(quez([cprRage()])), 0, 'normal Rage: CPR adds its own');
    assert.equal(bonus(quez([demonic(), cprRage()])), 0, 'both: never twice');
    assert.equal(bonus(quez([demonic()]), {ability: 'dex'}), 0);
    assert.equal(bonus(quez([demonic()]), {weaponAttack: false}), 0);
    assert.equal(bonus(quez([demonic()]), {hits: 0}), 0);
    globalThis.game = {actors: {get: id => id === 'quez' ? quez([]) : null}, user: {id: 'p'}};
    assert.equal(bonus(quez([demonic()], {system: {}, flags: {dnd5e: {originalActor: 'quez'}}})), 2, 'demon form without a class: his own scale');
    class DamageBonus { constructor(doc, o) { this.document = doc; this.o = o; } }
    const wf = actor => ({actor, activity: {ability: 'str'}, hitTargets: {count: 1}});
    const scope = actor => ({document: {id: DR}, workflow: wf(actor), DamageBonus, workflowUtils: {isAttackType: (w, t) => t === 'weaponAttack'}});
    assert.deepEqual((await run(text.damage, scope(quez([demonic()])))).o, {formula: '2', optional: false});
    assert.equal(await run(text.damage, scope(quez([demonic(), cprRage()]))), undefined);
}

// ---- Demonic Shape, run
const notes = [];
globalThis.ui = {notifications: {warn: m => notes.push(m), info: m => notes.push(m)}};
globalThis._loc = k => k;
globalThis.CONFIG = {DND5E: {movementTypes: {}, senses: {}}};
globalThis.CONST = {ACTIVE_EFFECT_SHOW_ICON: {ALWAYS: 2}};
function table({left = 1, answer, polymorphed = false, effects = [demonic(), strength(), fire(), marker()]} = {}) {
    const log = {rolls: [], updates: [], dialogs: 0, created: []};
    const demons = {id: DR, name: 'Demons Rage', type: 'feat', img: 'd', system: {}, flags: {}};
    const belt = {id: 'belt', uuid: Q + '.Item.belt', name: 'Belt', type: 'equipment', img: '', system: {equipped: true, description: {value: ''}}, flags: {}, getRollData: () => ({}), toObject: () => ({_id: 'belt', name: 'Belt', type: 'equipment'})};
    const me = {id: 'quez', uuid: Q, name: 'Quez', isPolymorphed: polymorphed, items: coll([demons, belt, wild(left)]), effects: coll(effects), flags: {}};
    const act = {id: 'shape', name: 'Demonic Shape', img: 'i', actor: me, item: demons, profiles: [{_id: 'p1', uuid: 'Actor.b'}, {_id: 'p2', uuid: 'Actor.l'}],
        consumption: {targets: [{type: 'itemUses', value: '1', target: 'wild'}]}, flags: {'nix-module': {previousShape: 'p2'}, world: {nixDemonicShape: {revert: 'R', expire: 'E'}}}};
    demons.system.activities = coll([act]);
    globalThis.fromUuid = async u => ({name: u, img: '', system: {details: {cr: 1}, attributes: {ac: {value: 10}, movement: {speeds: {}}, senses: {ranges: {}}}}});
    globalThis.fromUuidSync = u => u === belt.uuid ? belt : null;
    globalThis.cat = {applications: {DialogApp: {dialog: async (...args) => { log.dialogs++; log.inputs = args[2]; return answer; }}}};
    const scope = {document: act, config: {}, token: {uuid: 'T'}, uiUtils: {enrichHTML: async s => s},
        workflowUtils: {syntheticActivityRoll: async (x, t, o) => { log.rolls.push(o); }},
        documentUtils: {updateEmbeddedDocuments: async (d, t, u) => log.updates.push(...u), update: async (d, u) => log.updates.push(u),
            createEmbeddedDocuments: async (d, t, list, o) => { log.created.push([t, list, o]); if (t === 'Item') d.items.push(...list.map(i => ({...i, id: i._id}))); },
            deleteDocument: async e => log.updates.push({deleted: e.name})},
        effectUtils: {createEffects: async (d, list, o) => { log.form = list[0]; log.vae = o.vae; return [{uuid: 'Actor.form.ActiveEffect.f'}]; }},
        actorUtils: {getItemByIdentifier: (d, id) => d.items.find(i => i.system?.identifier === id), addFavorites: async () => { log.favorite = true; }}};
    return {log, me, act, demons, belt, scope};
}
{
    const t = table({answer: {buttons: false}});
    assert.equal(await run(text.pre, t.scope), true, 'Cancel stops the use');
    assert.equal(t.log.rolls.length + t.log.updates.length, 0, 'Cancel spends and changes nothing');
    assert.deepEqual(t.log.inputs[0][1].map(r => r.options.isChecked), [false, true]);
    assert.deepEqual(t.log.inputs[1][1].map(r => r.name), ['items.belt']);
}
for (const [o, re] of [[{left: 0}, /no Wild Shape uses left/], [{polymorphed: true}, /already in another form/]]) {
    const t = table(o); notes.length = 0;
    assert.equal(await run(text.pre, t.scope), true);
    assert.match(notes[0], re); assert.equal(t.log.dialogs + t.log.rolls.length, 0);
}
{
    const t = table({answer: {buttons: true, shape: 'p1', items: {belt: true}}});
    assert.equal(await run(text.pre, t.scope), true);
    // 1.8.1: nixFast adds autoFastAttack (scripts/fast-attack.mjs).
    assert.deepEqual(t.log.rolls, [{config: {transform: {profile: 'p1'}}, options: {'nix-module': {demonicShape: true, items: [Q + '.Item.belt']}, workflowOptions: {autoFastAttack: true}}}]);
    assert.equal(await run(text.pre, {...t.scope, config: {midiOptions: t.log.rolls[0].options}}), undefined, 'the real use passes through');
    assert.equal(t.log.dialogs, 1);
    // after the transform: dnd5e brought the rage only
    const natural = (id, flags) => ({id, name: id, flags, system: {activities: [{type: 'attack', attack: {ability: 'str', bonus: ' -2'}}]}});
    const form = {effects: coll([demonic({id: t.me.effects[0].id})]), items: coll([natural('rend', {world: {nixRend: true}}), natural('bite', {})])};
    await run(text.post, {...t.scope, workflow: {actor: t.me, item: t.demons, activity: t.act, transformedActors: [form], workflowOptions: t.log.rolls[0].options}});
    const fxCreated = t.log.created.find(c => c[0] === 'ActiveEffect');
    assert.deepEqual(fxCreated[1].map(e => e.name), ['Demonic Strength', 'Demonic Resistance Fire']);
    assert.ok(t.log.updates.some(u => u['attack.bonus'] === ''), 'Rend: the form\'s lower proficiency is taken back off');
    assert.equal(t.log.updates.filter(u => 'attack.bonus' in u).length, 1, 'only Rend');
    const items = t.log.created.find(c => c[0] === 'Item');
    assert.deepEqual(items[1].map(i => i.name), ['Belt', 'Demonic Shape: Revert']); assert.equal(items[2].keepId, true);
    for (const id of ['nixDemonRevert00', 'nixDemonRevertAc']) assert.match(id, /^[A-Za-z0-9]{16}$/);
    assert.equal(items[1][1].flags.dnd5e.dependentOn, 'Actor.form.ActiveEffect.f');
    assert.equal(t.log.form.flags.cat.embeddedMacros[0].macros[0].macro, 'E');
    assert.equal(t.log.form.flags.world.nixDemonicShape.carried.length, 3, 'the marker is not among them');
    assert.equal(t.log.favorite, true);
    // gear already on the form is not created twice
    const t2 = table(), f2 = {effects: coll([]), items: coll([t2.belt])};
    await run(text.post, {...t2.scope, workflow: {actor: t2.me, item: t2.demons, activity: t2.act, transformedActors: [f2], workflowOptions: {'nix-module': {items: [t2.belt.uuid]}}}});
    assert.deepEqual(t2.log.created.find(c => c[0] === 'Item')[1].map(i => i.name), ['Demonic Shape: Revert']);
}

// ---- no spells / Concentration while raging
{
    const cast = async (effects, type = 'spell', concentration = false) => {
        notes.length = 0;
        const workflow = {actor: {effects, appliedEffects: effects}, item: {type}, activity: {duration: {concentration}}};
        await run(text.spells, {document: {id: DR, name: 'Demons Rage'}, workflow});
        return !!workflow.aborted;
    };
    assert.equal(await cast([demonic()]), true); assert.match(notes[0], /no spells while raging/);
    assert.equal(await cast([demonic()], 'spell', true), true); assert.match(notes[0], /no Concentration while raging/);
    assert.equal(await cast([demonic()], 'weapon'), false, 'only spells');
    assert.equal(await cast([strength(), marker()]), false, 'not raging');
    assert.equal(await cast([demonic(), cprRage()]), false, 'CPR blocks it itself: no second warning');
    const gone = [];
    const start = effects => run(text.conc, {workflow: {item: {name: 'Demons Rage'}, actor: {concentration: {effects: new Set(effects)}}},
        documentUtils: {deleteEmbeddedDocuments: async (d, t, ids) => gone.push(...ids)}});
    await start([]); assert.deepEqual(gone, []);
    await start([fx('Concentrating', {id: 'c1'})]); assert.deepEqual(gone, ['c1']);
}

// ---- revert
async function revert({rageOnForm}) {
    const r = demonic(), s = strength(), mk = marker();
    const own = {id: 'wild', hasLimitedUses: true, type: 'feat', system: {uses: {spent: 1}, activities: coll([])}};
    const cls = {id: 'barb', type: 'class', system: {hd: {spent: 0}, activities: coll([])}};
    const original = {id: 'quez', uuid: Q, effects: coll([r, s, mk]), items: coll([own, cls]), system: {spells: {}}};
    const started = fx('Demonic Resistance Poison', {origin: 'Actor.form.Item.' + DR, active: true});
    const formFx = coll([...(rageOnForm ? [demonic({id: r.id, flags: {world: {nixShatterUsed: true}}})] : []), strength({id: s.id}), started, fx('Demonic Shape', {flags: {cat: {identifier: D.FORM}}})]);
    const form = {uuid: 'Actor.form', isPolymorphed: true, flags: {dnd5e: {transformOptions: {keep: ['spells']}}}, system: {spells: {}}, effects: formFx,
        items: coll([{...own, system: {uses: {spent: 2}, activities: coll([])}}, {...cls, system: {hd: {spent: 4}, activities: coll([])}}]),
        revertOriginalForm: async () => original};
    const log = {ops: [], updates: []};
    await run(text.expire, {document: {parent: form, flags: {world: {nixDemonicShape: {itemId: DR, carried: [r.id, s.id]}}}},
        effectUtils: {getConditions: () => new Set()}, animationUtils: {}, actorUtils: {getFirstToken: () => null},
        documentUtils: {modifyBatch: async ops => log.ops.push(...ops), updateEmbeddedDocuments: async (d, t, u) => log.updates.push(...u), update: async () => {}}});
    return {log, r, s, mk, started};
}
{
    const {log, r, mk, started} = await revert({rageOnForm: true});
    assert.deepEqual(log.ops.find(o => o.action === 'delete').ids, [mk.id], 'reverting does not end the rage (only Midi\'s marker goes)');
    const add = log.ops.find(o => o.action === 'create').data;
    assert.deepEqual(add.map(e => e.name), ['Demonic Resistance Poison'], 'a rage effect started in the form stays with him');
    assert.equal(add[0].origin, Q + '.Item.' + DR); assert.equal(add[0]._id, started.id);
    assert.deepEqual(log.ops.find(o => o.action === 'update').updates, [{_id: 'wild', 'system.uses.spent': 2}, {_id: 'barb', 'system.hd.spent': 4}]);
    assert.deepEqual(log.ops.find(o => o.action === 'update' && o.documentName === 'ActiveEffect').updates, [{_id: r.id, 'flags.world': {nixShatterUsed: true}}], 'Earth Shatter used in the form stays used');
}
{
    const {log, r, mk} = await revert({rageOnForm: false});
    assert.deepEqual(log.ops.find(o => o.action === 'delete').ids, [r.id, mk.id], 'a rage that ended in the form is over');
    assert.deepEqual(log.updates, [{_id: r.id, 'flags.cat.embeddedMacros': []}]);
}
{
    let gone = null;
    await run(text.revert, {workflow: {actor: {effects: [fx('Demonic Shape', {flags: {cat: {identifier: D.FORM}}})]}}, documentUtils: {deleteDocument: async e => { gone = e.name; }}});
    assert.equal(gone, 'Demonic Shape');
}

// ---- Demonic Gamble: only in Demonic Rage
{
    const code = read('demonic-gamble-embedded.js');
    const gamble = async effects => {
        notes.length = 0;
        const me = {name: 'Quez', effects, appliedEffects: effects, system: {attributes: {prof: 4}}, items: [{type: 'class', system: {levels: 8, hd: {spent: 0}}}], getActiveTokens: () => []};
        let asked = false, spent = false;
        globalThis.game = {user: {id: 'p', targets: new Set([{}])}};
        const result = await run(code, {workflow: {actor: me, item: {id: DR, uuid: Q + '.Item.' + DR}, activity: {name: 'Demonic Gamble'}},
            actorUtils: {getEffectByIdentifier: (x, id) => x.effects.find(e => e.flags?.cat?.identifier === id)}, queryUtils: {firstOwner: () => 'p'},
            dialogUtils: {selectHitDie: async () => { asked = true; return null; }}, documentUtils: {update: async () => { spent = true; }},
            effectUtils: {}, workflowUtils: {}, constants: {}});
        assert.equal(result, true); assert.equal(spent, false);
        return asked;
    };
    assert.equal(await gamble([cprRage()]), false, 'normal Rage only: refused');
    assert.deepEqual(notes, ['Demonic Gamble: only while in Demonic Rage.']);
    assert.equal(await gamble([]), false);
    assert.equal(await gamble([marker(), strength()]), false, 'Midi\'s marker and Demonic Strength are not the rage');
    assert.equal(await gamble([fx('Demonic Rage')]), false, 'the name alone is not enough');
    assert.equal(await gamble([demonic()]), true, 'Demonic Rage: allowed');
    assert.equal(await gamble([cprRage(), demonic()]), true);
    assert.equal(await gamble([demonic({origin: Q + '.Item.' + DR, system: {origin: {}}}), fx('Demonic Shape', {flags: {cat: {identifier: D.FORM}}})]), true,
        'demon form with the carried-over effect (origin still his own item): allowed');
}

// ---- Blood Price: only in Demonic Rage
{
    const code = read('blood-price-embedded.js');
    globalThis.CONFIG.DND5E.abilities = {};
    const price = async (effects, o = {}) => {
        let asked = 0, spent = 0;
        globalThis.game = {combat: null, user: {id: 'p'}};
        const actor = {name: 'Quez', effects, appliedEffects: effects, items: [{type: 'class', system: {levels: 8, hd: {spent: 0}}}]};
        const result = await run(code, {document: {id: DR}, actor, saveId: 'wis', config: {}, roll: {total: o.total ?? 10, options: {target: 15}},
            actorUtils: {hasUsedReaction: () => false}, queryUtils: {firstOwner: () => 'p'},
            dialogUtils: {selectHitDie: async () => { asked++; return null; }}, documentUtils: {update: async () => { spent++; }}});
        assert.equal(result, undefined); assert.equal(spent, 0);
        return asked;
    };
    assert.equal(await price([]), 0, 'not raging: not asked');
    assert.equal(await price([cprRage()]), 0, 'normal Rage only: not asked');
    assert.equal(await price([marker(), strength()]), 0);
    assert.equal(await price([fx('Demons Rage')]), 0, 'the name alone is not enough');
    assert.equal(await price([demonic()]), 1, 'Demonic Rage: asked');
    assert.equal(await price([demonic({name: 'Demons Rage'}), cprRage()]), 1);
    assert.equal(await price([demonic({origin: Q + '.Item.' + DR, system: {origin: {}}}), fx('Demonic Shape', {flags: {cat: {identifier: D.FORM}}})]), 1, 'demon form, carried-over effect: asked');
    assert.equal(await price([demonic({disabled: true})]), 0);
    assert.equal(await price([demonic()], {total: 16}), 0, 'a made save: not asked');
}

// ---- the red Rage aura
{
    const TOKEN = {uuid: 'Scene.s.Token.q'};
    const docs = new Map();
    const setup = ({seq = true, jb2a = true, anim = true} = {}) => {
        docs.clear(); globalThis.nixRageAuraPlayed = undefined;
        const log = {created: 0, looked: [], list: [], delay: false};
        let nextId = 0;
        globalThis.game = {modules: {get: id => ({active: id === 'sequencer' ? seq : id === 'jb2a_patreon' ? jb2a : true})}, user: {id: 'gm'}};
        globalThis.fromUuidSync = u => docs.get(u) ?? null;
        globalThis.Sequencer = seq ? {EffectManager: {
            getEffects: ({name, object}) => { assert.equal(name, 'Rage'); assert.equal(object, TOKEN); return log.list; },
            updateEffects: async ({effects}, upd) => { for (const x of log.list) if (effects.includes(x.id)) Object.assign(x.data, upd); },
            endEffects: async ({effects}) => { log.list = log.list.filter(x => !effects.includes(x.id)); }}} : undefined;
        log.play = uuid => { for (let i = 0; i < 2; i++) log.list.push({id: 'seq' + (++nextId), data: {persist: true, tiedDocuments: [uuid]}}); };
        const scope = {actorUtils: {getFirstToken: a => a.token ?? null}, animationUtils: {getAnimation: ref => { log.looked.push(ref);
            return anim ? {macros: {create: (d, t) => { assert.equal(t, TOKEN); log.created++; if (!log.delay) log.play(d.uuid); }}} : undefined; }}};
        return {log, go: (code, document) => run(code, {document, ...scope}), scope};
    };
    const actor = (uuid, token = TOKEN) => ({documentName: 'Actor', uuid, token, effects: []});
    const put = (e, a) => { e.parent = a; e.uuid = a.uuid + '.ActiveEffect.' + e.id; a.effects.push(e); docs.set(e.uuid, e); return e; };
    const tiedTo = log => [...new Set(log.list.flatMap(x => x.data.tiedDocuments))];

    // a new rage plays it once, rageDefault (never the yellow one); both names of the effect
    for (const name of ['Demonic Rage', 'Demons Rage']) {
        const {log, go} = setup(), r = put(demonic({name}), actor(Q));
        await go(text.created, r);
        assert.deepEqual(log.looked, [{source: 'chris-premades', identifier: 'rageDefault'}]); assert.equal(log.created, 1);
        await go(text.created, r); assert.equal(log.created, 1, 'already showing: skipped');
        await go(text.deleted, r); assert.equal(log.list.length, 0, 'ends with the effect');
    }
    // two calls before the aura has appeared: still once
    {
        const {log, go} = setup(), r = put(demonic(), actor(Q)); log.delay = true;
        await go(text.created, r); await go(text.created, r); assert.equal(log.created, 1);
    }
    // into the demon form and back: never played again, always tied to the rage that counts
    {
        const {log, go, scope} = setup(), me = actor(Q), r = put(demonic(), me);
        await go(text.created, r);
        me.token = null;
        const form = actor('Actor.form'), copy = put(demonic({id: r.id}), form), shape = put(fx('Demonic Shape', {flags: {cat: {identifier: D.FORM}, world: {nixDemonicShape: {itemId: DR, carried: [r.id]}}}}), form);
        await go(text.onForm, shape);
        assert.equal(log.created, 1); assert.deepEqual(tiedTo(log), [copy.uuid], 'follows the form\'s copy');
        await go(text.created, copy); assert.equal(log.created, 1, 'a copy made by shapePost (keepId) does not play a second one');
        // revert with the rage still on
        const back = async () => {
            Object.assign(form, {isPolymorphed: true, flags: {dnd5e: {transformOptions: {keep: ['spells']}}}, system: {spells: {}}, items: coll([]), effects: coll(form.effects),
                revertOriginalForm: async () => { for (const u of [...docs.keys()]) if (u.startsWith('Actor.form')) docs.delete(u); form.token = null; me.token = TOKEN; return {...me, uuid: Q, effects: coll(me.effects), items: coll([]), system: {spells: {}}}; }});
            await run(text.expire, {document: shape, ...scope, effectUtils: {getConditions: () => new Set()},
                documentUtils: {modifyBatch: async ops => { for (const o of ops) if (o.action === 'delete') for (const id of o.ids) me.effects = me.effects.filter(e => e.id !== id); }, updateEmbeddedDocuments: async () => {}, update: async () => {}}});
        };
        await back();
        assert.equal(log.created, 1); assert.deepEqual(tiedTo(log), [r.uuid], 'back on his own rage');
        await go(text.deleted, r); assert.equal(log.list.length, 0);
    }
    // the rage ends in the form
    {
        const {log, go} = setup(), form = actor('Actor.form'), copy = put(demonic({id: 'same'}), form);
        log.play(Q + '.ActiveEffect.same');   // not re-tied yet
        docs.set(Q + '.ActiveEffect.same', demonic({id: 'same'}));
        await go(text.deleted, copy); assert.equal(log.list.length, 0);
    }
    // his normal Rage's aura is not touched; an aura whose effect is gone is taken over
    {
        const {log, go} = setup(), me = actor(Q), normal = put(cprRage(), me), r = put(demonic(), me);
        log.play(normal.uuid);
        await go(text.created, r); assert.equal(log.created, 0); assert.deepEqual(tiedTo(log), [normal.uuid]);
        await go(text.deleted, r); assert.equal(log.list.length, 2);
        docs.delete(normal.uuid);
        await go(text.created, r); assert.deepEqual(tiedTo(log), [r.uuid]);
    }
    // silent without Sequencer, JB2A Patreon, the animation or a token; nothing for the effect on the item itself
    const warn = console.warn; let warned = 0; console.warn = () => warned++;
    for (const o of [{seq: false}, {jb2a: false}, {anim: false}]) {
        const {log, go} = setup(o), r = put(demonic(), actor(Q));
        await go(text.created, r); await go(text.deleted, r); assert.equal(log.created, 0);
        if (o.seq === false || o.jb2a === false) assert.equal(log.looked.length, 0, 'not even looked up (CAT would warn)');
    }
    {
        const {log, go} = setup();
        await go(text.created, put(demonic(), actor(Q, null)));
        const onItem = demonic(); onItem.parent = {documentName: 'Item'}; await go(text.created, onItem);
        assert.equal(log.created, 0);
    }
    console.warn = warn; assert.equal(warned, 0);
    assert.equal(D.itemOf(demonic()), DR); assert.equal(D.itemOf(fx('x')), null);
}
console.log('demonic-shape: all passed');
