// 1.8.0: Shadowfell Shard on / off (automations/fools-journey/bangiras/v14/shadowfell-shard-embedded.js), run with
// a mocked CAT scope: using the shard turns it on (token icon), 0 uses says so and stays off, Metamagic asks nothing
// while off, and a curse spends one use and turns it off.
// usage: node dev/shadowfell-shard.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const CODE = fs.readFileSync(new URL('../automations/fools-journey/bangiras/v14/shadowfell-shard-embedded.js', import.meta.url), 'utf8');
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const SCOPE = ['document', 'workflow', 'actor', 'config', 'options', 'saveId', 'checkId', 'skillId',
    'actorUtils', 'documentUtils', 'effectUtils', 'dialogUtils', 'queryUtils'];
const run = AsyncFn(...SCOPE, CODE);

function world({uses = {max: 5, spent: 0}, equipped = true, attuned = true} = {}) {
    const log = {notes: [], chat: [], dialogs: []};
    const mkActor = name => ({name, uuid: 'Actor.' + name, effects: []});
    const me = mkActor('Bangiras'), foe = mkActor('Vampire'), foe2 = mkActor('Vampire 2');
    const shard = {id: 'shard', uuid: 'Actor.Bangiras.Item.shard', name: 'Shadowfell Shard', img: 's.webp', type: 'equipment',
        system: {equipped, attunement: 'required', attuned, uses: {...uses, get value() { return this.max - this.spent; }}}};
    const getEffect = (a, id) => a.effects.find(e => e.flags?.cat?.identifier === id);
    const scope = {
        actorUtils: {getEffectByIdentifier: getEffect},
        documentUtils: {
            deleteDocument: async e => { for (const a of [me, foe, foe2]) { const i = a.effects.indexOf(e); if (i >= 0) a.effects.splice(i, 1); } },
            update: async (doc, upd) => { if ('system.uses.spent' in upd) doc.system.uses.spent = upd['system.uses.spent']; }
        },
        effectUtils: {createEffects: async (a, list) => { a.effects.push(...list.map(e => structuredClone(e))); return a.effects.slice(-list.length); }},
        dialogUtils: {
            selectTargetDialog: async (title, content, targets) => { log.dialogs.push(content); return {result: targets[1], skip: false}; },
            buttonDialog: async (title, content) => { log.dialogs.push(content); return 'wis'; }
        },
        queryUtils: {firstOwner: () => 'p1'}
    };
    globalThis.game = {user: {id: 'p1'}, modules: {get: () => ({api: {targetPreview: {TAG: '<span data-nix-target-preview hidden></span>'}}})}};
    globalThis.ui = {notifications: {info: m => log.notes.push(m), warn: m => log.notes.push(m)}};
    globalThis.ChatMessage = {create: async d => log.chat.push(d.content), getSpeaker: () => ({})};
    globalThis.CONST = {ACTIVE_EFFECT_SHOW_ICON: {NEVER: 0, CONDITIONAL: 1, ALWAYS: 2}};
    globalThis.CONFIG = {DND5E: {abilities: {str: {label: 'Strength'}, wis: {label: 'Wisdom'}}}};
    const tok = a => ({actor: a, document: {name: a.name, actor: a}});
    const roll = item => run(shard, {item, actor: me, targets: new Set([tok(foe), tok(foe2)]), token: {document: {name: 'Bangiras'}}},
        me, ...SCOPE.slice(3).map(k => scope[k]));
    const metamagic = {id: 'mm', type: 'feat', name: 'Metamagic: Twinned Spell', system: {type: {subtype: 'metamagic'}}};
    const spell = {id: 'hm', type: 'spell', name: 'Hold Monster', system: {}};
    return {log, me, foe, foe2, shard, getEffect, roll, metamagic, spell};
}

// ---- off: Metamagic + spell ask nothing
{
    const w = world();
    await w.roll(w.metamagic);
    await w.roll(w.spell);
    assert.equal(w.log.dialogs.length, 0, 'off: no curse offered');
    assert.equal(w.me.effects.length, 0, 'off: not even primed');
    assert.equal(w.shard.system.uses.spent, 0);
}

// ---- use the shard: on, with a token icon
{
    const w = world({uses: {max: 5, spent: 2}});
    await w.roll(w.shard);
    const on = w.getEffect(w.me, 'shadowfellShardOn');
    assert.ok(on, 'on effect created');
    assert.equal(on.showIcon, 2, 'token icon always shown');
    assert.match(on.name, /Shadowfell Shard: On/);
    assert.equal(w.shard.system.uses.spent, 2, 'turning it on spends nothing');
    assert.match(w.log.chat.at(-1), /3\/5 uses left/);

    // Metamagic primes, the spell offers the curse: one use spent, shard off
    await w.roll(w.metamagic);
    assert.ok(w.getEffect(w.me, 'shadowfellShardPrimed'), 'primed by the Metamagic option');
    await w.roll(w.spell);
    assert.equal(w.log.dialogs.length, 2, 'picker + ability');
    assert.match(w.log.dialogs[0], /data-nix-target-preview/, 'the picker asks for the target marker preview');
    assert.equal(w.shard.system.uses.spent, 3, 'the curse spends one use');
    assert.equal(w.getEffect(w.me, 'shadowfellShardOn'), undefined, 'the curse turns the shard off');
    assert.equal(w.getEffect(w.me, 'shadowfellShardPrimed'), undefined);
    const curse = w.getEffect(w.foe2, 'shadowfellShardCurse');
    assert.ok(curse, 'the picked creature ({result} of the picker) is cursed');
    assert.equal(curse.flags.world.shadowfellCurse.ability, 'wis');
    assert.equal(curse.flags.cat.embeddedMacros.length, 6, 'next check + next save (save / check / skill)');

    // a second Metamagic spell: off again, nothing asked
    await w.roll(w.metamagic);
    await w.roll(w.spell);
    assert.equal(w.log.dialogs.length, 2, 'after the curse: no new offer');
}

// ---- no uses left: says so, stays off
{
    const w = world({uses: {max: 5, spent: 5}});
    await w.roll(w.shard);
    assert.equal(w.getEffect(w.me, 'shadowfellShardOn'), undefined, '0 uses: stays off');
    assert.match(w.log.notes.at(-1), /no uses left/);
}

// ---- not attuned: says so, stays off
{
    const w = world({attuned: false});
    await w.roll(w.shard);
    assert.equal(w.getEffect(w.me, 'shadowfellShardOn'), undefined);
    assert.match(w.log.notes.at(-1), /equipped and attuned/);
}

// ---- using it again while on turns it off
{
    const w = world();
    await w.roll(w.shard);
    await w.roll(w.metamagic);
    await w.roll(w.shard);
    assert.equal(w.getEffect(w.me, 'shadowfellShardOn'), undefined, 'second use: off');
    assert.equal(w.getEffect(w.me, 'shadowfellShardPrimed'), undefined, 'and not primed');
    assert.match(w.log.notes.at(-1), /is off/);
}

console.log('shadowfell-shard: all passed');
