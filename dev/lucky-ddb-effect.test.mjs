// 1.8.0: the Lucky (2024) installers take D&D Beyond's 2014 reroll off the Lucky feat (Nix 2026-12-10, Petra, v14):
// every flags.midi-qol.optional.lucky.* change goes from the feat's own effects (v14 system.changes, v13 changes),
// an effect left with none is deleted, other effects and other changes stay, and the report names the actor.
// Runs world/v14/install-lucky.js and world/install-lucky.js against a mocked world.
// usage: node dev/lucky-ddb-effect.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const src = p => fs.readFileSync(new URL('../automations/fools-journey/world/' + p, import.meta.url), 'utf8');
const getProperty = (o, p) => String(p).split('.').reduce((x, k) => x?.[k], o);
const setProperty = (o, p, v) => { const ks = String(p).split('.'); const last = ks.pop(); ks.reduce((x, k) => (x[k] ??= {}), o)[last] = v; };
globalThis.foundry = {utils: {deepClone: o => structuredClone(o), getProperty, setProperty,
    mergeObject: (a, b) => ({...a, ...b})}};
globalThis.CONST = {ACTIVE_EFFECT_MODES: {ADD: 2, OVERRIDE: 5}};

// D&D Beyond's "Luck Point" effect, as on exports/v14/petra.json and valintina.json (2026-12-10).
const DDB = [
    {key: 'flags.midi-qol.optional.lucky.attack.all', mode: 0, value: 'reroll-kh'},
    {key: 'flags.midi-qol.optional.lucky.label', mode: 0, value: 'Lucky'},
    {key: 'flags.midi-qol.optional.lucky.save.all', mode: 0, value: 'reroll-kh'},
    {key: 'flags.midi-qol.optional.lucky.check.all', mode: 0, value: 'reroll-kh'},
    {key: 'flags.midi-qol.optional.lucky.count', mode: 0, value: 'ItemUses.Lucky'}
];
const OTHER = {key: 'system.attributes.init.bonus', mode: 2, value: '1'};
const OTHER_OPTIONAL = {key: 'flags.midi-qol.optional.bardic.attack.all', mode: 0, value: '1d6'};

function world(v14) {
    const log = {chat: [], deleted: []};
    const changesOf = e => (v14 ? e.system.changes : e.changes);
    const effect = (id, name, changes) => {
        const e = {id, name, ...(v14 ? {system: {changes}} : {changes})};
        e.update = async u => { if (v14) e.system.changes = u['system.changes']; else e.changes = u.changes; };
        return e;
    };
    const effects = [
        effect('e1', 'Luck Point', structuredClone(DDB)),
        effect('e2', 'Mixed', [structuredClone(DDB[0]), OTHER, OTHER_OPTIONAL]),
        effect('e3', 'Unrelated', [OTHER])
    ];
    const activities = [];
    const lucky = {type: 'feat', name: 'Lucky', img: 'l.webp', flags: {}, effects,
        system: {type: {value: ''}, description: {value: ''}, uses: {spent: 0}, activities: {get contents() { return activities; }}},
        update: async u => { for (const [k, v] of Object.entries(u)) if (!k.includes('-=')) setProperty(lucky, k, v); },
        setFlag: async (scope, key, value) => setProperty(lucky, 'flags.' + scope + '.' + key, value),
        unsetFlag: async () => {},
        createActivity: async (type, data) => {
            const act = {id: 'a' + activities.length, type, ...data, flags: {},
                update: async u => { for (const [k, v] of Object.entries(u)) setProperty(act, k, v); }};
            activities.push(act);
        },
        deleteEmbeddedDocuments: async (type, ids) => {
            assert.equal(type, 'ActiveEffect');
            for (const id of ids) { log.deleted.push(id); effects.splice(effects.findIndex(e => e.id === id), 1); }
        }
    };
    const petra = {name: 'Petra', items: [lucky], system: {attributes: {prof: 4}}};
    lucky.actor = petra;
    lucky.parent = petra;
    globalThis.game = {user: {id: 'gm'}, actors: [petra], scenes: []};
    globalThis.ChatMessage = {create: async d => { log.chat.push(d.content); }};
    return {log, effects, changesOf};
}

for (const [label, file, v14] of [['v14', 'v14/install-lucky.js', true], ['v13', 'install-lucky.js', false]]) {
    const w = world(v14);
    await AsyncFn(src(file))();
    // Only D&D Beyond's effect is gone; the other two are left.
    assert.deepEqual(w.log.deleted, ['e1'], label + ': empty effect deleted');
    assert.deepEqual(w.effects.map(e => e.name), ['Mixed', 'Unrelated'], label);
    assert.deepEqual(w.changesOf(w.effects[0]), [OTHER, OTHER_OPTIONAL], label + ': other changes (and other optional.*) kept');
    assert.deepEqual(w.changesOf(w.effects[1]), [OTHER], label + ': unrelated effect untouched');
    const report = w.log.chat.at(-1);
    assert.match(report, /Removed D&amp;D Beyond's Lucky reroll/, label);
    assert.match(report, /Petra: "Luck Point" \(5 changes removed, effect deleted\), "Mixed" \(1 change removed\)/, label);
    // Our own Lucky is still set up.
    assert.ok(w.log.chat.at(-1).includes('Luck Point: Advantage'), label);
    // Re-running changes nothing more and reports nothing removed.
    await AsyncFn(src(file))();
    assert.deepEqual(w.log.deleted, ['e1'], label + ': second run');
    assert.doesNotMatch(w.log.chat.at(-1), /Removed D&amp;D Beyond/, label + ': second run report');
}

console.log('lucky-ddb-effect: all passed');
