// 1.8.1: Nethtari (CotRQ): spell points, Knowledge of Past Lives, Vestige numbers (scripts/cotrq.mjs, cotrq-vestige.mjs).
// usage: node dev/cotrq.test.mjs
import assert from 'node:assert/strict';
import {makeActor} from './fixtures/item-mocks.mjs';
const flattenObject = (o, pre = '', out = {}) => { for (const [k, v] of Object.entries(o ?? {})) { const key = pre ? pre + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) flattenObject(v, key, out); else out[key] = v; } return out; };
globalThis.foundry.utils.flattenObject ??= flattenObject;
globalThis.foundry.utils.escapeHTML ??= s => String(s);
globalThis.CONFIG ??= {DND5E: {spellcasting: {pact: {label: 'Pact Magic'}, spell: {getLabel: ({level}) => 'Level ' + level}}}};
const C = await import('../scripts/cotrq.mjs');
const V = await import('../scripts/cotrq-vestige.mjs');

// ---- points: 5 per pact slot (1 / 2 / 3 / 4 slots at Warlock 1 / 2 / 11 / 17)
assert.deepEqual([1, 2, 10, 11, 12, 16, 17, 20].map(C.pointsFor), [5, 10, 10, 15, 15, 15, 20, 20]);
assert.equal(C.cunningRestore(15), 8);
assert.equal(C.cunningRestore(20), 10);
const rows = C.slotRows(15, 15);
assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(l => rows[l].max), [15, 7, 5, 3, 3, 0, 0]);
const rows2 = C.slotRows(15, 7);
assert.deepEqual([1, 2, 3, 4, 5].map(l => rows2[l].value), [7, 3, 2, 1, 1]);
assert.equal(C.affordableLevel(7, 3), 3);
assert.equal(C.affordableLevel(2, 3), null);
assert.equal(C.affordableLevel(4, 1), 1);

// ---- the book's data
const data = C.bookData();
assert.equal(data.flags['nix-module'].identifier, C.BOOK);
assert.equal(data.flags.cat.ignoreItem, true);
assert.equal(data.system.rarity, 'legendary');
assert.equal(data.system.attunement, 'required');
assert.ok(data.system.properties.includes('foc') && data.system.properties.includes('mgc'));
assert.equal(data.system.uses.max, C.POINTS_FORMULA);
assert.deepEqual(data.system.uses.recovery, [{period: 'sr', type: 'recoverAll'}]);
assert.deepEqual(data.effects[0].system.changes.map(c => [c.key, c.value]),
    [['system.rolls.attack.msak.bonus', '+2'], ['system.rolls.attack.rsak.bonus', '+2'], ['system.bonuses.spell.dc', '+1']]);
// the formula agrees with pointsFor (evaluated like a Roll would, with min / floor)
const evalFormula = lvl => Function('min', 'floor', 'return ' + C.POINTS_FORMULA.replaceAll('@classes.warlock.levels', String(lvl)))(Math.min, Math.floor);
for (const l of [1, 2, 11, 12, 17]) assert.equal(evalFormula(l), C.pointsFor(l));

// ---- spell points at runtime (mock actor, book worn)
const book = {...C.bookData(), system: {...C.bookData().system, attuned: true, equipped: true, uses: {max: 15, spent: 0, recovery: []}}};
const neth = makeActor({name: 'Nethtari (CotRQ)', items: [book, {name: 'Magical Cunning', type: 'feat', system: {identifier: 'magical-cunning'}},
    {name: 'Vestige Recovery', type: 'feat', system: {identifier: 'vestige-recovery'}}, {name: 'Hunger of Hadar', type: 'spell', system: {level: 3, method: 'pact'}}],
    system: {spells: {}}});
