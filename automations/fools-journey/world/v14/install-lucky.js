// =====================================================================
//  LUCKY (2024 feat), Foundry v14 (Chris's Premades 2 / CAT) copy
//  World installer: run by Nix Fix (or as a Script macro, as GM, nothing selected).
//  Sets up every character with the Lucky feat. Safe to re-run.
//   - Luck Points = proficiency bonus, regained on a long rest
//   - "Luck Point: Advantage": Advantage on the next D20 Test
//     (activity macro: roll / activityRollFinished / 50)
//   - When attacked: asked whether to spend a point to give the attack
//     Disadvantage (item macro: roll / targetAttackRollConfig / 50), before the
//     attack is rolled; only when he's a target and the attacker isn't on his side
//  Removes the inert v13 copies (flags.chris-premades).
//  1.8.0 (Nix 2026-12-10, Petra): removes D&D Beyond's 2014 reroll from the Lucky feat's own effects
//  (flags.midi-qol.optional.lucky.*, Midi's extra "Lucky" button after every roll); an effect left with
//  no changes is deleted. Other effects and other changes stay.
// =====================================================================
const lc = s => String(s ?? '').toLowerCase().trim();
const run = fn => 'return await (' + fn.toString() + ')();';
 
// ---- Activity macro: Advantage on the next D20 Test ----------------------------------
const luckyAdv = async () => {
    const me = workflow.actor;
    const get = (actorUtils.getEffectByIdentifier ?? documentUtils.getEffectByIdentifier);
    const old = get(me, 'nixLuckyAdvantage');
    if (old) await documentUtils.deleteDocument(old);
    await effectUtils.createEffects(me, [{
        name: 'Lucky: Advantage', img: workflow.item.img, origin: workflow.item.uuid,
        description: 'Advantage on the next D20 Test (attack roll, ability check or saving throw).',
        duration: {value: 3600, units: 'seconds'},
        system: {changes: [{key: 'flags.midi-qol.advantage.all', type: 'override', value: '1', priority: 20}]},
        flags: {cat: {identifier: 'nixLuckyAdvantage'}, dae: {specialDuration: ['1Attack', 'isSave', 'isCheck', 'isSkill']}}
    }]);
};
// ---- Item macro: someone attacks the Lucky character --------------------------------
const luckyDis = async () => {
    const lucky = document;
    const me = lucky.parent;
    if (!workflow?.actor || workflow.actor.uuid === me.uuid) return;
    // Only when he is a target of this attack, and the attacker isn't on his side.
    const myTok = Array.from(workflow.targets ?? []).find(t => t?.actor?.uuid === me.uuid);
    if (!myTok) return;
    if (workflow.token && workflow.token.document.disposition === myTok.document.disposition) return;
    // Already decided before an Eldritch Blast's dice windows: use that, don't ask again.
    const pend = globalThis.nixLuckyPending;
    if (pend?.attacker === workflow.actor.uuid && pend.queues?.[me.uuid]) {
        if (pend.queues[me.uuid].shift()) workflow.tracker.disadvantage.add(lucky.name, lucky.name);
        return;
    }
    if (!(lucky.system.uses?.value > 0)) return;
    if (workflow.nixLuckyAsked?.has?.(me.uuid)) return;
    (workflow.nixLuckyAsked ??= new Set()).add(me.uuid);
    const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
    const yes = await dialogUtils.confirm(lucky.name,
        '<b>' + workflow.actor.name + '</b> is attacking <b>' + me.name + '</b> with ' + workflow.item.name
        + '.<br>Spend a Luck Point to give the attack Disadvantage? (' + lucky.system.uses.value + ' left)', {userId});
    if (!yes) return;
    await documentUtils.update(lucky, {'system.uses.spent': (lucky.system.uses.spent ?? 0) + 1});
    workflow.tracker.disadvantage.add(lucky.name, lucky.name);
    await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
        content: '<b>' + lucky.name + ':</b> ' + me.name + ' spends a Luck Point. ' + workflow.actor.name + '\'s attack has Disadvantage.'});
};
 
// Names match with or without a cost suffix.
const baseName = s => lc(s).replace(/\s*\(\s*\d+d\d+\s*\)\s*$/, '');
const actByName = (item, name) => (item.system.activities?.contents ?? []).find(a => baseName(a.name) === baseName(name));
async function ensureActivity(item, name, type, data) {
    let act = actByName(item, name);
    if (act && act.type !== type) { await item.update({['system.activities.-=' + act.id]: null}); act = null; }
    if (!act) await item.createActivity(type, {name, ...data}, {renderSheet: false});
    else await act.update({name, ...data});
    return actByName(item, name);
}
 
// 1.7.1: also a "Lucky" feat with no feat type and no description (Valintina's: an old sample item),
// but not the Halfling trait (a species feature, or "roll a 1" in its text).
const isLuckyFeat = i => i.type === 'feat' && /^lucky\b/i.test(i.name) && !/footwork/i.test(i.name)
    && !['race', 'species', 'class', 'subclass'].includes(i.system.type?.value)
    && !/halfling|roll a 1\b|rolls? a 1 on/i.test(i.system.description?.value ?? '');
