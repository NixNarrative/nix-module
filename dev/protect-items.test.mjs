// 1.8.1: which items the Mass Apply protector marks (scripts/protect-items.mjs).
// usage: node dev/protect-items.test.mjs
import assert from 'node:assert/strict';
import {makeActor, makeItem} from './fixtures/item-mocks.mjs';
const P = await import('../scripts/protect-items.mjs');

const item = (name, flags = {}, extra = {}) => ({name, type: 'feat', flags, system: {activities: extra.activities ?? {}}, effects: extra.effects ?? []});
const cases = [
    ['CAT embedded macros', item('Goad', {cat: {embeddedMacros: [{name: 'x'}]}}), true],
    ['CAT macro ref to Nix Fix', item('Hellsight', {cat: {macros: {roll: [{source: 'nix-module', identifier: 'hellsight'}]}}}), true],
    ['Nix Fix flag', item('Sun Stone Amulet', {'nix-module': {identifier: 'sunStoneAmulet'}}), true],
    ['world nix flag', item('Twin Blades', {world: {nixTwinBond: true}}), true],
    ['activity with embedded macros', item('Cloak', {}, {activities: {BDmgHI7ZmWxJhf6T: {flags: {cat: {embeddedMacros: [{name: 'Grip'}]}}}}}), true],
    ['effect with Nix Fix flag', item('Rage', {}, {effects: [{name: 'Red Rage', flags: {'nix-module': {aura: 1}}}]}), true],
    ['plain Chris\'s Premades item', item('Sneak Attack', {cat: {automation: {source: 'chris-premades'}, macros: {roll: [{source: 'chris-premades', identifier: 'sneakAttack'}]}}}), false],
    ['empty embedded list', item('Longsword', {cat: {embeddedMacros: []}}), false],
    ['other world flag', item('Rope', {world: {somethingElse: 1}}), false]
];
const actor = makeActor({name: 'Test', items: cases.map(c => c[1])});
for (const [label, , want] of cases) assert.equal(P.carriesNixCode(actor.items.find(i => i.name === cases.find(c => c[0] === label)[1].name)), want, label);
assert.equal(P.carriesNixCode({documentName: 'Actor', flags: {'nix-module': {x: 1}}}), false, 'items only');

// marks only Nix Fix items, once
await actor.items.find(i => i.name === 'Twin Blades').update({'flags.cat.ignoreItem': true});
const marked = await P.protectItems([...actor.items]);
assert.deepEqual(marked.sort(), ['Cloak', 'Goad', 'Hellsight', 'Rage', 'Sun Stone Amulet']);
assert.equal(actor.items.find(i => i.name === 'Sneak Attack').flags.cat.ignoreItem, undefined, 'Chris\'s Premades items still mass-apply');
assert.deepEqual(await P.protectItems([...actor.items]), [], 're-run marks nothing new');

// world: sidebar actors, unlinked tokens, the Items sidebar
const linked = makeActor({name: 'Linked', items: [item('Goad', {cat: {embeddedMacros: [{name: 'x'}]}})]});
const tokenActor = Object.assign(makeActor({name: 'Ogre', items: [item('Brute', {world: {nixBrute: 1}})]}), {isToken: true, token: {parent: {name: 'Castle'}}});
const loose = makeItem(item('Hide of the Wild Guardian', {'nix-module': {identifier: 'hideWildGuardian'}}), null);
globalThis.game = {actors: [linked], scenes: [{tokens: [{actorLink: false, actor: tokenActor}, {actorLink: true, actor: linked}]}], items: [loose]};
const report = await P.protectWorld();
assert.deepEqual(report.map(r => [r.actor, r.where, r.marked, r.already]), [['Linked', 'sidebar', ['Goad'], 0],
    ['Ogre', 'token on Castle', ['Brute'], 0], ['Items sidebar', 'items', ['Hide of the Wild Guardian'], 0]]);
const again = await P.protectWorld();
assert.deepEqual(again.map(r => [r.marked.length, r.already]), [[0, 1], [0, 1], [0, 1]]);

// the runner: uuids an installer touched -> their items (effects / activities walk up to the item)
const eff = {documentName: 'ActiveEffect', parent: null};
const fresh = makeItem(item('Awe', {cat: {embeddedMacros: [{name: 'Awe'}]}}), linked);
fresh.uuid = 'Actor.x.Item.awe'; eff.parent = fresh;
globalThis.fromUuidSync = u => ({'Actor.x.Item.awe.ActiveEffect.e': eff, 'Actor.x.Item.awe': fresh}[u] ?? null);
assert.deepEqual(await P.protectTouched(['Actor.x.Item.awe.ActiveEffect.e', 'Actor.x.Item.awe', 'Actor.gone']), ['Awe']);

console.log('protect-items: all passed');