const bk = C.bookOf(neth);
const prep = () => { const spells = {}; C._internal.preparePact(spells, neth); C._internal.prepareLeveled(spells, neth); neth.system.spells = spells; return spells; };
let sp = prep();
assert.equal(sp.pact.max, 0);
assert.equal(sp.spell3.max, 5); assert.equal(sp.spell5.value, 3); assert.equal(sp.spell6.max, 0);
// casting at 3rd: dnd5e would drop spell3 from 5 to 4; it becomes 3 points.
const hadar = neth.items.find(i => i.name === 'Hunger of Hadar');
let updates = {activity: {}, actor: {'system.spells.spell3.value': 4}, create: [], delete: [], item: [], rolls: []};
assert.notEqual(C._internal.onConsume({actor: neth, item: hadar}, {}, {}, updates), false);
assert.equal(updates.actor['system.spells.spell3.value'], undefined, 'slot update removed');
assert.deepEqual(updates.item, [{_id: bk.id, 'system.uses.spent': 3}]);
await bk.update({'system.uses.spent': 3}); sp = prep();
assert.equal(sp.spell1.value, 12); assert.equal(sp.spell5.value, 2);
// upcast to 5th (nested shape this time)
updates = {activity: {}, actor: {system: {spells: {spell5: {value: 1}}}}, create: [], delete: [], item: [], rolls: []};
C._internal.onConsume({actor: neth, item: hadar}, {}, {}, updates);
assert.deepEqual(updates.item, [{_id: bk.id, 'system.uses.spent': 8}]);
await bk.update({'system.uses.spent': 8}); sp = prep();
// a cast without the window: lowest affordable level from the spell's own
const cfg = {spell: {slot: 'pact'}, scaling: 0};
C._internal.preUse({actor: neth, item: hadar, isSpell: true, requiresSpellSlot: true}, cfg);
assert.equal(cfg.spell.slot, 'spell3'); assert.equal(cfg.scaling, 0);
await bk.update({'system.uses.spent': 13}); sp = prep();   // 2 left: 3rd not affordable -> stays 3rd (dnd5e then says no slots)
const cfg2 = {spell: {slot: 'pact'}, scaling: 0};
C._internal.preUse({actor: neth, item: hadar, isSpell: true, requiresSpellSlot: true}, cfg2);
assert.equal(cfg2.spell.slot, 'spell3');
// Magical Cunning: half the max back (8), its pact target taken out
const cunning = neth.items.find(i => i.name === 'Magical Cunning');
const act = {actor: neth, item: cunning, consumption: {targets: [{type: 'itemUses', target: ''}, {type: 'attribute', target: 'spells.pact.value'}]}};
const ucfg = {consume: true};
assert.notEqual(C._internal.preConsume(act, ucfg), false);
assert.deepEqual(ucfg.consume.resources, [0]);
updates = {activity: {}, actor: {}, create: [], delete: [], item: [], rolls: []};
C._internal.onConsume(act, ucfg, {}, updates);
assert.deepEqual(updates.item, [{_id: bk.id, 'system.uses.spent': 5}]);
await bk.update({'system.uses.spent': 5}); sp = prep();
// Vestige Recovery: 5 points; refused with fewer
const rec = neth.items.find(i => i.name === 'Vestige Recovery');
const ract = {actor: neth, item: rec, consumption: {targets: [{type: 'attribute', target: 'spells.pact.value'}, {type: 'itemUses', target: ''}]}};
const rcfg = {consume: {resources: [0, 1]}};
C._internal.preConsume(ract, rcfg);
assert.deepEqual(rcfg.consume.resources, [1]);
updates = {activity: {}, actor: {}, create: [], delete: [], item: [], rolls: []};
C._internal.onConsume(ract, rcfg, {}, updates);
assert.deepEqual(updates.item, [{_id: bk.id, 'system.uses.spent': 10}]);
await bk.update({'system.uses.spent': 12}); sp = prep();
assert.equal(C._internal.preConsume(ract, {consume: {resources: [0, 1]}}), false, '3 left < 5');
// Unattuned: nothing changes (pact slots as dnd5e works them out)
await bk.update({'system.attuned': false});
const plain = {pact: {value: 3}};
assert.equal(C._internal.preparePact(plain, neth), undefined);
assert.equal(plain.pact.value, 3);
updates = {activity: {}, actor: {'system.spells.pact.value': 2}, create: [], delete: [], item: [], rolls: []};
C._internal.onConsume({actor: neth, item: hadar}, {}, {}, updates);
assert.equal(updates.actor['system.spells.pact.value'], 2);
assert.equal(updates.item.length, 0);