const premade = i => {
    const cat = i.flags?.cat ?? {};
    return cat.automation?.source === 'chris-premades' || Object.values(cat.macros ?? {}).flat().some(m => m?.source === 'chris-premades');
};
const warnings = [];
async function setupLucky(item) {
    const spent = Math.min(Number(item.system.uses?.spent ?? 0), item.actor?.system.attributes?.prof ?? 6);
    await item.update({'system.uses': {max: '@prof', spent, recovery: [{period: 'lr', type: 'recoverAll'}]}});
    for (const a of item.system.activities?.contents ?? []) if (a.name !== 'Luck Point: Advantage') await item.update({['system.activities.-=' + a.id]: null});
    const act = await ensureActivity(item, 'Luck Point: Advantage', 'utility', {
        img: item.img,
        activation: {type: 'special', value: null, override: true},
        consumption: {targets: [{type: 'itemUses', target: '', value: '1', scaling: {}}], scaling: {allowed: false}},
        range: {units: 'self', override: true}, target: {affects: {type: 'self'}, override: true},
        description: {chatFlavor: 'Spends a Luck Point: Advantage on the next D20 Test.'}
    });
    const actList = foundry.utils.deepClone(act.flags?.cat?.embeddedMacros ?? []).filter(m => m.name !== 'Lucky: Advantage');
    actList.push({name: 'Lucky: Advantage', event: 'roll', pass: 'activityRollFinished', macros: [{priority: 50, macro: run(luckyAdv)}]});
    await act.update({'flags.cat.embeddedMacros': actList});
    const list = foundry.utils.deepClone(item.flags?.cat?.embeddedMacros ?? []).filter(m => !['Lucky: Disadvantage', 'Lucky: Advantage'].includes(m.name));
    list.push({name: 'Lucky: Disadvantage', event: 'roll', pass: 'targetAttackRollConfig', macros: [{priority: 50, macro: run(luckyDis)}]});
    const updates = {'flags.cat.embeddedMacros': list};
    const cpr = item.flags?.['chris-premades'] ?? {};
    if (cpr.embeddedMacros?.length) updates['flags.chris-premades.embeddedMacros'] = cpr.embeddedMacros.filter(m => !/^Lucky: /.test(m.name));
    if (cpr.embeddedActivityMacros) updates['flags.chris-premades.-=embeddedActivityMacros'] = null;
    await item.update(updates);
    if (premade(item)) warnings.push(item.actor.name + ': ' + item.name + ' also has a Chris\'s Premades 2 automation. Set it to None in the Medkit so Luck Points aren\'t asked twice.');
}
 
// 1.8.0: D&D Beyond's "Luck Point" effect (Midi optional bonus, reroll keep highest) next to this Lucky.
// Foundry 14 keeps an effect's changes in system.changes.
const DDB_LUCKY = /^flags\.midi-qol\.optional\.lucky\./;
async function dropDdbLucky(item) {
    const removed = [];
    for (const e of Array.from(item.effects ?? [])) {
        const changes = e.system?.changes ?? [];
        const gone = changes.filter(c => DDB_LUCKY.test(c?.key ?? ''));
        if (!gone.length) continue;
        const kept = changes.filter(c => !DDB_LUCKY.test(c?.key ?? ''));
        if (kept.length) await e.update({'system.changes': foundry.utils.deepClone(kept)});
        else await item.deleteEmbeddedDocuments('ActiveEffect', [e.id]);
        removed.push('"' + e.name + '" (' + gone.length + ' change' + (gone.length > 1 ? 's' : '') + (kept.length ? ' removed' : ' removed, effect deleted') + ')');
    }
    return removed;
}

const done = [], ddb = [];
const handle = async (a, where) => {
    for (const item of a.items.filter(isLuckyFeat)) {
        await setupLucky(item); done.push(a.name + where);
        const removed = await dropDdbLucky(item);
        if (removed.length) ddb.push(a.name + where + ': ' + removed.join(', '));
    }
};
for (const a of game.actors) await handle(a, '');
for (const s of game.scenes) for (const t of s.tokens) if (!t.actorLink && t.actor) await handle(t.actor, ' (token on ' + s.name + ')');
await ChatMessage.create({whisper: [game.user.id], content: '<b>Lucky (v14) set up</b> (' + done.length + '): ' + (done.join(', ') || 'no Lucky feats found')
    + '<br>Luck Points = proficiency bonus, regained on a long rest. Use <b>Luck Point: Advantage</b> before a roll for Advantage on the next D20 Test; when attacked, the owner is asked whether to spend a point for Disadvantage.'
    + (warnings.length ? '<ul><li>' + warnings.join('</li><li>') + '</li></ul>' : '')
    + (ddb.length ? '<br><b>Removed D&amp;D Beyond\'s Lucky reroll (Midi optional bonus) from:</b><ul><li>' + ddb.join('</li><li>') + '</li></ul>' : '')});
 