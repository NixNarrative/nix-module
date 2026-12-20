// 1.8.1: Hide of the Wild Guardian (scripts/nix-items.mjs), and its runtime against Quez's v14 export with the Hide
// added here only (Quez fixes doesn't give it to him).
// usage: node dev/hide-wild-guardian.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeActor, makeItem, log} from './fixtures/item-mocks.mjs';
const I = await import('../scripts/nix-items.mjs');

const handlers = {};
globalThis.Hooks = {on: (n, f) => { (handlers[n] ??= []).push(f); return 1; }};
globalThis.game = {users: {activeGM: {isSelf: true}}, items: new Map()};
globalThis.dnd5e = {dataModels: {activity: {BaseActivityData: class { prepareFinalData() {} }}}};
I.registerNixItems();
const fire = (n, ...args) => (handlers[n] ?? []).forEach(f => f(...args));
const settle = () => new Promise(r => setTimeout(r, 0));

// ---- item data
const data = I.hideData();
assert.equal(data.flags['nix-module'].identifier, I.HIDE);
assert.equal(data.flags.cat.ignoreItem, true);
assert.equal(data.system.attunement, 'required');
assert.equal(data.system.rarity, 'rare');
assert.match(data.system.description.value, /Requires attunement by a druid or barbarian/);
const [bonus, fear] = data.effects;
assert.deepEqual(bonus.system.changes.map(c => [c.key, c.type, c.value]), [['system.attributes.ac.bonus', 'add', '+1'],
    ['system.rolls.ability.save.bonus', 'add', '+1'], ['system.abilities.wis.save.roll.mode', 'add', '1']]);
assert.equal(bonus.transfer, true); assert.equal(bonus.disabled, false);
assert.equal(fear.name, I.FEARLESS); assert.equal(fear.disabled, true);
assert.deepEqual(fear.system.changes.map(c => c.value), ['charmed', 'frightened']);
assert.ok(fear.system.changes.every(c => c.key === 'system.traits.ci.value'));
assert.ok(fs.existsSync(new URL('../' + data.img.replace('modules/nix-module/', ''), import.meta.url)));

// ---- attunement refused without a Druid / Barbarian class
const rogue = makeActor({name: 'Rogue', classes: ['Rogue'], items: [I.hideData()]});
const hideR = I.byIdent(rogue.items, I.HIDE);
let changes = {'system.attuned': true, 'system.equipped': true};
fire('preUpdateItem', hideR, changes);
assert.equal(changes['system.attuned'], false, 'refused');
assert.equal(changes['system.equipped'], true, 'the rest of the update goes through');
assert.equal(log.warn.length, 1); assert.match(log.warn[0], /druid or barbarian/);
changes = {system: {attuned: true}};
fire('preUpdateItem', hideR, changes);
assert.equal(changes.system.attuned, false, 'nested form refused too');
for (const cls of ['Druid', 'Barbarian']) {
    const a = makeActor({classes: [cls], items: [I.hideData()]});
    changes = {'system.attuned': true};
    fire('preUpdateItem', I.byIdent(a.items, I.HIDE), changes);
    assert.equal(changes['system.attuned'], true, cls + ' may attune');
}
// dropped on a sheet already attuned (from another actor)
let src = null;
fire('preCreateItem', Object.assign(makeItem({...I.hideData(), system: {...I.hideData().system, attuned: true}}, rogue), {updateSource: d => { src = d; }}));
assert.deepEqual(src, {'system.attuned': false});

// ---- Quez (export), Hide added here
const quezData = JSON.parse(fs.readFileSync(new URL('../../exports/v14/quez.json', import.meta.url), 'utf8'));
const quez = makeActor({name: quezData.name, items: [...quezData.items.filter(i => i.type === 'class'), I.hideData()], flags: {}});
assert.ok(I.canWearHide(quez), 'Quez has a Barbarian or Druid class');
const hide = I.byIdent(quez.items, I.HIDE);
const fearFx = () => hide.effects.find(e => e.flags['nix-module'].effect === 'hideFearless');
// bonuses only attuned and worn (dnd5e suppresses the transferred effect otherwise)
assert.equal(I.worn(hide), false);
await hide.update({'system.equipped': true});
assert.equal(I.worn(hide), false, 'worn, not attuned');
await hide.update({'system.attuned': true});
assert.equal(I.worn(hide), true);