// ---- Knowledge of Past Lives
assert.equal(C.norm('Evard\u2019s Black Tentacles'), 'evard\'s black tentacles');
assert.equal(C.norm('Darkness (Legacy)'), 'darkness');
const her = [
    ...C.LISTS.ravenQueen.spells.map((n, i) => ({id: 'rq' + i, name: n, prepared: 2, method: 'pact'})),
    {id: 'flInnate', name: 'False Life', prepared: 1, method: 'innate'},
    {id: 'dark', name: 'Darkness', prepared: 0, method: 'pact'}, {id: 'darkInnate', name: 'Darkness', prepared: 0, method: 'innate'},
    {id: 'hoh', name: 'Hunger of Hadar', prepared: 2, method: 'pact'}, {id: 'iw', name: 'Inflict Wounds', prepared: 2, method: 'pact'},
    {id: 'su', name: 'Summon Undead', prepared: 2, method: 'pact'}];
const seed = C.seedState(her);
assert.equal(seed.list, 'ravenQueen');
assert.equal(seed.added.length, 10);
assert.ok(!seed.added.includes('flInnate'));
// Raven Queen -> Liliana: False Life kept, 9 removed, 10 created
let plan = C.planSwap(seed, her, 'liliana');
assert.deepEqual(plan.keep, ['rq0']);
assert.equal(plan.remove.length, 9);
assert.deepEqual(plan.create, ['Spare the Dying', 'Detect Evil and Good', 'Gentle Repose', 'Ray of Enfeeblement', 'Revivify', 'Vampiric Touch', 'Blight',
    'Death Ward', 'Dispel Evil and Good', 'Raise Dead']);
assert.deepEqual(plan.skipped, []);
// -> Destiny: her own Inflict Wounds / Darkness / Hunger of Hadar skipped, Darkness (pact copy) prepared
const after = her.filter(s => !plan.remove.includes(s.id)).concat(plan.create.map((n, i) => ({id: 'li' + i, name: n, prepared: 2, method: 'pact'})));
const lili = {list: 'liliana', added: ['rq0', ...plan.create.map((n, i) => 'li' + i)], prepared: {}};
plan = C.planSwap(lili, after, 'destiny');
assert.deepEqual(plan.keep, []);
assert.deepEqual(plan.skipped.sort(), ['Darkness', 'Hunger of Hadar', 'Inflict Wounds']);
assert.deepEqual(plan.create, ['Bane', 'Pass Without Trace', 'Nondetection', 'Greater Invisibility', 'Phantasmal Killer', 'Contagion', 'Creation']);
assert.deepEqual(plan.prepareNow, {dark: 0});
assert.equal(plan.remove.length, 11);
// -> Lenore: Darkness put back, Summon Undead skipped
const dest = {list: 'destiny', added: plan.create.map((n, i) => 'de' + i), prepared: {dark: 0}};
const afterD = after.filter(s => !plan.remove.includes(s.id)).map(s => s.id === 'dark' ? {...s, prepared: 2} : s)
    .concat(plan.create.map((n, i) => ({id: 'de' + i, name: n, prepared: 2, method: 'pact'})));
plan = C.planSwap(dest, afterD, 'lenore');
assert.deepEqual(plan.restore, {dark: 0});
assert.deepEqual(plan.prepareNow, {});
assert.deepEqual(plan.skipped, ['Summon Undead']);
assert.equal(plan.create.length, 9);
// same list again: nothing to do
plan = C.planSwap(seed, her, 'ravenQueen');
assert.equal(plan.keep.length, 10); assert.deepEqual(plan.create, []); assert.deepEqual(plan.remove, []);
// compendium pick: 2024 first
const idx = [{_id: 'a', name: 'Spiritual Weapon', type: 'spell', system: {source: {rules: '2014'}}}, {_id: 'b', name: 'Spiritual Weapon', type: 'spell', system: {source: {rules: '2024'}}}];
assert.equal(C.pickEntry(idx, 'Spiritual Weapon')._id, 'b');
assert.equal(C.pickEntry(idx, 'Nope'), null);
const ls = C.listSpellData({_id: 'x', name: 'Bane', system: {method: 'spell', prepared: 0}, flags: {}}, 'destiny');
assert.equal(ls._id, undefined); assert.equal(ls.system.method, 'pact'); assert.equal(ls.system.prepared, 2);
assert.equal(ls.flags['nix-module'].expandedList, 'destiny');
// every list name is unique and every list has its spells
assert.equal(new Set(Object.values(C.LISTS).map(l => l.name)).size, 5);
assert.deepEqual(Object.values(C.LISTS).map(l => l.spells.length), [10, 6, 11, 10, 10]);

