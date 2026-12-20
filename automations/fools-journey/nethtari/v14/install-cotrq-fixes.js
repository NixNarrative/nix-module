// =====================================================================
//  NETHTARI (CotRQ) FIXES, Foundry v14 (dnd5e 6.1, CAT). Nix Fix 1.8.1.
//  Run by Nix Fix after "Nethtari fixes" (or as a Script macro with "Nethtari (CotRQ)" selected, as GM).
//  Safe to re-run: it refreshes what it made and keeps her choices, points spent, attunement and HP.
//
//  1. Raven Queen's Spellbook: created / refreshed on her (legendary, attunement, spellcasting focus,
//     +2 spell attack / +1 spell save DC, spell points as its uses, "Knowledge of Past Lives" activity).
//     Spell points, the slot rows, Magical Cunning and Vestige Recovery's cost: scripts/cotrq.mjs at runtime.
//  2. Knowledge of Past Lives: the first run records her 10 Raven Queen spells as the current list.
//  3. Pearl of Power: 3 spell points while the book is worn, else a Pact Magic slot as before.
//  4. Vestige Companion: her companion actor made / refreshed, her feature's Plutonium summon replaced with
//     Manifest / Command / Strike / Dismiss / Recall / Choose Form. Runtime: scripts/cotrq-vestige.mjs.
// =====================================================================
const actor = canvas.tokens.controlled[0]?.actor ?? game.user.character;
if (!actor) return ui.notifications.warn('Nethtari (CotRQ) fixes: select her token first.');
const api = game.modules.get('nix-module')?.api;
const cq = api?.cotrq, vs = api?.cotrqVestige;
if (!cq || !vs) throw new Error('Nethtari (CotRQ) fixes need Nix Fix 1.8.1 or later on Foundry v14 (api.cotrq missing).');
const report = [];
const lc = s => String(s ?? '').toLowerCase().trim();
const esc = s => foundry.utils.escapeHTML(String(s ?? ''));
const run = fn => 'return await (' + fn.toString() + ')();';
const entry = (name, event, pass, priority, fn) => ({name, event, pass, macros: [{priority, macro: run(fn)}]});
async function setCat(doc, names, add) {
    const list = foundry.utils.deepClone(doc.flags?.cat?.embeddedMacros ?? []).filter(m => !names.includes(m.name));
    await doc.update({'flags.cat.embeddedMacros': list.concat(add)});
}

// Pearl of Power activity: roll / activityRollFinished / 50. Spell points while the book is worn, else a slot.
const pearlUse = async () => {
    const me = workflow.actor;
    const refund = async () => { if (workflow.item.system.uses?.spent > 0) await documentUtils.update(workflow.item, {'system.uses.spent': workflow.item.system.uses.spent - 1}); };
    const cq = game.modules.get('nix-module')?.api?.cotrq;
    const st = cq?.pointsState?.(me);
    if (st) {
        if (st.left >= st.max) {
            await refund();
            return ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}), content: '<b>Pearl of Power:</b> her spell points are full (' + st.left + '/' + st.max + '). Use refunded.'});
        }
        const left = await cq.addPoints(me, 3);
        return ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
            content: '<b>Pearl of Power:</b> ' + me.name + ' regains ' + Math.min(3, st.max - st.left) + ' spell points (' + left + '/' + st.max + ').'});
    }
    const spells = me.system.spells ?? {};
    const pact = spells.pact;
    let key = null;
    if (pact?.max && pact.value < pact.max) key = 'pact';
    else for (let l = 5; l >= 1 && !key; l--) { const s = spells['spell' + l]; if (s?.max && s.value < s.max) key = 'spell' + l; }
    if (!key) {
        await refund();
        return ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
            content: '<b>Pearl of Power:</b> no spent spell slot to regain (pact ' + (pact?.value ?? '?') + '/' + (pact?.max ?? '?') + '). Use refunded.'});
    }
    await documentUtils.update(me, {['system.spells.' + key + '.value']: spells[key].value + 1});
    await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
        content: '<b>Pearl of Power:</b> ' + me.name + ' regains ' + (key === 'pact' ? 'a Pact Magic slot (level ' + (pact.level ?? '?') + ')' : 'a level ' + key.slice(5) + ' slot') + '.'});
};

// ---- 1. Raven Queen's Spellbook ---------------------------------------------------------------
const {item: book, created} = await cq.ensureBook(actor);
const max = Number(book.system.uses?.max) || 0;
report.push('<li>' + esc(book.name) + ': ' + (created ? 'added to her inventory (equipped, <b>not attuned</b>: attune it to switch to spell points).' : 'refreshed (attunement and points kept).')
    + ' Spell points: ' + max + ' (5 per pact slot), back on a short or long rest. While attuned: +2 spell attack, +1 spell save DC, 1st-5th level rows show casts per level.</li>');
const attuned = actor.items.filter(i => i.system?.attuned && i.id !== book.id);
const limit = Number(actor.system.attributes?.attunement?.max) || 3;
if (attuned.length + (book.system.attuned ? 1 : 0) > limit || (!book.system.attuned && attuned.length >= limit))
    report.push('<li><b>Attunement:</b> ' + attuned.length + ' other attuned item(s) (' + attuned.map(i => esc(i.name)).join(', ') + '), limit ' + limit
        + '. Unattune the Pearl of Power to make room for the book.</li>');
if (!actor.items.some(i => cq.isMagicalCunning(i))) report.push('<li><b>Magical Cunning</b> not found (it gives back half her spell points while the book is worn).</li>');
const tome = actor.items.find(i => /pact of the tome/i.test(i.name));
if (tome) report.push('<li>Pact of the Tome stays as it is (the book sits beside it).</li>');

