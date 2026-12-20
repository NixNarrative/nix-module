// 1.8.0: Counterspell asks once per cast, not once per Eldritch Blast beam / Scorching Ray ray (Nix 2026-12-10, v14).
// Runs the v14 installers (Counterspell, Eldritch Blast, Scorching Ray) against a mocked world to get the macros
// they write, then runs those macros with a mocked CAT scope: Petra casts at Quez, Bangiras (other side) can counter.
// usage: node dev/counterspell-followup.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
// 1.8.1: the installer macros call nixFast() (registered by Nix Fix at load, scripts/fast-attack.mjs).
import {registerFastAttackGlobal} from '../scripts/fast-attack.mjs';
registerFastAttackGlobal();

const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const src = p => fs.readFileSync(new URL('../automations/fools-journey/world/v14/' + p, import.meta.url), 'utf8');
const getProperty = (o, p) => String(p).split('.').reduce((x, k) => x?.[k], o);
const setProperty = (o, p, v) => { const ks = String(p).split('.'); const last = ks.pop(); ks.reduce((x, k) => (x[k] ??= {}), o)[last] = v; };
globalThis.foundry = {utils: {deepClone: o => structuredClone(o), getProperty, setProperty}};

// ---- Run an installer and return the macro it writes on the named spell ---------------------------
async function installedMacro(file, spell) {
    let written;
    const item = {type: 'spell', name: spell, flags: {cat: {}}, getFlag: () => undefined,
        system: {activities: {contents: [{id: 'cast', type: 'utility'}, {id: 'beam', type: 'attack'}]}},
        update: async u => { written = u['flags.cat.embeddedMacros']; }};
    const actor = {name: 'Petra', uuid: 'Actor.Petra', items: [item]};
    globalThis.game = {user: {id: 'gm'}, actors: [actor], scenes: []};
    globalThis.ChatMessage = {create: async () => {}};
    await AsyncFn(src(file))();
    return written.at(-1).macros[0].macro;
}
const CS = await installedMacro('install-counterspell.js', 'Counterspell');
const EB = await installedMacro('install-eldritch-blast.js', 'Eldritch Blast');
const SR = await installedMacro('install-scorching-ray.js', 'Scorching Ray');

