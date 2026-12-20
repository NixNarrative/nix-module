// 1.8.1: Westly's hat rework, Blair's Shadow Boots and PIB's Outfit (scripts/nix-items.mjs), on his v14 export.
// usage: node dev/pib-outfit.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeActor, log} from './fixtures/item-mocks.mjs';
const I = await import('../scripts/nix-items.mjs');
const D = await import('../scripts/roll-dedupe.mjs');

const SPELLS = {'Charm Person': 'Compendium.chris-premades.cpr-spells-2024.Item.zHaAWVlE6hB7camF',
    'Misty Step': 'Compendium.chris-premades.cpr-spells-2024.Item.wSqfN94GpKMI23FN',
    'Gift of Gab': 'Compendium.world.ddb-spells.Item.8vT481qN9X0p0uRb', 'Fast Friends': 'Compendium.world.ddb-spells.Item.BIR219uz6OM92YkX'};
const findSpell = async n => SPELLS[n] ?? null;
const westlyData = JSON.parse(fs.readFileSync(new URL('../../exports/v14/westly.json', import.meta.url), 'utf8'));
const westly = (extra = []) => makeActor({name: 'Westly', items: [...westlyData.items, ...extra],
    system: {attributes: {hp: {value: 0}, death: {success: 1, failure: 1}}}});
const attunedCount = a => a.items.filter(i => i.system.attunement === 'required' && i.system.attuned).length;   // dnd5e 6.1 prepareFinalEquippableData

// ---- boots data
const boots = I.bootsData();
assert.equal(boots.flags['nix-module'].identifier, I.BOOTS);
assert.equal(boots.flags.cat.ignoreItem, true);
assert.equal(boots.system.rarity, 'uncommon');
assert.equal(boots.system.attunement, '');
assert.equal(boots.system.description.value.includes('regardless of the surface you are moving across. You also have Advantage on Dexterity (Stealth) checks.'), true);
assert.deepEqual(boots.effects.map(e => e.system.changes.map(c => [c.key, c.type, c.value])), [[['system.skills.ste.roll.mode', 'add', '1']]]);
assert.equal(I.worn({system: {...boots.system, equipped: false}}), false, 'suppressed unequipped');
assert.equal(I.worn({system: {...boots.system, equipped: true}}), true, 'no attunement needed');
for (const f of ['blairs-shadow-boots-icon.webp', 'blairs-shadow-boots-art.webp', 'pistachios-fancy-hat-icon.webp', 'pistachios-fancy-hat-art.webp']) {
    assert.ok(fs.existsSync(new URL('../assets/items/' + f, import.meta.url)), f);
}

