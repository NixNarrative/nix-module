// 1.8.1: the world installer "Chris's Premades 1 / CAT conditions (v14)" copies flags.chris-premades.conditions AND
// flags.cat.conditions (which CAT 1.0.0 stopped reading) into the effect's statuses, on item and actor effects.
// usage: node dev/cpr1-conditions.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeActor, log} from './fixtures/item-mocks.mjs';

const body = fs.readFileSync(new URL('../automations/fools-journey/world/v14/install-cpr1-conditions.js', import.meta.url), 'utf8');
const run = new (Object.getPrototypeOf(async function () {}).constructor)(body);
const fx = (name, flags, statuses = []) => ({name, flags, statuses: new Set(statuses)});
const peri = makeActor({name: 'Peri', items: [{name: 'Wild Surge', type: 'feat', flags: {},
    effects: [fx('Bolt of Light: Blinded', {cat: {conditions: ['Blinded']}})]}],
    effects: [fx('Turned', {cat: {conditions: ['frightened', 'incapacitated']}}, ['frightened'])]});
const vina = makeActor({name: 'Vina', items: [{name: 'Hold Person', type: 'spell', flags: {},
    effects: [fx('Held', {'chris-premades': {conditions: ['Paralyzed']}, cat: {conditions: ['paralyzed']}}),
        fx('Apathy', {cat: {conditions: ['reaction']}}), fx('Plain', {})]}]});
// statuses come back as an array from update(); keep Sets for the installer's "have" check
for (const a of [peri, vina]) for (const e of [...a.effects, ...[...a.items].flatMap(i => [...i.effects])]) {
    const up = e.update; e.update = async d => { await up(d); if (Array.isArray(e.statuses)) e.statuses = new Set(e.statuses); return e; };
}
const actors = [peri, vina];
globalThis.game = {actors: {forEach: f => actors.forEach(f)}, scenes: [], user: {id: 'gm'}};
globalThis.CONFIG = {statusEffects: [], DND5E: {conditionTypes: {}}};
await run();
const item = (a, n) => [...a.items][0].effects.find(e => e.name === n);
assert.deepEqual([...item(peri, 'Bolt of Light: Blinded').statuses], ['blinded'], 'flags.cat.conditions on an item effect');
assert.deepEqual([...peri.effects.find(e => e.name === 'Turned').statuses].sort(), ['frightened', 'incapacitated'], 'actor effect, only the missing one added');
assert.deepEqual([...item(vina, 'Held').statuses], ['paralyzed'], 'both flags, no duplicate');
assert.deepEqual([...item(vina, 'Apathy').statuses], [], 'not a status: left alone');
assert.deepEqual([...item(vina, 'Plain').statuses], []);
assert.match(log.chat.at(-1), /Apathy \(reaction\)/);
// re-run: nothing more to add
await run();
assert.match(log.chat.at(-1), /Nothing to add/);
console.log('cpr1-conditions: all passed');