// ---- A table: Petra (caster, has Counterspell), Bangiras (other side, Counterspell), Quez (target) ---
function table({answers = {}, rolls = {}} = {}) {
    const log = {dialogs: [], hooks: [], chat: [], beams: []};
    const counterspell = () => ({type: 'spell', name: 'Counterspell', system: {method: 'spell', uses: {}}});
    const mk = (name, disposition, cs) => {
        const actor = {name, uuid: 'Actor.' + name, type: 'character', items: cs ? [counterspell()] : [],
            system: {spells: {spell3: {value: 2, max: 2}}, attributes: {spellcasting: 'int', prof: 3}, abilities: {int: {mod: 4}}, details: {level: 5}}};
        const tok = {actor, document: {uuid: 'Token.' + name, name, disposition}, center: {x: 0, y: 0}, visible: true};
        tok.document.object = tok;
        return tok;
    };
    const petra = mk('Petra', -1, true), bangiras = mk('Bangiras', 1, true), quez = mk('Quez', 1, false);
    const scope = {
        workflowUtils: {
            // CAT 0.1.11 / 0.1.13 (utilities/workflowUtils.mjs)
            getWorkflowProperty: (wf, p) => getProperty(wf, 'workflowOptions.cat.' + p),
            setWorkflowProperty: (wf, p, v) => setProperty(wf, 'workflowOptions.cat.' + p, v),
            isSustainedRoll: wf => {
                if (getProperty(wf, 'workflowOptions.cat.allowSustainedRoll')) return false;
                if (['workflowOptions.isOverTime', 'activity.isOverTimeFlag', 'activity.midiProperties.automationOnly'].some(p => getProperty(wf, p))) return true;
                return wf.item?.type === 'spell' && !wf.activity?.consumption?.spellSlot;
            },
            getCastLevel: wf => wf.castData?.castLevel,
            syntheticActivityRoll: async (activity, targets, opts) => { log.beams.push({activity, targets, opts}); return {hitTargets: new Set(targets)}; }
        },
        dialogUtils: {
            buttonDialog: async (title, content, choices, {userId}) => {
                log.dialogs.push(userId);
                const a = answers[userId];
                if (a === 'timeout') throw new Error('query timed out');
                return a ?? false;
            },
            confirm: async () => false,
            // Scorching Ray offers every creature in range: all rays to the first (the one targeted).
            selectTargetDialog: async (title, content, docs, {maxAmount}) => ({result: [{document: docs[0], value: maxAmount}], skip: false})
        },
        tokenUtils: {getDistance: () => 30},
        actorUtils: {hasUsedReaction: () => false, setReactionUsed: async () => {}, getLevelOrCR: a => a.system.details.level},
        documentUtils: {update: async (doc, u) => { for (const [k, v] of Object.entries(u)) setProperty(doc, k, v); }, deleteDocument: async () => {}},
        effectUtils: {getConcentrationEffect: () => null},
        queryUtils: {firstOwner: a => 'u-' + a.name},
        itemUtils: {},
        // rolls[name]: the d20, or {d20, total} to set the total too.
        nixRoll: async (formula, {actor}) => {
            const x = rolls[actor.name] ?? 10, r = x.d20 ?? x;
            return {total: x.total ?? r + 7, dice: [{results: [{result: r, active: true}]}], toMessage: async () => {}};
        }
    };
    globalThis.canvas = {tokens: {placeables: [petra, bangiras, quez]}, dimensions: {size: 100, distance: 5}};
    globalThis.MidiQOL = {canSee: () => true, checkIncapacitated: () => false, computeDistance: () => 30};
    globalThis.game = {user: {id: 'gm'}, combat: null, modules: {get: id => (id === 'cat' ? {active: true} : undefined)},
        settings: {get: (m, k) => m === 'cat' && k === 'manualRollsEnabled'}};
    globalThis.CONFIG = {Dice: {fulfillment: {methods: {}}}};
    globalThis.ChatMessage = {create: async d => { log.chat.push(d.content); }, getSpeaker: () => ({}), getWhisperRecipients: () => [{id: 'gm'}]};
    globalThis.Hooks = {callAll: (name, wf) => log.hooks.push(name)};
    globalThis.ui = {notifications: {warn: () => {}}};
    const names = Object.keys(scope);
    const run = (code, workflow) => AsyncFn('workflow', ...names, code)(workflow, ...names.map(n => scope[n]));
    const spell = (name, level, bolt) => {
        const cast = {id: 'cast', type: 'utility', consumption: {spellSlot: true}, flags: {}};
        const beam = {id: 'beam', type: 'attack', consumption: {spellSlot: bolt.spellSlot}, flags: {cat: {hidden: bolt.hidden}}};
        return {item: {type: 'spell', name, uuid: 'Item.' + name, system: {level, activities: {contents: [cast, beam]}, range: {value: 120}}}, cast, beam};
    };
    // Petra's v14 Eldritch Blast (exports/v14/petra.json): Beam spends a slot and is hidden by CAT.
    const eb = spell('Eldritch Blast', 0, {spellSlot: true, hidden: true});
    // Father Octavian's Scorching Ray (exports/v14/octavian.json) has spellSlot false; this one doesn't, so only the
    // nixRay mark (or the hidden flag) can skip it.
    const sr = spell('Scorching Ray', 2, {spellSlot: true, hidden: false});
    const castWf = (s, extra = {}) => ({item: s.item, activity: s.cast, actor: petra.actor, token: petra,
        targets: new Set([quez]), castData: {castLevel: s.item.system.level}, workflowOptions: {}, outcome: 'ok',
        refunds: 0, refundConsumption: async function () { this.refunds++; }, ...extra});
    // A beam / ray workflow as Midi builds it from syntheticActivityRoll's options (MidiActivityMixin: workflowOptions
    // = {...midiOptions, ...midiOptions.workflowOptions}).
    const childWf = (s, opts) => ({item: s.item, activity: s.beam, actor: petra.actor, token: petra, targets: new Set([quez]),
        castData: {castLevel: s.item.system.level}, outcome: 'ok',
        workflowOptions: {...opts.options, ...opts.options.workflowOptions, workflowOptions: undefined}});
    return {log, run, eb, sr, castWf, childWf};
}

// 1. A normal cast asks once (Bangiras declines); running the pass again on the same workflow asks nothing.
{
    const t = table();
    const wf = t.castWf(t.eb);
    assert.equal(await t.run(CS, wf), undefined);
    assert.deepEqual(t.log.dialogs, ['u-Bangiras']);
    await t.run(CS, wf);
    assert.equal(t.log.dialogs.length, 1, 'one check per cast');
    assert.match(t.log.chat.at(-1), /Bangiras: declined/);
}

// 2. Eldritch Blast: the beams carry workflowOptions.cat.nixBeam (0 too) and Counterspell asks nothing for them.
{
    const t = table();
    const wf = t.castWf(t.eb);
    await t.run(CS, wf);
    await t.run(EB, wf);
    assert.equal(t.log.beams.length, 2, 'level 5: two beams');
    t.log.beams.forEach((b, i) => assert.equal(b.opts.options.workflowOptions.cat.nixBeam, i));
    assert.equal(t.log.beams[0].opts.options.workflowOptions.targetConfirmation, 'none');
    for (const b of t.log.beams) await t.run(CS, t.childWf(t.eb, b.opts));
    assert.deepEqual(t.log.dialogs, ['u-Bangiras'], 'only the cast asked');
}