// ---- 2. Knowledge of Past Lives ---------------------------------------------------------------
const spells = actor.items.filter(i => i.type === 'spell').map(i => ({id: i.id, name: i.name, prepared: i.system.prepared, method: i.system.method}));
const st = cq.stateOf(actor);
if (!st.list) {
    const seed = cq.seedState(spells);
    await actor.update({'flags.nix-module.cotrq.list': seed.list, 'flags.nix-module.cotrq.added': seed.added, 'flags.nix-module.cotrq.prepared': {}});
    report.push('<li>Knowledge of Past Lives: current list <b>Raven Queen</b> (' + seed.added.length + ' of 10 spells found on her: '
        + seed.added.map(id => esc(actor.items.get(id)?.name)).join(', ') + ').</li>');
} else report.push('<li>Knowledge of Past Lives: current list <b>' + esc(cq.LISTS[st.list]?.name ?? st.list) + '</b> (' + (st.added?.length ?? 0) + ' list spells; kept).</li>');
const pack = cq.findPack();
if (!pack) report.push('<li><b>No "DDB Spells" compendium found.</b> The list swap takes its spells from there.</li>');
else {
    const index = await pack.getIndex({fields: ['system.source.rules', 'type']});
    const all = [...new Set(Object.values(cq.LISTS).flatMap(l => l.spells))];
    const missing = all.filter(n => !index.some(e => lc(e.name).replace(/[\u2018\u2019]/g, '\'') === lc(n)));
    report.push('<li>List spells come from <b>' + esc(pack.metadata.label) + '</b>.' + (missing.length ? ' <b>Not in it yet:</b> ' + missing.map(esc).join(', ')
        + ' (import them from D&amp;D Beyond; a swap reports any it can\'t find).' : ' All ' + all.length + ' spells are there.') + '</li>');
}

// ---- 3. Pearl of Power --------------------------------------------------------------------------
const pearl = actor.items.find(i => cq.isPearl(i));
if (!pearl) report.push('<li>Pearl of Power not on her (fine).</li>');
else {
    for (const act of pearl.system.activities?.contents ?? []) await setCat(act, ['Pearl of Power slot'], [entry('Pearl of Power slot', 'roll', 'activityRollFinished', 50, pearlUse)]);
    report.push('<li>Pearl of Power: 3 spell points while the book is worn, else a Pact Magic slot' + (pearl.system.attuned ? '' : ' (not attuned now)') + '.</li>');
}

// ---- 4. Vestige Companion -----------------------------------------------------------------------
const comp = actor.items.find(i => i.type === 'feat' && (i.system.identifier === 'vestige-companion' || /^vestige companion\b/i.test(i.name)));
if (!comp) report.push('<li><b>Vestige Companion</b> feature not found: stage 3 skipped.</li>');
else {
    const {actor: vestige, created: vNew, form} = await vs.ensureVestige(actor);
    const acts = vs.companionActivities(vestige);
    const upd = {};
    for (const a of comp.system.activities?.contents ?? []) if (!(a.id in acts)) upd['system.activities.-=' + a.id] = null;
    if (Object.keys(upd).length) await comp.update(upd);
    await comp.update({'system.activities': acts, 'flags.cat.ignoreItem': true});
    const strikeBonus = vestige.items.find(i => i.flags?.['nix-module']?.identifier === 'vestigeStrike')?.system.activities?.contents?.[0]?.attack?.bonus ?? '?';
    report.push('<li>Vestige Companion: ' + (vNew ? 'made' : 'refreshed') + ' <b>' + esc(vestige.name) + '</b> in the Actors sidebar (' + vs.FORMS[form].label
        + ', AC ' + (vestige.system.attributes.ac.value ?? vestige.system.attributes.ac.flat) + ', HP ' + vestige.system.attributes.hp.max + ', Strike +' + strikeBonus
        + '). Her feature now has Manifest (1 minute), Command, Strike, Dismiss, Recall and Choose Form; the Plutonium summon is gone.</li>');
    const rec = actor.items.find(i => i.type === 'feat' && (i.system.identifier === 'vestige-recovery' || /^vestige recovery\b/i.test(i.name)));
    if (rec) report.push('<li>Vestige Recovery: 5 spell points while the book is worn, else a Pact Magic slot; once per long rest.</li>');
    const pow = actor.items.find(i => i.type === 'feat' && (i.system.identifier === 'vestige-power' || /^vestige power\b/i.test(i.name)));
    if (pow) report.push('<li>Vestige Power: Divine Power back on her short / long rest and Magical Cunning; she resists the vestige\'s damage type within 30 ft.</li>');
    if (!game.settings.get('dnd5e', 'allowSummoning')) report.push('<li><b>Players can\'t summon:</b> turn on dnd5e\'s "Allow Summoning" setting so her player can use Manifest Vestige.</li>');
    const ff = actor.items.find(i => i.type === 'spell' && lc(i.name) === 'find familiar');
    report.push('<li>Find Familiar ' + (ff ? 'stays: casting it sends the vestige away, and manifesting the vestige sends the raven away.' : '<b>not on her sheet</b>.') + '</li>');
}
await book.update({'flags.cat.ignoreItem': true});
await ChatMessage.create({whisper: [game.user.id], content: '<b>Nethtari (CotRQ) fixes (v14) on ' + esc(actor.name) + '</b><ul>' + report.join('') + '</ul>'});
