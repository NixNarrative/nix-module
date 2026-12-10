// 1.8.0: Twinned Spell with two creatures already targeted (v14 Sorcerer core, H.twinSplit / H.cast). Midi refuses a
// cast with more targets than the spell's own count before any macro runs, so the second creature is taken off and
// stored on the primed Twinned effect; a cast that never starts (use() resolves false) puts it back and refunds 1 SP.
// The helpers are read out of the installer itself (automations/court-of-ravenloft/world/v14/install-sorcerer-core.js).
// usage: node dev/twinned-split.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../automations/court-of-ravenloft/world/v14/install-sorcerer-core.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('(function nixSorcerer14() {');
const b = src.indexOf('\n})();\n', a);
assert.ok(a > 0 && b > a, 'H found in the installer');
const H_SRC = src.slice(a, b + 3);    // "(function nixSorcerer14() {...})"

const getProperty = (o, p) => String(p).split('.').reduce((x, k) => x?.[k], o);
const setProperty = (o, p, v) => { const ks = String(p).split('.'); const last = ks.pop(); const t = ks.reduce((x, k) => (x[k] ??= {}), o); t[last] = v; };
const notes = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

function world({targetIds = ['A', 'B'], useResult = false, consumePrimed = false} = {}) {
    const targets = new Set();
    const tok = id => ({id, actor: {name: id}, document: {uuid: 'Scene.s.Token.' + id, name: 'Token ' + id},
        setTarget(on) { if (on) targets.add(this); else targets.delete(this); }});
    const toks = Object.fromEntries(['A', 'B', 'C'].map(id => [id, tok(id)]));
    for (const id of targetIds) targets.add(toks[id]);
    const effects = [];
    const points = {name: 'Sorcery Points', type: 'feat', system: {uses: {spent: 3, max: 10}}};
    const twinnedItem = {name: 'Twinned Spell', type: 'feat', system: {activities: {contents: [{consumption: {targets: [{type: 'itemUses', value: 1}]}}]}}};
    const caster = {name: 'Bangiras', items: {find: f => [points, twinnedItem].find(f), get: () => null}, effects: {find: f => effects.find(f)}};
    const documentUtils = {
        update: async (doc, upd) => { for (const [k, v] of Object.entries(upd)) {
            if (k.includes('-=')) { const ks = k.split('.'); delete getProperty(doc, ks.slice(0, -1).join('.'))?.[ks.at(-1).slice(2)]; }
            else setProperty(doc, k, v); } },
        deleteDocument: async doc => { const i = effects.indexOf(doc); if (i >= 0) effects.splice(i, 1); },
        getEffectByIdentifier: (act, id) => effects.find(e => e.flags?.cat?.identifier === id)
    };
    const spell = {name: 'Hold Monster', system: {activities: {contents: [{
        use: async () => { if (consumePrimed) effects.splice(0, effects.length); return useResult; }}]}}};
    globalThis.game = {user: {targets, id: 'p1'}, modules: {get: () => null}};
    globalThis.ui = {notifications: {info: m => notes.push(m), warn: m => notes.push(m)}};
    globalThis.foundry = {utils: {deepClone: o => structuredClone(o)}};
    const H = new Function('documentUtils', 'effectUtils', 'dialogUtils', 'queryUtils', 'genericUtils', 'workflow', 'ChatMessage', 'return ' + H_SRC + '();')(
        documentUtils, {}, {}, {firstOwner: () => 'p1'}, {}, {actor: caster}, {create: async () => ({})});
    const primed = {flags: {cat: {identifier: H.MM.twinned.id}}};
    effects.push(primed);
    const wf = {item: twinnedItem, activity: twinnedItem.system.activities.contents[0], actor: caster};
    return {H, toks, targets, effects, points, caster, spell, primed, wf};
}
const ids = s => [...s].map(t => t.id).sort();

// ---- the split itself
{
    const {H, toks} = world();
    const s = H.twinSplit([toks.A, toks.B, toks.C, {id: 'tile'}]);
    assert.equal(s.first, toks.A); assert.equal(s.second, toks.B);
    assert.deepEqual(s.extra, [toks.C], 'a third creature is left out');
    assert.deepEqual(H.twinSplit([toks.A]), {first: toks.A, second: null, extra: []}, 'one target: nothing to split');
}

// ---- cast refused by Midi (use() -> false): second back, primed gone, 1 SP refunded
{
    const w = world({useResult: false});
    await w.H.cast(w.caster, w.spell, () => true, {primedId: w.H.MM.twinned.id, wf: w.wf});
    assert.deepEqual(ids(w.targets), ['A'], 'only the first creature is targeted for the cast');
    assert.equal(w.primed.flags.world.twinnedSecond, 'Scene.s.Token.B', 'the second creature is stored on the primed effect');
    await sleep(400);
    assert.deepEqual(ids(w.targets), ['A', 'B'], 'refused: the second creature is targeted again');
    assert.equal(w.effects.length, 0, 'refused: the primed effect is removed');
    assert.equal(w.points.system.uses.spent, 2, 'refused: the Sorcery Point comes back');
    assert.ok(notes.some(n => /Hold Monster was not cast\. Sorcery Points refunded/.test(n)));
}

// ---- cast went ahead (use() -> results): nothing refunded, the hook will add B back
{
    const w = world({useResult: {message: {}}});
    await w.H.cast(w.caster, w.spell, () => true, {primedId: w.H.MM.twinned.id, wf: w.wf});
    await sleep(400);
    assert.equal(w.points.system.uses.spent, 3, 'cast: no refund');
    assert.deepEqual(ids(w.targets), ['A'], 'cast: B is left to the Twinned hook');
    assert.equal(w.effects.length, 1, 'cast: the primed effect waits for actorPreambleComplete');
}

// ---- use() false but the primed effect was already used: no double refund
{
    const w = world({useResult: false, consumePrimed: true});
    await w.H.cast(w.caster, w.spell, () => true, {primedId: w.H.MM.twinned.id, wf: w.wf});
    await sleep(400);
    assert.equal(w.points.system.uses.spent, 3, 'primed already used: no refund');
}

// ---- only one creature targeted: no split, the picker path stays
{
    const w = world({targetIds: ['A'], useResult: {message: {}}});
    await w.H.cast(w.caster, w.spell, () => true, {primedId: w.H.MM.twinned.id, wf: w.wf});
    assert.equal(w.primed.flags.world, undefined, 'nothing stored');
    assert.deepEqual(ids(w.targets), ['A']);
    await sleep(300);
}

// ---- the Twinned hook reads the stored creature (the macro text, not run here)
assert.match(src, /primed\.flags\?\.world\?\.twinnedSecond/, 'the Twinned hook reads the stored second creature');
assert.match(src, /H\.cast\(me, spell, \(\) => true, \{primedId: P, wf: workflow\}\)/, 'Twinned casts with refund on failure');

console.log('twinned-split: all passed');