// 3. Scorching Ray: rays carry workflowOptions.cat.nixRay; a ray that spends a slot and isn't hidden still isn't asked.
{
    const t = table();
    const wf = t.castWf(t.sr);
    await t.run(CS, wf);
    await t.run(SR, wf);
    assert.equal(t.log.beams.length, 3, '2nd level: three rays');
    t.log.beams.forEach((b, i) => assert.equal(b.opts.options.workflowOptions.cat.nixRay, i));
    for (const b of t.log.beams) await t.run(CS, t.childWf(t.sr, b.opts));
    assert.deepEqual(t.log.dialogs, ['u-Bangiras']);
}

// 4. A hidden non-first spell activity without any mark (an Eldritch Blast installed before 1.8.0) isn't asked;
//    a non-first activity that is neither hidden nor slot-free (a real second way to cast) still is.
{
    const t = table();
    await t.run(CS, {...t.castWf(t.eb), activity: t.eb.beam});
    assert.equal(t.log.dialogs.length, 0, 'hidden beam');
    await t.run(CS, {...t.castWf(t.sr), activity: t.sr.beam});
    assert.deepEqual(t.log.dialogs, ['u-Bangiras'], 'visible second cast activity');
}

// 5. Subtle Spell: nobody is asked.
{
    const t = table();
    await t.run(CS, t.castWf(t.eb, {nixSubtle: true}));
    assert.equal(t.log.dialogs.length, 0);
}

// 6. Bangiras counters the cast; Petra may counter his Counterspell (chain) and declines. The cast is cancelled
//    (macro returns true, nixCounterspelled hook) and neither the beams nor the rays fire.
for (const which of ['eb', 'sr']) {
    const t = table({answers: {'u-Bangiras': 'spell3'}, rolls: {Bangiras: 15, Petra: 5}});
    const wf = t.castWf(t[which]);
    assert.equal(await t.run(CS, wf), true, 'countered');
    assert.deepEqual(t.log.dialogs, ['u-Bangiras', 'u-Petra'], 'chain: Petra asked about his Counterspell');
    assert.equal(wf.nixCounterspelled, true);
    assert.deepEqual(t.log.hooks, ['nixCounterspelled']);
    assert.equal(wf.workflowOptions.cat.keepConsumption, true, 'slot lost');
    await t.run(which === 'eb' ? EB : SR, wf);
    assert.equal(t.log.beams.length, 0, 'no beams / rays after a counter');
    // Midi 14.7.1 / 14.7.2: the cancelled cast goes to RollFinished with outcome "cancelled", without our flag too.
    const t2 = table();
    await t2.run(which === 'eb' ? EB : SR, t2.castWf(t2[which], {outcome: 'cancelled'}));
    assert.equal(t2.log.beams.length, 0);
}

// 7. The prompt times out on the caster's side (CAT's query throws): the check ends cleanly, nothing countered.
{
    const t = table({answers: {'u-Bangiras': 'timeout'}});
    const wf = t.castWf(t.eb);
    assert.equal(await t.run(CS, wf), undefined);
    assert.match(t.log.chat.at(-1), /Bangiras: no answer in time/);
    await t.run(EB, wf);
    for (const b of t.log.beams) await t.run(CS, t.childWf(t.eb, b.opts));
    assert.deepEqual(t.log.dialogs, ['u-Bangiras'], 'no second prompt');
}

// 8. Refunds (Midi 14.7: CAT doesn't refund a cancelled use): a won counter keeps the slot spent; a tie and a
//    natural-20 upset give the caster's slot back once, through Midi's own refund.
for (const [label, rolls, refunds] of [
    ['won', {Bangiras: 15, Petra: 5}, 0],
    ['tie', {Bangiras: {d20: 10, total: 20}, Petra: {d20: 13, total: 20}}, 1],
    ['nat 20 upset', {Bangiras: {d20: 20, total: 27}, Petra: {d20: 19, total: 30}}, 1]
]) {
    const t = table({answers: {'u-Bangiras': 'spell3'}, rolls});
    const wf = t.castWf(t.eb);
    assert.equal(await t.run(CS, wf), true, label + ': countered');
    assert.equal(wf.refunds, refunds, label + ': refunds');
    assert.equal(wf.workflowOptions.cat?.keepConsumption, refunds ? undefined : true, label + ': keepConsumption');
}

console.log('counterspell-followup: all passed');
