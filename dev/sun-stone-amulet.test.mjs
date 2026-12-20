// 1.8.1: Vina's Sun Stone Amulet (scripts/nix-items.mjs).
// usage: node dev/sun-stone-amulet.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeActor} from './fixtures/item-mocks.mjs';
const I = await import('../scripts/nix-items.mjs');

// ---- item data
const data = I.sunStoneData();
assert.equal(data.flags['nix-module'].identifier, I.SUN_STONE);
assert.equal(data.flags.cat.ignoreItem, true);
assert.equal(data.system.rarity, 'rare');
assert.equal(data.system.attunement, 'required');
assert.equal(data.system.attuned, false);
assert.equal(data.system.equipped, false);
assert.deepEqual(data.system.properties, ['mgc']);   // dnd5e 6.1 drops attunement from an item without 'mgc'
assert.equal(data.effects.length, 1);
assert.equal(data.effects[0].name, I.SUN_STONE_EFFECT);
assert.equal(data.effects[0].transfer, true);
assert.deepEqual(data.effects[0].system.changes.map(c => [c.key, c.type, c.value, c.phase]),
    [['system.scale.cleric.channel-divinity.value', 'add', '1', 'initial']]);
for (const p of [data.img, data.system.description.value.match(/src="([^"]+)"/)[1]]) {
    assert.ok(fs.existsSync(new URL('../' + p.replace('modules/nix-module/', ''), import.meta.url)), 'art missing: ' + p);
}

// ---- +1 use only while attuned (dnd5e applies a transferred effect only while worn and attuned)
const vina = makeActor({name: 'Vina', classes: ['Cleric']});
const {item: amulet, created} = await I.ensureActorItem(vina, I.sunStoneData());
assert.ok(created);
const usesMax = () => 2 + (I.worn(amulet) ? 1 : 0);   // what dnd5e gets from @scale.cleric.channel-divinity with the effect on
assert.equal(I.sunStoneOn(vina), false); assert.equal(usesMax(), 2);
await amulet.update({'system.equipped': true});
assert.equal(I.sunStoneOn(vina), false, 'worn but not attuned');
await amulet.update({'system.attuned': true});
assert.equal(I.sunStoneOn(vina), true); assert.equal(usesMax(), 3);

// ---- re-run: refreshed, not duplicated; her name / attunement / equipped kept
await amulet.update({name: 'Vina\'s Sun Stone'});
const again = await I.ensureActorItem(vina, I.sunStoneData());
assert.equal(again.created, false);
assert.equal(vina.items.filter(i => I.ident(i) === I.SUN_STONE).length, 1);
assert.equal(amulet.name, 'Vina\'s Sun Stone');
assert.equal(amulet.system.attuned, true);
assert.equal(amulet.system.equipped, true);
assert.equal(amulet.effects.size, 1);

// ---- which activities double (Chris's Premades 2 ids, name fallback on a feat)
const cd = {type: 'feat', name: 'Channel Divinity'};
const act = (id, name, item = cd, range = 30, size = 30) => ({id, name, item, range: {value: range, units: 'ft'}, target: {template: {size}}});
assert.ok(I.isChannelDivinityArea(act('addTurnUndead2II', 'Turn Undead')));
assert.ok(I.isChannelDivinityArea(act('saveRadiOTDclass', 'Radiance of the Dawn', {type: 'feat', name: 'Radiance of the Dawn'})));
assert.ok(I.isChannelDivinityArea(act('healChanDivclass', 'Divine Spark: Heal')));
assert.ok(I.isChannelDivinityArea(act('addDiviSpSaVsDa1', 'Divine Spark: Damage')));
assert.ok(I.isChannelDivinityArea(act('someNewId0000001', 'Divine Spark: Heal')), 'name fallback (a later Chris\'s Premades id)');
assert.ok(I.isChannelDivinityArea(act('someNewId0000002', 'Radiance', {type: 'feat', name: 'Radiance of the Dawn'})), 'item name fallback');
assert.ok(!I.isChannelDivinityArea(act('C4QJ0wsLZK9xwvci', 'Use')));
assert.ok(!I.isChannelDivinityArea(act('x', 'Turn Undead', {type: 'spell', name: 'Turn Undead'})), 'not a feat');
assert.ok(!I.isChannelDivinityArea(act('x', 'Fireball', {type: 'spell', name: 'Fireball'})));

// ---- doubled once per preparation
const turn = act('addTurnUndead2II', 'Turn Undead');
assert.equal(I.doubleArea(turn), true);
assert.equal(turn.range.value, 60); assert.equal(turn.target.template.size, 60);
assert.equal(I.doubleArea(turn), false, 'a second pass on the same prepared data does nothing');
assert.equal(turn.range.value, 60); assert.equal(turn.target.template.size, 60);
const radiance = {id: 'saveRadiOTDclass', range: {value: null, units: 'self'}, target: {template: {size: 30}}};
I.doubleArea(radiance);
assert.equal(radiance.range.value, null); assert.equal(radiance.target.template.size, 60);

// ---- through the dnd5e preparation wrapper, only while attuned
// dnd5e 6.1 prepareFormulaValue evaluates the CURRENT value (the source string on a fresh preparation).
class BaseActivityData { prepareFinalData() { this.range.value = Number(this.range.value ?? 30); this.target.template.size = Number(this.target.template.size ?? 30); } }
globalThis.dnd5e = {dataModels: {activity: {BaseActivityData}}};
globalThis.Hooks = {on: () => 1};
globalThis.game = {users: {activeGM: {isSelf: true}}};
I.registerNixItems();
const feature = {type: 'feat', name: 'Channel Divinity', actor: vina};
const prep = id => { const a = Object.assign(new BaseActivityData(), {id, name: 'Turn Undead', item: feature, range: {}, target: {template: {}}}); a.prepareFinalData(); return a; };
let a = prep('addTurnUndead2II');
assert.equal(a.target.template.size, 60); assert.equal(a.range.value, 60);
a.prepareFinalData();   // a second pass on the same prepared objects: kept at 60, never 120
assert.equal(a.target.template.size, 60); assert.equal(a.range.value, 60);
await amulet.update({'system.attuned': false});
a = prep('addTurnUndead2II');
assert.equal(a.target.template.size, 30, 'not attuned: normal size');
assert.equal(prep('C4QJ0wsLZK9xwvci').target.template.size, 30);

console.log('sun-stone-amulet: all passed');