// ---- Vestige numbers and data
const n = V.vestigeNumbers({level: 12, cha: 5, prof: 4, spellAttack: 11});
assert.equal(n.ac, 18); assert.equal(n.hp, 52); assert.equal(n.hd, '12d6'); assert.equal(n.strikeBonus, 11); assert.equal(n.strikeDamage, '3 + 5');
assert.equal(n.powerRecovery.length, 2);
assert.equal(V.vestigeNumbers({level: 5, cha: 3}).powerRecovery.length, 1);
const herActor = {name: 'Nethtari (CotRQ)', uuid: 'Actor.neth', ownership: {default: 0, user1: 3}, system: {traits: {languages: {value: ['common', 'infernal']}}}};
for (const form of Object.keys(V.FORMS)) {
    const d = V.vestigeData(herActor, form, n, 'raven.webp');
    assert.equal(d.name, 'Nethtari\'s Vestige');
    assert.equal(d.prototypeToken.actorLink, true);
    assert.equal(d.flags['nix-module'].vestigeOf, 'Actor.neth');
    assert.equal(d.system.details.type.value, form);
    assert.deepEqual(d.system.traits.dr.value, [V.FORMS[form].damage]);
    assert.deepEqual(d.system.traits.ci.value, ['charmed', 'frightened', 'prone']);
    assert.equal(d.system.attributes.ac.flat, 18);
    assert.equal(d.system.attributes.hp.max, 52);
    assert.equal(d.system.attributes.movement.fly, 30);
    assert.deepEqual(d.system.traits.languages.value, ['common', 'infernal']);
    assert.equal(d.ownership.user1, 3);
    const strike = d.items.find(i => i.flags['nix-module'].identifier === 'vestigeStrike');
    const acts = Object.values(strike.system.activities);
    assert.deepEqual(acts.map(a => a.range.value), [5, 60]);
    assert.ok(acts.every(a => a.attack.bonus === '11' && a.attack.flat && a.damage.parts[0].types[0] === V.FORMS[form].damage));
    const power = d.items.find(i => i.flags['nix-module'].identifier === 'vestigeDivinePower');
    assert.equal(Object.values(power.system.activities).length, 1);
    assert.equal(Object.values(power.system.activities)[0].flags['nix-module'].vestigePower, form);
    const bond = d.items.find(i => i.flags['nix-module'].identifier === 'vestigePactBond');
    assert.deepEqual(bond.effects[0].system.changes.map(c => c.value), ['+4', '+4']);
}
const ca = V.companionActivities({uuid: 'Actor.vest'});
assert.deepEqual(Object.keys(ca).sort(), Object.values(V.ACT).sort());
assert.equal(ca[V.ACT.manifest].type, 'summon');
assert.equal(ca[V.ACT.manifest].profiles[0].uuid, 'Actor.vest');
assert.equal(ca[V.ACT.manifest].bonuses.hp, '', 'no summon HP bonus on top of the built stats');
assert.equal(V.distanceFt({x: 0, y: 0, width: 1, height: 1}, {x: 600, y: 0, width: 1, height: 1}, {size: 100, distance: 5}), 30);
assert.equal(V.distanceFt({x: 0, y: 0, width: 1, height: 1}, {x: 700, y: 0, width: 1, height: 1}, {size: 100, distance: 5}), 35);
console.log('cotrq: all passed');
