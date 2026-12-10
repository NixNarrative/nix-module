// 1.8.0: Styx's Apathy on v14 (scripts/court/illrigger-features.mjs): no reactions from the moment it lands until the
// end of the target's next turn, through dnd5e's "no reactions" icon (Midi / CAT / Gambit's opportunity attacks).
// node dev/styx-apathy.test.mjs
import assert from 'node:assert/strict';
const calls = [];
globalThis.game = {combat: {started: true, round: 3, turn: 1, previous: {round: 3, turn: 0}}, user: {id: 'gm', isGM: true}};
globalThis.cat = {utils: {
    documentUtils: {update: async (d, u) => { calls.push(['update', u]); if (u.img) d.img = u.img; if (u['flags.nix-module.styx']) d.flags['nix-module'] = {styx: u['flags.nix-module.styx']}; },
        deleteDocument: async d => calls.push(['delete', d.name])},
    actorUtils: {setReactionUsed: async a => calls.push(['reactionUsed', a.name])}}};
globalThis.MidiQOL = {removeReactionUsed: async (a, force) => calls.push(['reactionFree', a.name, force])};
globalThis.Hooks = {on: () => 1, once: () => 1};
const F = await import('../scripts/court/illrigger-features.mjs');
const M = F.MACROS.interdictBoonStyxsApathyEffect;
const run = async (list, pass, args) => { for (const m of list.filter(x => x.pass === pass)) await m.macro(args); };

// Lands during Father Octavian's turn (round 3, turn 1) on Vina.
const vina = {name: 'Vina'};
const eff = {name: 'Interdict Boons: Styx\'s Apathy', img: 'icons/old.webp', parent: vina, flags: {}};
await run(M.effect, 'created', {document: eff});
assert.equal(eff.img, F.NO_REACTIONS_ICON, 'no-reactions icon at once (Gambit / Midi / CAT read it)');
assert.deepEqual(eff.flags['nix-module'].styx, {round: 3, turn: 1});
assert.ok(calls.some(c => c[0] === 'reactionUsed'), 'reaction marked used as it lands');

// Her own turn (round 3, turn 2): reaction used again at its start; at its end the effect goes and the reaction is back.
calls.length = 0;
await run(M.combat, 'actorTurnStart', {document: eff, round: 3, turn: 2});
assert.deepEqual(calls, [['reactionUsed', 'Vina']]);
calls.length = 0;
await run(M.combat, 'actorTurnEnd', {document: eff, round: 3, turn: 2});
assert.deepEqual(calls, [['reactionFree', 'Vina', true], ['delete', eff.name]], 'ends at the end of her next turn');

// Lands on her own turn (round 4, turn 2): that turn's end keeps it; her next turn's end removes it.
calls.length = 0;
const eff2 = {name: 'Styx 2', img: F.NO_REACTIONS_ICON, parent: vina, flags: {'nix-module': {styx: {round: 4, turn: 2}}}};
await run(M.combat, 'actorTurnEnd', {document: eff2, round: 4, turn: 2});
assert.deepEqual(calls, [], 'the turn it landed in does not count');
await run(M.combat, 'actorTurnEnd', {document: eff2, round: 5, turn: 2});
assert.equal(calls.at(-1)[0], 'delete');

// Out of combat: 12 s, no reaction flag.
game.combat = null; calls.length = 0;
const eff3 = {name: 'Styx 3', img: 'x', parent: vina, flags: {}};
await run(M.effect, 'created', {document: eff3});
assert.deepEqual(calls[0][1].duration, {seconds: 12});
assert.ok(!calls.some(c => c[0] === 'reactionUsed'));

assert.equal(F.styxEndsNow({round: 1, turn: 0}, 1, 0), false);
assert.equal(F.styxEndsNow({round: 1, turn: 0}, 2, 0), true);
assert.equal(F.styxEndsNow(undefined, 1, 0), true);
console.log('styx-apathy.test: all passed');