// immunity only attuned + raging / transformed
assert.equal(I.fearlessWanted(quez), false, 'attuned, calm');
const cprRage = {name: 'Rage', disabled: false, flags: {cat: {macros: {roll: [{source: 'chris-premades', identifier: 'raging'}]}}}};
const demonRage = {name: 'Demonic Rage', disabled: false, flags: {}};
for (const rage of [cprRage, demonRage, {name: 'Raging', disabled: false, flags: {}}]) {
    quez.effects.set('r', {...rage, id: 'r'});
    assert.equal(I.fearlessWanted(quez), true, rage.name);
    quez.effects.delete('r');
}
quez.flags['chris-premades'] = {raging: 1};   // Nix Fix's Demonic Rage effect sets this flag
assert.equal(I.fearlessWanted(quez), true, 'flags.chris-premades.raging');
delete quez.flags['chris-premades'];
quez.effects.set('r', {...demonRage, id: 'r', disabled: true});
assert.equal(I.fearlessWanted(quez), false, 'a disabled rage effect does not count');
quez.effects.delete('r');
quez.effects.set('x', {name: 'Rage of the Gods', id: 'x', disabled: false, flags: {}});
assert.equal(I.fearlessWanted(quez), true, 'named "Rage..." fallback');   // the same names Quez fixes checks
quez.effects.delete('x');

// switches by itself (GM): rage created -> on; deleted -> off
quez.effects.set('r', {...cprRage, id: 'r', parent: quez});
fire('createActiveEffect', quez.effects.get('r'));
await settle();
assert.equal(fearFx().disabled, false, 'rage started: Fearless on');
const gone = quez.effects.get('r'); quez.effects.delete('r');
fire('deleteActiveEffect', gone);
await settle();
assert.equal(fearFx().disabled, true, 'rage ended: Fearless off');
await hide.update({'system.attuned': false});
quez.effects.set('r', {...cprRage, id: 'r', parent: quez});
fire('createActiveEffect', quez.effects.get('r'));
await settle();
assert.equal(fearFx().disabled, true, 'not attuned: no immunity while raging');
quez.effects.delete('r');
await hide.update({'system.attuned': true});

// ---- the form (dnd5e transformation)
// not carried: the form gets both benefits as its own effects
let form = {items: [{name: 'Claw', flags: {}}], effects: []};
assert.equal(I.hideOntoForm(quez, form), true);
assert.deepEqual(form.effects.map(e => e.name), ['Hide of the Wild Guardian', I.FEARLESS]);
assert.ok(form.effects.every(e => e.disabled === false && e.transfer === false));
// carried: its own effects come along; Fearless switched on; nothing copied (nothing doubled)
form = {items: [hide], effects: []};
const carried = JSON.parse(JSON.stringify({...hide, actor: undefined, effects: [...hide.effects.values()].map(e => ({...e, parent: undefined}))}));
form.items = [carried];
assert.equal(I.hideOntoForm(quez, form), true);
assert.equal(form.effects.length, 0);
assert.equal(carried.effects.find(e => e.flags['nix-module'].effect === 'hideFearless').disabled, false);
// unattuned host: nothing
await hide.update({'system.attuned': false});
form = {items: [], effects: []};
assert.equal(I.hideOntoForm(quez, form), false);
assert.equal(form.effects.length, 0);
await hide.update({'system.attuned': true});
// in the form (a polymorphed actor with the carried Hide): Fearless wanted without a rage
const shape = makeActor({name: 'Quez (form)', classes: ['Barbarian'], items: [I.hideData()], flags: {dnd5e: {isPolymorphed: true}}});
await I.byIdent(shape.items, I.HIDE).update({'system.attuned': true, 'system.equipped': true});
assert.equal(I.fearlessWanted(shape), true);
// attuned but unequipped: no bonus copy when the Hide isn't equipped
await hide.update({'system.equipped': false});
form = {items: [], effects: []};
I.hideOntoForm(quez, form);
assert.deepEqual(form.effects.map(e => e.name), [I.FEARLESS]);

console.log('hide-wild-guardian: all passed');