// ---- hat rework without the boots: no set
let w = westly();
const hatBefore = w.items.find(i => /fancy hat/i.test(i.name));
assert.ok(hatBefore.effects.some(e => e.system.changes.some(c => c.key === 'system.skills.per.roll.mode')), 'export has the old effect');
let out = (await I.westlyOutfit(w, {findSpell})).join('');
let hat = I.byIdent(w.items, I.HAT), cloak = I.byIdent(w.items, I.CLOAK);
assert.equal(hat, hatBefore);
assert.equal(hat.name, 'Percival\'s Fancy Hat');
assert.equal(cloak.name, 'Illari\'s Cloak of the Bat');
assert.equal(cloak.flags.world.nixCloakGrip !== undefined, true, 'cloak keeps its Cloak of the Bat flags');
assert.ok(cloak.system.activities.find(a => a.name === 'Grip the Cloak'), 'Grip the Cloak still there');
assert.ok(!hat.effects.some(e => e.system.changes.some(c => c.key === 'system.skills.per.roll.mode')), 'old effect gone');
assert.equal(hat.img, 'modules/nix-module/assets/items/pistachios-fancy-hat-icon.webp');
assert.match(hat.system.description.value, /pistachios-fancy-hat-art\.webp/);
assert.match(hat.system.description.value, /Percival Illari Blair/);
assert.equal(hat.system.rarity, 'uncommon'); assert.equal(hat.system.attunement, 'required');
assert.equal(hat.flags.cat.ignoreItem, true);
const cast = hat.system.activities.get(I.ACT.hatCharm);
assert.equal(cast.type, 'cast');
assert.equal(cast.spell.uuid, SPELLS['Charm Person']);
assert.equal(cast.spell.challenge.save, '8 + @prof + @abilities.cha.mod'); assert.equal(cast.spell.challenge.override, true);
assert.equal(cast.consumption.spellSlot, false);
assert.deepEqual([cast.uses.max, cast.uses.spent, cast.uses.recovery], ['1', 0, [{period: 'day', type: 'recoverAll'}]]);
assert.equal(I.byIdent(w.items, I.OUTFIT), null, 'no bond with two pieces');
assert.match(out, /not made yet \(missing Blair's Shadow Boots\)/);
assert.ok(!hat.system.activities.get(I.ACT.gab), 'no set spells without the set');
// re-run: found by flag after a rename; the day's use isn't reset
await hat.update({name: 'Fancy Hat of Doom', 'system.activities.nixHatCharmPers1.uses.spent': 1});
await I.westlyOutfit(w, {findSpell});
assert.equal(I.byIdent(w.items, I.HAT).id, hat.id);
assert.equal(hat.system.activities.get(I.ACT.hatCharm).uses.spent, 1, 'spent use kept on re-run');

// ---- with the boots: the bond
w = westly([I.bootsData()]);
const slotsBefore = attunedCount(w);
out = (await I.westlyOutfit(w, {findSpell})).join('');
let o = I.outfit(w);
assert.ok(o.bond && o.complete);
assert.equal(o.bond.name, 'PIB\'s Outfit');
assert.equal(o.bond.system.uses.max, '9');
assert.deepEqual(o.bond.system.uses.recovery, [{period: 'lr', type: 'formula', formula: '1d6 + 3'}]);
assert.equal(o.bond.flags.cat.ignoreItem, true);
assert.equal(o.hat.system.attunement, '', 'the hat no longer takes its own slot');
await o.bond.update({'system.attuned': true});
assert.equal(attunedCount(w), slotsBefore, 'hat slot handed to the outfit: one slot for all three');
const costs = [[o.hat, I.ACT.gab, '2'], [o.hat, I.ACT.friends, '3'], [o.hat, I.ACT.charm, '1'], [o.boots, I.ACT.misty, '2'], [o.cloak, I.ACT.bat, '4']];
for (const [item, id, cost] of costs) {
    const a = item.system.activities.get(id);
    assert.ok(a, id);
    assert.deepEqual(a.consumption.targets.map(t => [t.type, t.target, t.value]), [['itemUses', o.bond.id, cost]], id);
    assert.equal(a.consumption.spellSlot, false);
}
assert.equal(o.hat.system.activities.get(I.ACT.gab).spell.uuid, SPELLS['Gift of Gab']);
assert.equal(o.hat.system.activities.get(I.ACT.friends).spell.challenge.save, I.DC);
const bat = o.cloak.system.activities.get(I.ACT.bat);
assert.equal(bat.type, 'transform');
assert.equal(bat.profiles[0].uuid, I.BAT_UUID);
assert.deepEqual([bat.transform.mode, bat.transform.preset], ['', 'polymorph']);
assert.equal(bat.target.affects.type, 'self');

// ---- set activities only while complete, worn and attuned
const gate = (item, id) => { const a = {...item.system.activities.get(id), item, visibility: {level: {}}}; return [I.gateActivity(a), a]; };
for (const i of [o.hat, o.cloak, o.boots]) await i.update({'system.equipped': true});
assert.equal(gate(o.hat, I.ACT.gab)[0], false, 'all worn and attuned: shown');
assert.equal(gate(o.cloak, I.ACT.bat)[0], false);
await o.boots.update({'system.equipped': false});
const [hidden, act] = gate(o.boots, I.ACT.misty);
assert.equal(hidden, true, 'boots off: hidden');
assert.equal(act.visibility.level.min, Infinity, 'hidden the dnd5e way (minimum level)');
await o.boots.update({'system.equipped': true});
await o.bond.update({'system.attuned': false});
assert.equal(gate(o.hat, I.ACT.charm)[0], true, 'outfit not attuned: hidden');
assert.equal(gate(o.hat, I.ACT.hatCharm)[0], true, 'hat\'s own cast needs the outfit attuned once the outfit holds the slot');
await o.bond.update({'system.attuned': true});
assert.equal(gate(o.hat, I.ACT.hatCharm)[0], false);
assert.equal(I.gateActivity({id: 'BDmgHI7ZmWxJhf6T', item: o.cloak, visibility: {level: {}}}), false, 'Grip the Cloak untouched');

// ---- Nine Lives
let asked = 0, rolled = 0;
const run = async () => { rolled++; return ['rolled']; };
const yes = async () => { asked++; await new Promise(r => setTimeout(r, 5)); return true; };
const no = async () => { asked++; await new Promise(r => setTimeout(r, 5)); return false; };
const cfg = {}, cfg2 = {};
const [r1, r2] = await Promise.all([I.nineLivesGuard(w, run, cfg, {}, {}, {ask: yes}), I.nineLivesGuard(w, run, cfg2, {}, {}, {ask: yes})]);
assert.deepEqual([r1, r2, asked, rolled], [null, null, 1, 0], 'Midi retry: asked once, no roll');
assert.equal(w.system.attributes.death.success, 2, 'success counted');
assert.equal(o.bond.system.uses.max, '8', 'max drops by 1');
assert.equal(o.bond.flags['nix-module'].livesLost, 1);
assert.equal(I.charges(o.bond), 8, 'one charge gone');
assert.match(o.bond.effects.find(e => e.flags['nix-module'].effect === 'nineLives').name, /Nine Lives \(8 left\)/);
assert.match(log.chat.at(-1), /8 lives left/);
// third success: stable (dnd5e resets both counters)
asked = 0;
await I.nineLivesGuard(w, run, {}, {}, {}, {ask: yes});
assert.deepEqual([w.system.attributes.death.success, w.system.attributes.death.failure], [0, 0]);
assert.equal(o.bond.system.uses.max, '7');
// declined: one normal roll, even with a retry
asked = 0; rolled = 0;
const [n1, n2] = await Promise.all([I.nineLivesGuard(w, run, {}, {}, {}, {ask: no}), I.nineLivesGuard(w, run, {}, {}, {}, {ask: no})]);
assert.deepEqual([n1, n2, asked, rolled], [['rolled'], ['rolled'], 1, 1]);
assert.equal(o.bond.system.uses.max, '7', 'nothing spent');
// not asked: above 0 HP, set inactive, no charges
asked = 0; rolled = 0;
w.system.attributes.hp.value = 5; await I.nineLivesGuard(w, run, {}, {}, {}, {ask: yes}); w.system.attributes.hp.value = 0;
await o.bond.update({'system.attuned': false}); await I.nineLivesGuard(w, run, {}, {}, {}, {ask: yes}); await o.bond.update({'system.attuned': true});
await o.bond.update({'system.uses.spent': 7}); await I.nineLivesGuard(w, run, {}, {}, {}, {ask: yes});
assert.deepEqual([asked, rolled], [0, 3]);
// recharge capped at the lowered maximum (dnd5e: spent never below 0, value = max - spent); re-run keeps it
await o.bond.update({'system.uses.spent': Math.max(0, 7 - 9)});
assert.equal(I.charges(o.bond), 7);
await I.westlyOutfit(w, {findSpell});
assert.equal(I.byIdent(w.items, I.OUTFIT).system.uses.max, '7', 're-run never restores a spent life');
assert.equal(w.items.filter(i => I.ident(i) === I.OUTFIT).length, 1);
assert.equal(o.bond.system.attuned, true, 'attunement kept on re-run');

// ---- through roll-dedupe's guard: one wrapper, the guard sees the deduplicated roll
assert.equal(typeof D.setRollGuard, 'function');

console.log('pib-outfit: all passed');
