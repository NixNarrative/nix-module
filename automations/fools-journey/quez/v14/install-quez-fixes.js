// =====================================================================
//  QUEZ FIXES, Foundry v14 (Chris's Premades 2 / CAT) copy
//  Run by Nix Fix (or as a Script macro with Quez selected, as GM).
//  Safe to re-run: it replaces what it wrote.
//
//  CAT embedded macros for:
//   - Vitality of the Tree with Demons Rage (Chris's Premades 2 does it for his
//     plain Rage; ours only runs when Demons Rage starts a rage)
//   - Demons Rage: Demonic Shape works like Chris's Premades 2's Wild Shape (window, gear, rage carried, revert),
//     Rage damage while its rage runs, Demonic Gamble kept in step (1.8.0)
//   - Great Weapon Master (2024): Heavy Weapon Mastery + Hew
//   - Sentinel (2024): Guardian reaction + Halt (nearbyRollFinished, enemies within 5 ft)
//   - Chieftain's Fury: Earth Shatter (rage / exhaustion / Small auto-fail / prone) + Fire Strike animation
//   - Javelin of Lightning: Lightning Bolt (attack + line save) with animation
//   - Tina's Gravity Gloves: Bond Weapons + Recall Weapons
//  Demonic Gamble, Blood Price and Blood Restoration are separate Nix Fix entries (the first two are also refreshed here).
//  Removes the inert v13 copies (flags.chris-premades) of these macros.
// =====================================================================
 
const actor = canvas.tokens.controlled[0]?.actor ?? game.user.character;
if (!actor) return ui.notifications.warn('Quez fixes (v14): select Quez\'s token first.');
const report = [];
const lc = s => String(s ?? '').toLowerCase().trim();
const find = re => actor.items.find(i => re.test(i.name));
const run = fn => 'return await (' + fn.toString() + ')();';
const entry = (name, event, pass, priority, fn, extra = {}) => ({name, event, pass, macros: [{priority, macro: run(fn), ...extra}]});
async function setCat(doc, names, add) {
    const list = foundry.utils.deepClone(doc.flags?.cat?.embeddedMacros ?? []).filter(m => !names.includes(m.name));
    await doc.update({'flags.cat.embeddedMacros': list.concat(add)});
}
async function dropOld(item, names) {
    const cpr = item.flags?.['chris-premades'] ?? {};
    const upd = {};
    const old = cpr.embeddedMacros ?? [];
    if (old.some(m => names.includes(m.name))) upd['flags.chris-premades.embeddedMacros'] = old.filter(m => !names.includes(m.name));
    for (const [id, list] of Object.entries(cpr.embeddedActivityMacros ?? {})) {
        if (list?.some(m => names.includes(m.name))) upd['flags.chris-premades.embeddedActivityMacros.' + id] = list.filter(m => !names.includes(m.name));
    }
    if (Object.keys(upd).length) await item.update(upd);
}
const actByName = (item, name) => (item.system.activities?.contents ?? []).find(a => lc(a.name) === lc(name));
async function ensureActivity(item, name, type, data) {
    let act = actByName(item, name);
    if (act && act.type !== type) { await item.update({['system.activities.-=' + act.id]: null}); act = null; }
    if (!act) await item.createActivity(type, {name, ...data}, {renderSheet: false});
    else await act.update(data);
    return actByName(item, name);
}
const premadeOn = item => {
    if (!item) return null;
    const cat = item.flags?.cat ?? {};
    if (cat.automation?.source === 'chris-premades' || Object.values(cat.macros ?? {}).flat().some(m => m?.source === 'chris-premades')) return 'cpr2';
    if (item.flags?.['chris-premades']?.info?.identifier) return 'cpr1';
    return null;
};
 
// =====================================================================
//  Macros
// =====================================================================
// Shared text pasted into macros that need an animation lookup.
const FIND_ANIM = `
    const findAnim = (paths = [], search = []) => {
        if (!globalThis.Sequencer) return null;
        const ok = p => { try { return Sequencer.Database.entryExists(p); } catch { return false; } };
        for (const p of paths) if (ok(p)) return p;
        for (const s of search) {
            let hits = [];
            try { hits = Sequencer.Database.searchFor(s) ?? []; } catch {}
            const flat = hits.map(h => typeof h === 'string' ? h : h?.dbPath ?? h?.name).filter(Boolean).filter(ok);
            if (flat.length) return flat[0];
        }
        return null;
    };`;
const withAnim = fn => 'return await (async () => {' + FIND_ANIM + '\n    return await (' + fn.toString() + ')();\n})();';
const entryAnim = (name, event, pass, priority, fn) => ({name, event, pass, macros: [{priority, macro: withAnim(fn)}]});
 
// ---- Vitality of the Tree (Demons Rage only) ----------------------------------------
// roll / actorPreItemRoll / 10 on the feature: remember which rage effects existed.
const vitalityMark = async () => {
    if (!/demons? rage/i.test(workflow.item?.name ?? '')) return;
    const isRage = e => !e.disabled && (e.flags?.cat?.identifier === 'rage' || e.flags?.['chris-premades']?.info?.identifier === 'rage'
        || /^(rage|raging|demonic rage|demons? rage|demon'?s rage)/i.test(e.name.trim()));
    workflow.nixRageBefore = workflow.actor.effects.filter(isRage).map(e => e.id);
};
// roll / actorRollFinished / 400: a new rage from Demons Rage -> Vitality Surge + Life-Giving Force.
const vitalityAuto = async () => {
    const vitality = document;
    const me = workflow.actor;
    if (!/demons? rage/i.test(workflow.item?.name ?? '') || !Array.isArray(workflow.nixRageBefore)) return;
    const isRage = e => !e.disabled && (e.flags?.cat?.identifier === 'rage' || e.flags?.['chris-premades']?.info?.identifier === 'rage'
        || /^(rage|raging|demonic rage|demons? rage|demon'?s rage)/i.test(e.name.trim()));
    let rage = me.effects.find(e => isRage(e) && !workflow.nixRageBefore.includes(e.id));
    if (!rage) { await genericUtils.sleep(600); rage = me.effects.find(e => isRage(e) && !workflow.nixRageBefore.includes(e.id)); }
    if (!rage) return;
    const level = me.classes?.barbarian?.system.levels ?? 0;
    const temp = me.system.attributes.hp.temp ?? 0;
    if (level > temp) await documentUtils.update(me, {'system.attributes.hp.temp': level});
    const tok = workflow.token ?? actorUtils.getFirstToken(me)?.object;
    const surge = findAnim(['jb2a.healing_generic.burst.greenorange', 'jb2a.healing_generic.burst.green'], ['healing_generic.burst', 'healing_generic']);
    if (surge && tok) new Sequence().effect().file(surge).atLocation(tok).scaleToObject(2).play();
    await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
        content: '<b>' + vitality.name + ':</b> Vitality Surge. ' + me.name + ' gains ' + level + ' temporary hit points'
            + (level > temp ? '' : ' (already has ' + temp + ', so no change)') + '. At the start of each of his turns while raging he can grant temp HP to a creature within 10 ft.'});
    const list = foundry.utils.deepClone(rage.flags?.cat?.embeddedMacros ?? []).filter(m => !String(m.name).startsWith('Life-Giving Force'));
    const lifeCode = vitality.flags?.world?.nixLifeGiving;
    if (!lifeCode) return;
    list.push({name: 'Life-Giving Force', event: 'combat', pass: 'actorTurnStart', macros: [{priority: 50, macro: lifeCode.turn}]});
    list.push({name: 'Life-Giving Force: fade', event: 'effect', pass: 'deleted', macros: [{priority: 50, macro: lifeCode.fade}]});
    await rage.update({'flags.cat.embeddedMacros': list, 'flags.world.nixVitality': {given: []}});
};
// On the rage effect: combat / actorTurnStart. document = the rage effect.
const lifeGiving = async () => {
    const rage = document;
    const me = rage.parent;
    const mine = actorUtils.getFirstToken(me);
    if (!mine?.object) return;
    const near = canvas.tokens.placeables.filter(t => t.actor && t.id !== mine.id && !t.document.hidden
        && t.document.disposition === mine.disposition && tokenUtils.getDistance(mine, t.document) <= 10);
    if (!near.length) return;
    const level = me.classes?.barbarian?.system.levels ?? 0;
    const dice = Number(me.system.scale?.barbarian?.['rage-damage']?.value) || (level >= 16 ? 4 : level >= 9 ? 3 : 2);
    const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
    const pick = await dialogUtils.selectTargetDialog('Life-Giving Force',
        'Choose a creature within 10 ft to gain ' + dice + 'd6 temporary hit points (or Cancel).', near.map(t => t.document),
        {skipDeadAndUnconscious: false, coverToken: mine, displayDistance: true, userId});
    const tdoc = pick?.result !== undefined ? pick.result : (pick?.[0]?.document ?? pick?.[0]);   // CAT 0.1.9: {result, skip}
    const target = tdoc?.object;
    if (!target?.actor) return;
    const roll = await nixRoll(dice + 'd6', {actor: me, label: 'Life-Giving Force: ' + dice + 'd6'});
    await roll.toMessage({speaker: ChatMessage.getSpeaker({actor: me}), flavor: 'Life-Giving Force: temporary hit points for ' + target.document.name});
    const cur = target.actor.system.attributes.hp.temp ?? 0;
    if (roll.total > cur) await documentUtils.update(target.actor, {'system.attributes.hp.temp': roll.total});
    const given = (rage.flags?.world?.nixVitality?.given ?? []).filter(g => g.uuid !== target.actor.uuid);
    given.push({uuid: target.actor.uuid, amount: roll.total});
    await rage.setFlag('world', 'nixVitality', {given});
    const beam = findAnim(['jb2a.energy_strands.range.standard.green', 'jb2a.energy_beam.normal.green.01'], ['energy_strands.range', 'energy_beam']);
    const glow = findAnim(['jb2a.healing_generic.200px.green', 'jb2a.healing_generic.burst.green'], ['healing_generic']);
    if (globalThis.Sequence) {
        const seq = new Sequence();
        if (beam) seq.effect().file(beam).atLocation(mine.object).stretchTo(target);
        if (glow) seq.effect().file(glow).atLocation(target).scaleToObject(1.8).delay(beam ? 600 : 0);
        seq.play();
    }
};
// On the rage effect: effect / deleted. Temp HP it gave fade with the rage.
const lifeFade = async () => {
    for (const g of document.flags?.world?.nixVitality?.given ?? []) {
        const a = await fromUuid(g.uuid);
        const temp = a?.system.attributes.hp.temp ?? 0;
        if (temp > 0 && temp <= g.amount) await documentUtils.update(a, {'system.attributes.hp.temp': 0});
    }
};
 
// ---- Demons Rage: Demonic Shape + Rage damage (1.8.0) ------------------------------------
// Modelled on Chris's Premades 2.1.11's wildShape.mjs / rage.mjs (CAT 0.1.11, Midi 14.7.1, dnd5e 6.1.1).
// Shared helpers, pasted into each of the macros below as D.
const nixDemons14 = function () {
    const FORM = 'nix-demonic-shape', REVERT = 'nix-demonic-shape-revert', FLAG = 'nix-module';
    const RAGE_ACTIVITY = 'utilityRageclass';
    const RAGE_NAMES = /^(demonic rage|demons?'?s? rage|rage|raging)$/i;
    const on = e => !e.disabled && !e.isSuppressed && e.active !== false;
    const origins = e => [e.origin, ...Object.values(e.system?.origin ?? {}), e._stats?.duplicateSource].filter(s => typeof s === 'string');
    // Which item an effect came from, by the item's id in its origins (a transformed actor keeps its items' ids).
    const fromItem = (e, itemId) => origins(e).some(s => s.split('.').some((p, i, a) => p === 'Item' && a[i + 1] === itemId));
    // Midi's own "Transform: Demons Rage" marker and Nix Fix's helper effects are not rage effects.
    const ours = (e, itemId) => fromItem(e, itemId) && e.type !== 'enchantment' && !e.flags?.['midi-qol']?.transformedActorUuids
        && ![FORM, 'demonicGambleEffect'].includes(e.flags?.cat?.identifier);
    const isRage = (e, itemId) => on(e) && ours(e, itemId)
        && (RAGE_NAMES.test(String(e.name).trim()) || origins(e).some(s => s.endsWith('.Activity.' + RAGE_ACTIVITY)));
    const itemOf = e => origins(e).map(s => s.split('.')).map(p => p[p.indexOf('Item') + 1 || p.length]).find(Boolean) ?? null;
    const list = effects => Array.from(effects ?? []);
    const demonRage = (effects, itemId) => list(effects).find(e => isRage(e, itemId)) ?? null;
    // Chris's Premades 2's own Rage: its effect carries the "raging" roll macro.
    const cprRage = effects => list(effects).some(e => on(e) && (e.flags?.cat?.macros?.roll ?? []).some(m => m?.source === 'chris-premades' && m.identifier === 'raging'));
    const same = (a, b) => a.id === b.id || String(a.name).trim() === String(b.name).trim();
    // Demons Rage effects running on him that the new form doesn't have yet.
    const toCarry = (from, onto, itemId) => {
        const there = list(onto).filter(e => ours(e, itemId));
        return list(from).filter(e => on(e) && ours(e, itemId) && !there.some(t => same(t, e)));
    };
    // Back to his own body: what ended on the form ends on him, what started on the form joins him.
    // carried = ids of his effects that were running when he changed, so anything else on him is left alone.
    const syncBack = (original, form, itemId, carried) => {
        const his = list(original).filter(e => ours(e, itemId)), its = list(form).filter(e => ours(e, itemId));
        return {remove: his.filter(e => (carried ?? []).includes(e.id) && !its.some(t => same(t, e))),
            add: its.filter(e => on(e) && !his.some(t => same(t, e)))};
    };
    const wildShape = (actor, activity) => {
        const target = list(activity.consumption?.targets).find(t => t.type === 'itemUses' && t.target);
        const items = actor.items;
        const item = (target ? items.get(target.target) : null) ?? items.find(i => i.type === 'feat' && i.system.identifier === 'wild-shape')
            ?? items.find(i => i.type === 'feat' && /^wild shape$/i.test(i.name)) ?? null;
        const cost = Number(target?.value) || 1;
        const uses = item?.system.uses ?? {};
        const left = Number(uses.value ?? (Number(uses.max) - (uses.spent ?? 0))) || 0;
        return {item, cost, left, ok: !!item && left >= cost};
    };
    const tags = (a, loc, cfg) => {
        const at = a.system.attributes;
        return [{label: loc('DND5E.CRLabel', {cr: dnd5e.utils.formatCR(a.system.details.cr || 0, {narrow: false})}), id: 'cr'},
            {label: loc('DND5E.AC') + ' ' + at.ac.value, id: 'ac'},
            ...Object.entries(cfg.movementTypes).filter(([k, t]) => !t.hidden && Number(at.movement.speeds?.[k])).map(([k, t]) => ({label: t.label + ' ' + at.movement.speeds[k], id: k})),
            ...Object.entries(cfg.senses).filter(([k]) => Number(at.senses.ranges?.[k])).map(([k, s]) => ({label: loc(s.label) + ' ' + at.senses.ranges[k], id: k}))];
    };
    const formRows = (forms, previous, tagsOf) => {
        const rows = forms.map(f => ({label: f.actor.name, name: f.id, options: {image: f.actor.img, isChecked: f.id === previous, tags: tagsOf(f.actor)}}));
        if (rows.length && !rows.some(r => r.options.isChecked)) rows[0].options.isChecked = true;
        return rows;
    };
    // His own choice for Demonic Shape; until he makes one, what he last wore in Wild Shape.
    const worn = item => !!(item.flags?.[FLAG]?.demonicShape?.wear ?? item.flags?.['chris-premades']?.wildShape?.wear);
    const gear = actor => list(actor.items).filter(i => i.system.equipped && i.type !== 'container').sort((a, b) => b.name.localeCompare(a.name));
    const gearPlan = (actor, choices) => {
        const keep = [], updates = [];
        for (const [id, value] of Object.entries(choices ?? {})) {
            const item = actor.items.get(id);
            if (!item) continue;
            if (value) keep.push(item);
            if (item.flags?.[FLAG]?.demonicShape?.wear !== !!value) updates.push({_id: id, ['flags.' + FLAG + '.demonicShape.wear']: !!value});
        }
        return {keep, updates};
    };
    // His Barbarian rage-damage scale value (from his own body when the form carries no class).
    const scale = actor => {
        const read = a => { const v = a?.system?.scale?.barbarian?.['rage-damage'] ?? a?.classes?.barbarian?.scaleValues?.['rage-damage']; return Number(v?.value ?? v) || 0; };
        return read(actor) || read(globalThis.game?.actors?.get(actor?.flags?.dnd5e?.originalActor));
    };
    // +rage damage on a hit with a Strength weapon / Unarmed Strike attack while Demons Rage's rage runs; 0 otherwise.
    const rageBonus = ({actor, itemId, ability, weaponAttack, hits}) => {
        if (!hits || !weaponAttack || ability !== 'str') return 0;
        const effects = actor.appliedEffects ?? actor.effects;
        if (!demonRage(effects, itemId) || cprRage(effects)) return 0;
        return scale(actor);
    };
    return {FORM, REVERT, FLAG, on, ours, fromItem, itemOf, isRage, demonRage, cprRage, toCarry, syncBack, wildShape, tags, formRows, worn, gear, gearPlan, scale, rageBonus};
};
// The rage effect's changes: repeats dropped, his own kept, Bludgeoning / Piercing / Slashing resistance and
// Strength check / save advantage added where missing (the same keys as Chris's Premades 2's Rage).
const demonicRageChanges = changes => {
    const key = c => c.key + '|' + c.value;
    const out = changes.filter((c, i) => changes.findIndex(x => key(x) === key(c)) === i);
    const want = [...['bludgeoning', 'piercing', 'slashing'].map(value => ({key: 'system.traits.dr.value', type: 'add', value, phase: 'initial', priority: null})),
        ...['check', 'save'].map(k => ({key: 'system.abilities.str.' + k + '.roll.mode', type: 'add', value: 1, phase: 'initial', priority: null}))];
    for (const w of want) if (!out.some(c => key(c) === key(w))) out.push(w);
    // Chris's Premades 2's Branches of the Tree / Travel along the Tree check this flag. Its Rage damage does not read it.
    if (!out.some(c => c.key === 'flags.chris-premades.raging')) out.push({key: 'flags.chris-premades.raging', type: 'override', value: 1, phase: 'initial', priority: null});
    return out;
};
// The demon forms' Rend: a Strength attack (Strength + Proficiency to hit, Strength to damage) instead of the importer's
// leftover "@srd5e.userchar..." formulas with no ability, which dnd5e can't read. The dice stay.
const rendUpdate = activity => {
    const parts = (activity.damage?.parts ?? []).map(p => ['', '@abilities.wis.mod'].includes(String(p.bonus ?? '').trim()) || /@srd5e\b/.test(p.bonus) ? {...p, bonus: '@mod'} : p);
    return {'attack.ability': 'str', 'attack.flat': false, 'attack.bonus': '', 'attack.type.classification': activity.attack?.type?.classification || 'weapon',
        'damage.parts': parts};
};
const withDemons = fn => 'return await (async () => {\n    const D = (' + nixDemons14.toString() + ')();\n    return await (' + fn.toString() + ')();\n})();';
// The red Rage aura (Chris's Premades 2's rageDefault animation) on a Demons Rage rage. GM's client only: every caller
// is a CAT effect / created or effect / deleted macro, which CAT runs on one GM. Its persistent parts (Sequencer name
// "Rage") are tied to the rage effect and end with it; moving them to another effect (demon form, revert) re-ties them.
const nixRageAura14 = function (D, animationUtils, actorUtils) {
    const ready = () => !!(game.modules.get('sequencer')?.active && game.modules.get('jb2a_patreon')?.active && globalThis.Sequencer?.EffectManager);
    const showing = token => Array.from(Sequencer.EffectManager.getEffects({name: 'Rage', object: token}) ?? []).filter(x => x.data?.persist);
    const ties = x => Array.from(x.data?.tiedDocuments ?? []);
    const find = uuid => { try { return fromUuidSync(uuid, {strict: false}); } catch { return null; } };
    const safe = fn => async (...args) => { try { if (ready()) return await fn(...args); } catch (err) { console.warn('Nix Fix | Demons Rage aura', err); } };
    const tokenOf = effect => effect?.parent?.documentName === 'Actor' ? actorUtils.getFirstToken(effect.parent) : null;
    // Play it, unless one is on the token: then move ours (or one whose effect is gone) to this effect, and leave his normal Rage's alone.
    const follow = safe(async effect => {
        const token = D.on(effect) ? tokenOf(effect) : null;
        if (!token) return;
        const itemId = D.itemOf(effect), shown = showing(token);
        if (shown.length) {
            const move = shown.filter(x => ties(x).some(u => { if (u === effect.uuid) return false; const d = find(u); return !d || d.id === effect.id || D.ours(d, itemId); }));
            if (move.length) await Sequencer.EffectManager.updateEffects({effects: move.map(x => x.id)}, {tiedDocuments: [effect.uuid]});
            return;
        }
        // The effects take a moment to appear: a second call for the same rage in that time must not play it again.
        const played = globalThis.nixRageAuraPlayed ??= new Map(), key = token.uuid + '|' + effect.id, now = Date.now();
        if (now - (played.get(key) ?? 0) < 5000) return;
        const create = animationUtils.getAnimation({source: 'chris-premades', identifier: 'rageDefault'})?.macros?.create;
        if (!create) return;
        played.set(key, now);
        await create(effect, token);
    });
    // Sequencer ends what is tied to a deleted effect; this also ends what is tied to a copy of it or to an effect that no longer exists.
    const end = safe(async (token, effectId) => {
        if (!token) return;
        const gone = showing(token).filter(x => ties(x).some(u => !find(u) || (effectId && u.endsWith('.ActiveEffect.' + effectId))));
        if (gone.length) await Sequencer.EffectManager.endEffects({effects: gone.map(x => x.id)});
    });
    return {follow, end, tokenOf};
};
const withAura = fn => 'return await (async () => {\n    const D = (' + nixDemons14.toString() + ')();\n    const A = (' + nixRageAura14.toString() + ')(D, animationUtils, actorUtils);\n    return await (' + fn.toString() + ')();\n})();';
const entryAura = (name, pass, fn) => ({name, event: 'effect', pass, macros: [{priority: 50, macro: withAura(fn)}]});
// On the rage effect: effect / created and effect / deleted.
const auraCreated = async () => { await A.follow(document); };
const auraDeleted = async () => { await A.end(A.tokenOf(document), document.id); };
// On the form's Demonic Shape effect: effect / created. The form was made with the rage already on it (no created event of its own).
const auraOnForm = async () => {
    const rage = D.demonRage(document.parent?.effects, document.flags?.world?.nixDemonicShape?.itemId);
    if (rage) await A.follow(rage);
};
const entryDemons = (name, event, pass, priority, fn) => ({name, event, pass, macros: [{priority, macro: withDemons(fn)}]});

// On the Demonic Shape activity: roll / activityPreTargeting / 50. The Known Forms + Equipment window, then the real use.
const shapePre = async () => {
    const act = document;
    if (config?.midiOptions?.[D.FLAG]?.demonicShape) return;
    const me = act.actor;
    const title = act.name || 'Demonic Shape';
    const no = text => { ui.notifications.warn(title + ': ' + text); return true; };
    if (me.isPolymorphed) return no(me.name + ' is already in another form. Revert first.');
    if (!token) return no('the token must be on the scene.');
    const uses = D.wildShape(me, act);
    if (!uses.item) return no('no Wild Shape feature to spend.');
    if (!uses.ok) return no('no Wild Shape uses left.');
    const forms = (await Promise.all(Array.from(act.profiles ?? []).map(async p => ({id: p._id, actor: p.uuid ? await fromUuid(p.uuid) : null})))).filter(f => f.actor);
    if (!forms.length) return no('none of its forms was found in the world.');
    const inputs = [['radio', D.formRows(forms, act.flags?.[D.FLAG]?.previousShape, a => D.tags(a, _loc, CONFIG.DND5E)),
        {displayAsRows: true, legend: 'CHRISPREMADES.Macros.All.WildShape.KnownForms', radioName: 'shape'}]];
    const equipment = D.gear(me);
    if (equipment.length) inputs.push(['checkbox', await Promise.all(equipment.map(async i => ({label: i.name, name: 'items.' + i.id, options: {
        tooltip: await uiUtils.enrichHTML(i.system.description.value, i.getRollData()), isChecked: D.worn(i), image: i.img}}))),
        {displayAsRows: true, legend: 'TYPES.Item.equipment'}]);
    const choices = await cat.applications.DialogApp.dialog(title, 'CHRISPREMADES.Macros.All.WildShape.Prompt', inputs, 'okCancel');
    if (!choices?.buttons) return true;
    const form = forms.find(f => f.id === choices.shape) ?? forms[0];
    const {keep, updates} = D.gearPlan(me, choices.items);
    if (updates.length) await documentUtils.updateEmbeddedDocuments(me, 'Item', updates);
    await documentUtils.update(act, {['flags.' + D.FLAG + '.previousShape']: form.id});
    const fresh = me.items.get(act.item.id)?.system.activities.get(act.id) ?? act;
    await workflowUtils.syntheticActivityRoll(fresh, [token], nixFast({config: {transform: {profile: form.id}},
        options: {[D.FLAG]: {demonicShape: true, items: keep.map(i => i.uuid)}}}));
    return true;
};
// On the Demonic Shape activity: roll / activityRollFinished / 50. Gear, rage effects and the way back, on the new form.
const shapePost = async () => {
    const form = workflow.transformedActors?.[0];
    if (!form) return;
    const me = workflow.actor, demons = workflow.item, act = workflow.activity;
    const carry = D.toCarry(me.effects, form.effects, demons.id);
    if (carry.length) await documentUtils.createEmbeddedDocuments(form, 'ActiveEffect', carry.map(e => e.toObject()), {keepId: true});
    const carried = me.effects.filter(e => D.on(e) && D.ours(e, demons.id)).map(e => e.id);
    const code = act.flags?.world?.nixDemonicShape ?? {};
    const name = act.name || 'Demonic Shape', revertName = name + ': Revert', img = act.img || demons.img;
    const [effect] = await effectUtils.createEffects(form, [{
        name, img, showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2,
        flags: {world: {nixDemonicShape: {itemId: demons.id, carried}}, dae: {specialDuration: ['zeroHP']},
            cat: {identifier: D.FORM, specialDuration: ['incapacitated'], embeddedMacros: [
                {name: 'Demonic Shape: revert', event: 'effect', pass: 'deleted', macros: [{priority: 50, macro: code.expire}]},
                ...(code.aura ? [{name: 'Demonic Shape: rage aura', event: 'effect', pass: 'created', macros: [{priority: 50, macro: code.aura}]}] : [])]}}
    }], {vae: [{type: 'use', name: revertName, itemIdentifier: D.REVERT}]}) ?? [];
    if (!effect) return;
    // Only what isn't on the form yet (the form keeps his items' ids).
    const items = (workflow.workflowOptions?.[D.FLAG]?.items ?? []).map(uuid => fromUuidSync(uuid, {strict: false}))
        .filter(i => i && !form.items.get(i.id)).map(i => i.toObject());
    const activity = 'nixDemonRevertAc';
    items.push({_id: 'nixDemonRevert00', name: revertName, type: 'feat', img, flags: {dnd5e: {dependentOn: effect.uuid}},
        system: {identifier: D.REVERT, description: {value: '<p>Return to your own body. Demons Rage effects still running stay on you.</p>'},
            activities: {[activity]: {_id: activity, type: 'utility', name: 'Revert', activation: {type: 'bonus', value: 1, override: true}, consumption: {targets: [], scaling: {allowed: false}},
                range: {units: 'self', override: true}, target: {affects: {type: 'self'}, override: true, prompt: false},
                flags: {cat: {embeddedMacros: [{name: 'Demonic Shape: use revert', event: 'roll', pass: 'activityRollFinished', macros: [{priority: 50, macro: code.revert}]}]}}}}}});
    await documentUtils.createEmbeddedDocuments(form, 'Item', items, {keepId: true});
    // dnd5e takes the form's lower Proficiency Bonus off its attacks (a form with no CR counts as +2); Rend uses his own.
    for (const rend of form.items.filter(i => i.flags?.world?.nixRend)) for (const a of rend.system.activities ?? []) {
        if (a.type === 'attack' && a.attack?.ability === 'str' && a.attack.bonus) await documentUtils.update(a, {'attack.bonus': ''});
    }
    const revert = actorUtils.getItemByIdentifier(form, D.REVERT);
    if (revert) await actorUtils.addFavorites(form, [revert]);
};
// On the form's revert item: roll / activityRollFinished / 50. Ending the form's effect does the revert.
const shapeRevert = async () => {
    const effect = workflow.actor.effects.find(e => e.flags?.cat?.identifier === D.FORM);
    if (effect) await documentUtils.deleteDocument(effect);
    else await workflow.actor.revertOriginalForm();
};
// On the form's effect: effect / deleted (the GM's client). wildShapeExpire, plus Hit Dice and the Demons Rage effects.
const shapeExpire = async () => {
    const form = document.parent;
    if (!form?.isPolymorphed) return;
    const {itemId, carried} = document.flags?.world?.nixDemonicShape ?? {};
    const keep = form.flags.dnd5e?.transformOptions;
    const syncSlots = !keep?.keep?.includes('spells') && !keep?.spellLists?.length;
    const slots = Object.entries(form.system.spells ?? {}).filter(([, slot]) => slot.max);
    const items = form.items.contents;
    // Conditions follow the form (as Chris's Premades 2 does); Demons Rage effects and Midi's marker are handled apart.
    const isCondition = e => !D.fromItem(e, itemId) && e.flags?.cat?.identifier !== D.FORM && effectUtils.getConditions(e).size;
    const snap = form.effects.contents.map(e => ({data: e.toObject(), condition: !!isCondition(e), id: e.id, active: e.active}));
    const formUuid = form.uuid;
    const reverted = await form.revertOriginalForm();
    const original = reverted?.actor ?? reverted;
    if (!original) return;
    const ops = [];
    const itemUpdates = [];
    for (const item of items) {
        const own = original.items.get(item.id);
        if (!own) continue;
        const upd = {};
        if (item.hasLimitedUses && own.system.uses.spent !== item.system.uses.spent) upd['system.uses.spent'] = item.system.uses.spent;
        if (item.type === 'class' && own.system.hd.spent !== item.system.hd.spent) upd['system.hd.spent'] = item.system.hd.spent;
        for (const a of item.system.activities ?? []) {
            const ownAct = own.system.activities.get(a.id);
            if (a.uses?.max && ownAct && ownAct.uses.spent !== a.uses.spent) upd['system.activities.' + a.id + '.uses.spent'] = a.uses.spent;
        }
        if (Object.keys(upd).length) itemUpdates.push({_id: item.id, ...upd});
    }
    if (itemUpdates.length) ops.push({action: 'update', documentName: 'Item', parent: original, updates: itemUpdates});
    const demons = D.syncBack(original.effects, snap.map(s => ({...s.data, id: s.id, active: s.active})), itemId, carried);
    const conditions = snap.filter(s => s.condition).map(s => ({...s.data, id: s.id}));
    const mine = e => { const {id, active, ...data} = e; return JSON.parse(JSON.stringify(data).replaceAll(formUuid + '.', original.uuid + '.')); };
    const add = [...conditions.filter(e => !original.effects.get(e.id)), ...demons.add].map(mine);
    const marker = original.effects.filter(e => D.fromItem(e, itemId) && e.flags?.['midi-qol']?.transformedActorUuids);
    const remove = [...original.effects.filter(e => isCondition(e) && !conditions.some(c => c.id === e.id)), ...demons.remove, ...marker].map(e => e.id);
    if (add.length) ops.push({action: 'create', documentName: 'ActiveEffect', parent: original, data: add, keepId: true});
    if (remove.length) {
        // Their "ended" macros already ran on the form: don't run them a second time here.
        if (demons.remove.length) await documentUtils.updateEmbeddedDocuments(original, 'ActiveEffect', demons.remove.map(e => ({_id: e.id, 'flags.cat.embeddedMacros': []})));
        ops.push({action: 'delete', documentName: 'ActiveEffect', parent: original, ids: remove});
    }
    // What Nix Fix keeps on a running rage (Earth Shatter used, who Life-Giving Force helped) comes back with it.
    const notes = original.effects.filter(e => D.ours(e, itemId)).map(e => ({_id: e.id, now: e.flags?.world, next: snap.find(s => s.id === e.id)?.data.flags?.world}))
        .filter(u => u.next && JSON.stringify(u.now ?? {}) !== JSON.stringify(u.next)).map(u => ({_id: u._id, 'flags.world': u.next}));
    if (notes.length) ops.push({action: 'update', documentName: 'ActiveEffect', parent: original, updates: notes});
    if (ops.length) await documentUtils.modifyBatch(ops);
    // The aura was tied to the form's copy of the rage: move it to his own, or end it with a rage that ended.
    const rage = D.demonRage(original.effects, itemId);
    if (rage) await A.follow(rage);
    else await A.end(actorUtils.getFirstToken(original));
    if (syncSlots) {
        const upd = {};
        for (const [key, slot] of slots) if (original.system.spells[key] && original.system.spells[key].value !== slot.value) upd['system.spells.' + key + '.value'] = slot.value;
        if (Object.keys(upd).length) await documentUtils.update(original, upd);
    }
};
// On Demons Rage: roll / actorOptionalBonusDamage / 100 (Chris's Premades 2's rageDamage, 2024 rules).
const demonsRageDamage = async () => {
    const bonus = D.rageBonus({actor: workflow.actor, itemId: document.id, ability: workflow.activity?.ability,
        weaponAttack: workflowUtils.isAttackType(workflow, 'weaponAttack'), hits: workflow.hitTargets?.count ?? workflow.hitTargets?.size ?? 0});
    if (bonus) return new DamageBonus(document, {formula: String(bonus), optional: false});
};
// On Demons Rage: roll / actorPreambleComplete / 100 (Chris's Premades 2's raging.spellcasting). CAT refunds the cast.
const demonsRageSpells = async () => {
    if (workflow.item?.type !== 'spell') return;
    const effects = workflow.actor.appliedEffects ?? workflow.actor.effects;
    if (!D.demonRage(effects, document.id) || D.cprRage(effects)) return;   // his normal Rage blocks spells itself
    ui.notifications.warn(document.name + (workflow.activity?.duration?.concentration ? ': no Concentration while raging.' : ': no spells while raging.'));
    workflow.aborted = true;
};
// On the rage activity: roll / activityPreambleComplete / 100 (rage.mjs preChecks): starting the rage ends Concentration.
const demonsRageConcentration = async () => {
    const effects = Array.from(workflow.actor.concentration?.effects ?? []);
    if (!effects.length) return;
    ui.notifications.warn(workflow.item.name + ': Concentration ends.');
    await documentUtils.deleteEmbeddedDocuments(workflow.actor, 'ActiveEffect', effects.map(e => e.id));
};

// ---- Great Weapon Master ------------------------------------------------------------
// roll / actorDamageRollBonuses / 250: +PB on a Heavy weapon hit (Attack action, his turn).
const gwmDamage = async () => {
    const me = workflow.actor;
    if (!workflow.hitTargets?.size || workflow.item?.type !== 'weapon' || !workflow.item.system.properties?.has('hev')) return;
    if (workflow.workflowOptions?.nixHew) return;
    if (workflow.activity?.activation?.type && workflow.activity.activation.type !== 'action') return;
    if (game.combat?.started && game.combat.combatant?.actor?.id !== me.id) return;
    const pb = me.system.attributes.prof ?? 0;
    if (pb) await workflowUtils.bonusDamage(workflow, String(pb), {damageType: workflow.defaultDamageType, ignoreCrit: true});
};
// roll / actorRollFinished / 450: Hew after a melee crit or a kill.
const gwmHew = async () => {
    const me = workflow.actor;
    const feat = document;
    if (workflow.item?.type !== 'weapon' || !workflowUtils.isAttackType(workflow, 'meleeWeaponAttack')) return;
    if (workflow.workflowOptions?.nixHew || workflow.workflowOptions?.nixSentinel) return;
    const killed = (workflow.damageList ?? []).some(d => (d.oldHP ?? 0) > 0 && (d.newHP ?? 1) <= 0);
    const crit = workflow.isCritical && workflow.hitTargets?.size;
    if (!killed && !crit) return;
    const inCombat = !!game.combat?.started;
    if (inCombat && MidiQOL.hasUsedBonusAction(me)) return;
    const mine = workflow.token;
    if (!mine) return;
    const reach = workflow.item.system.properties.has('rch') ? 10 : 5;
    const enemies = canvas.tokens.placeables.filter(t => t.actor && t.id !== mine.id && !t.document.hidden
        && t.document.disposition !== mine.document.disposition && (t.actor.system.attributes?.hp?.value ?? 1) > 0
        && tokenUtils.getDistance(mine.document, t.document) <= reach);
    if (!enemies.length) return;
    const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
    const why = crit ? 'You scored a Critical Hit' : 'You dropped a creature to 0 HP';
    const pick = await dialogUtils.selectTargetDialog(feat.name + ': Hew',
        why + '. Make one attack with ' + workflow.item.name + ' as a Bonus Action? Choose the target (or Cancel).', enemies.map(t => t.document),
        {skipDeadAndUnconscious: false, coverToken: mine.document, displayDistance: true, userId});
    const target = (pick?.result !== undefined ? pick.result : (pick?.[0]?.document ?? pick?.[0]))?.object;   // CAT 0.1.9: {result, skip}
    if (!target) return;
    if (inCombat) await MidiQOL.setBonusActionUsed(me);
    const activity = workflow.activity;
    setTimeout(() => workflowUtils.syntheticActivityRoll(activity, [target.document ?? target], nixFast({options: {workflowOptions: {targetConfirmation: 'none', nixHew: true}}})), 400);
};
 
// ---- Sentinel: roll / nearbyRollFinished / 50 (enemies within 5 ft, filtered by CAT) ----
const sentinel = async () => {
    const feat = document;
    const me = feat.parent;
    const mine = actorUtils.getFirstToken(me);
    const foe = workflow.token;
    if (!mine || !foe || !workflow.actor || workflow.actor.uuid === me.uuid) return;
    if (!workflow.activity?.hasAttack && !workflowUtils.isAttackType(workflow, 'attack')) return;
    if (foe.document.disposition === mine.disposition) return;
    const others = Array.from(workflow.hitTargets ?? []).filter(t => t.id !== mine.id);
    if (!others.length) return;
    if (tokenUtils.getDistance(mine, foe.document) > 5) return;
    const inCombat = !!game.combat?.started;
    if (inCombat && actorUtils.hasUsedReaction(me)) return;
    if (['incapacitated', 'unconscious', 'stunned', 'paralyzed', 'petrified'].some(s => me.statuses?.has(s))) return;
    let weapons = me.items.filter(i => i.type === 'weapon' && i.system.equipped && i.system.activities?.some(a => a.type === 'attack')
        && ['simpleM', 'martialM'].includes(i.system.type?.value));
    if (!weapons.length) weapons = me.items.filter(i => i.type === 'weapon' && i.system.equipped && i.system.activities?.some(a => a.type === 'attack'));
    if (!weapons.length) return;
    const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
    const text = foe.document.name + ' hit ' + others.map(t => t.document.name).join(', ') + ' right next to you. Use your reaction to make an Opportunity Attack against it?';
    let weapon;
    if (weapons.length === 1) {
        if (!await dialogUtils.confirm(feat.name + ': Guardian', text, {userId})) return;
        weapon = weapons[0];
    } else {
        weapon = await dialogUtils.selectDocumentDialog(feat.name + ': Guardian', text + ' Choose a weapon (or Cancel).', weapons, {userId});
        if (!weapon) return;
    }
    const activity = weapon.system.activities.find(a => a.type === 'attack');
    if (inCombat) await actorUtils.setReactionUsed(me);
    setTimeout(async () => {
        const wf = await workflowUtils.syntheticActivityRoll(activity, [foe.document ?? foe], nixFast({options: {workflowOptions: {targetConfirmation: 'none', nixSentinel: true}}}));
        const hit = wf?.hitTargets?.size ? wf.hitTargets.first() : null;
        if (hit?.actor) await effectUtils.createEffects(hit.actor, [{
            name: 'Sentinel: Halted', img: feat.img, origin: feat.uuid,
            duration: {value: 1, units: 'rounds', expiry: 'turnEnd'},
            description: 'Speed 0 for the rest of the current turn.',
            system: {changes: ['walk', 'fly', 'swim', 'climb', 'burrow'].map(k => ({key: 'system.attributes.movement.' + k, type: 'override', value: '0', priority: 60}))}
        }]);
    }, 300);
};
 
// ---- Chieftain's Fury: Earth Shatter (activity macros) ---------------------------------
// roll / activityPreItemRoll / 20: only while raging; second use costs Exhaustion. true cancels (CAT refunds).
const shatterGate = async () => {
    const me = workflow.actor;
    const isRage = e => !e.disabled && (e.flags?.cat?.identifier === 'rage' || e.flags?.['chris-premades']?.info?.identifier === 'rage'
        || /^(rage|raging|demonic rage|demons? rage|demon'?s rage)/i.test(e.name.trim()));
    const rage = me.effects.find(isRage);
    if (!rage) { ui.notifications.warn(workflow.activity.name + ': only while raging.'); return true; }
    if (rage.flags?.world?.nixShatterUsed) {
        const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
        const yes = await dialogUtils.confirm(workflow.activity.name,
            'You already used ' + workflow.activity.name + ' during this rage. Use it again and gain 1 level of Exhaustion?', {userId});
        if (!yes) return true;
        workflow.nixShatterExhaust = true;
    }
    workflow.nixShatterRage = rage.id;
};
// roll / activityPreambleComplete / 50: ground crack + shake. The area is a Region on v14.
const shatterAnim = async () => {
    if (!globalThis.Sequence) return;
    const area = workflow.template ?? workflow.region ?? null;
    const c = area?.object?.center ?? (area?.bounds ? {x: area.bounds.x + area.bounds.width / 2, y: area.bounds.y + area.bounds.height / 2} : null)
        ?? (Number.isFinite(area?.x) ? {x: area.x, y: area.y} : null);
    const at = c ?? workflow.token;
    const size = (Number(area?.distance) || 15) / canvas.scene.grid.distance;
    const crack = findAnim(['jb2a.impact.ground_crack.orange.02', 'jb2a.impact.ground_crack.orange.01', 'jb2a.impact.ground_crack.01.orange'], ['ground_crack']);
    const boulder = findAnim(['jb2a.impact.boulder.02', 'jb2a.impact.boulder.01'], ['impact.boulder']);
    const dust = findAnim(['jb2a.smoke.puff.ring.01.white.0', 'jb2a.smoke.puff.ring.01.white.1'], ['smoke.puff.ring', 'smoke.puff']);
    const seq = new Sequence();
    if (boulder && workflow.token) seq.effect().file(boulder).atLocation(workflow.token).scaleToObject(1.6);
    if (crack && at) seq.effect().file(crack).atLocation(at).size(size * 1.4, {gridUnits: true}).belowTokens().delay(250).fadeOut(1500);
    if (dust && at) seq.effect().file(dust).atLocation(at).size(size * 1.2, {gridUnits: true}).delay(350);
    try { seq.canvasPan().shake({duration: 900, strength: 6, rotation: false}).delay(250); } catch {}
    seq.play();
};
// roll / activitySavesComplete / 50: Small and Tiny creatures fail.
const shatterSmall = async () => {
    for (const t of Array.from(workflow.saves ?? [])) {
        if (!['tiny', 'sm'].includes(t.actor?.system.traits?.size)) continue;
        workflow.saves.delete(t);
        workflow.superSavers?.delete?.(t);
        workflow.semiSuperSavers?.delete?.(t);
        workflow.failedSaves.add(t);
    }
};
// roll / activityRollFinished / 50: Prone, mark the rage, Exhaustion on a repeat.
const shatterDone = async () => {
    const me = workflow.actor;
    for (const t of workflow.failedSaves ?? []) if (t.actor && !t.actor.statuses?.has('prone')) await t.actor.toggleStatusEffect('prone', {active: true});
    const rage = me.effects.get(workflow.nixShatterRage);
    if (rage) await rage.setFlag('world', 'nixShatterUsed', true);
    if (workflow.nixShatterExhaust) {
        const ex = Math.min(6, (me.system.attributes.exhaustion ?? 0) + 1);
        await documentUtils.update(me, {'system.attributes.exhaustion': ex});
        await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}), content: '<b>' + workflow.activity.name + ':</b> the strain costs ' + me.name + ' a level of Exhaustion (now ' + ex + ').'});
    }
};
// Fire Strike: roll / activityPreambleComplete / 50.
const fireStrikeAnim = async () => {
    if (!globalThis.Sequence || !workflow.token) return;
    const swing = findAnim(['jb2a.melee_generic.slash.01.orange', 'jb2a.melee_generic.slashing.one_handed'], ['melee_generic.slash']);
    const bolt = findAnim(['jb2a.fire_bolt.orange', 'jb2a.fire_bolt.dark_red'], ['fire_bolt']);
    const boom = findAnim(['jb2a.explosion.01.orange', 'jb2a.explosion.01.dark_red'], ['explosion.01', 'explosion']);
    const seq = new Sequence();
    if (swing) seq.effect().file(swing).atLocation(workflow.token).scaleToObject(2.2);
    for (const t of workflow.targets ?? []) {
        if (bolt) seq.effect().file(bolt).atLocation(workflow.token).stretchTo(t).delay(200);
        if (boom) seq.effect().file(boom).atLocation(t).scaleToObject(1.6).delay(bolt ? 650 : 200);
    }
    seq.play();
};
 
// ---- Javelin of Lightning (activity macros on "Lightning Bolt") --------------------------
const javelinAnim = async () => {
    const target = workflow.targets?.first?.();
    if (!globalThis.Sequence || !workflow.token || !target) return;
    const bolt = findAnim(['jb2a.lightning_bolt.wide.blue', 'jb2a.lightning_bolt.narrow.blue'], ['lightning_bolt.wide', 'lightning_bolt']);
    const strike = findAnim(['jb2a.lightning_strike.blue.0', 'jb2a.lightning_strike.blue'], ['lightning_strike']);
    const seq = new Sequence();
    if (bolt) seq.effect().file(bolt).atLocation(workflow.token).stretchTo(target);
    if (strike) seq.effect().file(strike).atLocation(target).scaleToObject(2).delay(bolt ? 400 : 0);
    seq.play();
};
const javelinLine = async () => {
    const mine = workflow.token;
    const target = workflow.targets?.first?.();
    if (!mine || !target) return;
    const a = mine.center, b = target.center;
    const px = canvas.grid.size / canvas.scene.grid.distance;
    const segDist = (p) => {
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    };
    const inLine = canvas.tokens.placeables.filter(t => t.actor && t.id !== mine.id && t.id !== target.id && !t.document.hidden
        && segDist(t.center) <= 2.5 * px + Math.min(t.w, t.h) / 2 - 1);
    if (!inLine.length) return;
    const zap = findAnim(['jb2a.static_electricity.01.blue', 'jb2a.static_electricity.02.blue'], ['static_electricity']);
    if (zap && globalThis.Sequence) { const s = new Sequence(); for (const t of inLine) s.effect().file(zap).atLocation(t).scaleToObject(1.4); s.play(); }
    const line = workflow.item.system.activities.find(x => x.name === 'Lightning Bolt: Line');
    if (line) await workflowUtils.syntheticActivityRoll(line, inLine.map(t => t.document ?? t), nixFast({options: {workflowOptions: {targetConfirmation: 'none'}}}));
};
 
// ---- Tina's Gravity Gloves ----------------------------------------------------------------
const glovesBond = async () => {
    const gloves = workflow.item;
    const me = workflow.actor;
    const THROW = {value: 20, long: 60};
    if (gloves.system.attunement && !gloves.system.attuned) return ui.notifications.warn(gloves.name + ': attune to the gloves first.');
    const unbond = async (w) => {
        const orig = w.getFlag('world', 'nixGravityOrig');
        if (!orig) return;
        const props = new Set(w.system.properties);
        if (!orig.thrown) props.delete('thr');
        await w.update({'system.properties': Array.from(props), 'system.range.value': orig.value, 'system.range.long': orig.long});
        await w.unsetFlag('world', 'nixGravityOrig');
    };
    const weapons = me.items.filter(i => i.type === 'weapon' && ['simpleM', 'martialM'].includes(i.system.type?.value));
    const current = weapons.filter(w => w.getFlag('world', 'nixGravityOrig'));
    const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
    const picked = await dialogUtils.selectDocumentDialog(gloves.name,
        'Bond one Heavy weapon or two other weapons. Bonded weapons can be thrown (' + THROW.value + '/' + THROW.long + ' ft) and recalled as a Bonus Action. Untick to release.',
        weapons, {max: 2, checkbox: true, sortAlphabetical: true, userId});
    if (!picked) return;
    let chosen = (Array.isArray(picked) ? picked : [picked]).filter(p => p && (p.amount === undefined || p.amount)).map(p => p.document ?? p);
    const heavy = chosen.find(w => w.system.properties.has('hev'));
    if (heavy && chosen.length > 1) { ui.notifications.info(gloves.name + ': a Heavy weapon takes both bonds, so only ' + heavy.name + ' is bonded.'); chosen = [heavy]; }
    for (const w of current) if (!chosen.some(c => c.id === w.id)) await unbond(w);
    for (const w of chosen) {
        if (w.getFlag('world', 'nixGravityOrig')) continue;
        await w.setFlag('world', 'nixGravityOrig', {thrown: w.system.properties.has('thr'), value: w.system.range?.value ?? null, long: w.system.range?.long ?? null});
        const props = new Set(w.system.properties); props.add('thr');
        await w.update({'system.properties': Array.from(props),
            'system.range.value': Math.max(Number(w.system.range?.value) || 0, THROW.value), 'system.range.long': Math.max(Number(w.system.range?.long) || 0, THROW.long)});
    }
    await gloves.setFlag('world', 'nixGravityBonded', chosen.map(w => w.id));
    await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
        content: '<b>' + gloves.name + ':</b> ' + (chosen.length ? 'bonded to ' + chosen.map(w => w.name).join(' and ') + '.' : 'no weapons bonded.')});
};
const glovesRecall = async () => {
    const gloves = workflow.item;
    const me = workflow.actor;
    const ids = gloves.getFlag('world', 'nixGravityBonded') ?? [];
    const names = ids.map(id => me.items.get(id)?.name).filter(Boolean);
    if (!names.length) return ui.notifications.warn(gloves.name + ': no weapons are bonded. Use Bond Weapons first.');
    const tok = workflow.token ?? actorUtils.getFirstToken(me)?.object;
    const pull = findAnim(['jb2a.energy_strands.in.blue.01', 'jb2a.energy_strands.in.purple.01'], ['energy_strands.in', 'energy_strands']);
    if (pull && tok && globalThis.Sequence) new Sequence().effect().file(pull).atLocation(tok).scaleToObject(2).play();
    await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
        content: '<b>' + gloves.name + ':</b> ' + names.join(' and ') + ' fl' + (names.length > 1 ? 'y' : 'ies') + ' back into ' + me.name + '\'s hands.'});
};
 
// =====================================================================
//  Install
// =====================================================================
 
// ---- 1. Vitality of the Tree ---------------------------------------------------------------
const vitality = find(/vitality of the tree/i);
const rageItem = actor.items.find(i => i.type === 'feat' && lc(i.name) === 'rage');
const demonsRage = find(/^demons? rage/i);
if (!vitality) report.push('<li><b>Vitality of the Tree</b> not found.</li>');
else {
    await vitality.update({'flags.world.nixLifeGiving': {turn: withAnim(lifeGiving), fade: run(lifeFade)}});
    if (demonsRage) {
        await setCat(vitality, ['Vitality: mark', 'Vitality: auto'], [
            entry('Vitality: mark', 'roll', 'actorPreItemRoll', 10, vitalityMark),
            entryAnim('Vitality: auto', 'roll', 'actorRollFinished', 400, vitalityAuto)]);
    } else await setCat(vitality, ['Vitality: mark', 'Vitality: auto'], []);
    await dropOld(vitality, ['Vitality: mark', 'Vitality: auto']);
    report.push('<li>Vitality of the Tree: ' + (premadeOn(vitality) === 'cpr2' ? 'Chris\'s Premades 2 handles it for his <b>Rage</b>. ' : '<b>apply Chris\'s Premades 2\'s Vitality of the Tree in the Medkit</b> (for his Rage). ')
        + (demonsRage ? 'Ours covers <b>' + demonsRage.name + '</b>: starting it grants the Vitality Surge temp HP, and Life-Giving Force asks at the start of each of his turns while raging.' : '') + '</li>');
    if (rageItem && premadeOn(rageItem) !== 'cpr2') report.push('<li><b>Rage</b> has no Chris\'s Premades 2 automation: apply it in the Medkit.</li>');
}

// ---- 1b. Demons Rage: Demonic Shape, Rage damage, Demonic Gamble ------------------------------
if (demonsRage) {
    // Its identifier is "rage", so CAT's Medkit offers Chris's Premades 2's Rage for it and "apply all" would rebuild it.
    if (!demonsRage.flags?.cat?.ignoreItem) await demonsRage.update({'flags.cat.ignoreItem': true});
    await setCat(demonsRage, ['Demons Rage: rage damage', 'Demons Rage: no spells'], [
        entryDemons('Demons Rage: rage damage', 'roll', 'actorOptionalBonusDamage', 100, demonsRageDamage),
        entryDemons('Demons Rage: no spells', 'roll', 'actorPreambleComplete', 100, demonsRageSpells)]);
    const rageAct = demonsRage.system.activities.get('utilityRageclass');
    if (rageAct) await setCat(rageAct, ['Demons Rage: concentration'], [entry('Demons Rage: concentration', 'roll', 'activityPreambleComplete', 100, demonsRageConcentration)]);
    else report.push('<li><b>' + demonsRage.name + ':</b> its rage activity was not found, so starting the rage won\'t end Concentration.</li>');
    const barbarian = actor.items.find(i => i.type === 'class' && i.system.identifier === 'barbarian');
    report.push('<li>' + demonsRage.name + ': while its rage runs, hits with a Strength weapon or Unarmed Strike add his Barbarian Rage Damage (also in the demon form; not while his normal Rage is on, which adds its own). Spells can\'t be cast during it (the slot comes back), and starting it ends Concentration. '
        + (barbarian ? '' : '<b>No Barbarian class found: nothing to add.</b> ') + 'The Medkit\'s "apply all" skips it now; <b>don\'t apply an automation to it by hand</b>.</li>');
    // "Demonic Rage", or "Demons Rage" since Nix renamed it (2026-11-30).
    const rageFx = demonsRage.effects.find(e => /^(demonic rage|demon'?s'? rage)$/i.test(e.name.trim()));
    if (!rageFx) report.push('<li><b>' + demonsRage.name + ':</b> no "Demonic Rage" / "Demons Rage" effect on the item, so its resistances were not checked and it has no aura.</li>');
    else {
        const had = rageFx.toObject().system?.changes ?? [], next = demonicRageChanges(had);
        const changed = JSON.stringify(had) !== JSON.stringify(next);
        if (changed) await rageFx.update({'system.changes': next});
        await setCat(rageFx, ['Demons Rage: aura', 'Demons Rage: aura end'], [entryAura('Demons Rage: aura', 'created', auraCreated), entryAura('Demons Rage: aura end', 'deleted', auraDeleted)]);
        report.push('<li>Rage animation: Chris\'s Premades 2\'s red Rage, with the aura while the effect is on him (also in the demon form; needs Sequencer and JB2A Patreon).'
            + (rageFx.flags?.autoanimations?.isEnabled ? ' <b>Automated Animations also has one on this effect: turn it off, or both show.</b>' : '') + '</li>');
        report.push('<li>' + rageFx.name + ' effect: Bludgeoning, Piercing and Slashing resistance, advantage on Strength checks and saves, and the raging flag Branches of the Tree checks'
            + (changed ? ' (fixed; <b>a rage already running keeps the old one, start it again</b>)' : '') + '.</li>');
    }
    if (rageAct) {
        // The rage activity listed an effect that no longer exists on the item.
        const listed = rageAct.toObject().effects ?? [], real = listed.filter(e => demonsRage.effects.get(e._id));
        if (real.length && real.length !== listed.length) await rageAct.update({effects: real});
    }
    const shape = demonsRage.system.activities.get('xCReu09PRuia0euN') ?? demonsRage.system.activities.contents.find(a => a.type === 'transform');
    const wild = actor.items.find(i => i.type === 'feat' && (i.system.identifier === 'wild-shape' || lc(i.name) === 'wild shape'));
    if (!shape) report.push('<li><b>Demonic Shape</b> (transform activity) not found on ' + demonsRage.name + '.</li>');
    else if (!wild) report.push('<li><b>Demonic Shape:</b> he has no Wild Shape feature to spend, so it was left as it is.</li>');
    else {
        const src = shape.toObject();
        const was = (src.consumption?.targets ?? []).find(t => t.type === 'itemUses');
        const upd = {'consumption.targets': [{type: 'itemUses', value: '1', target: wild.id, scaling: {}}],
            'flags.world.nixDemonicShape': {revert: withDemons(shapeRevert), expire: withAura(shapeExpire), aura: withAura(auraOnForm)}};
        // With "Items" kept, every item comes along whatever the window says; the window decides now (as in Wild Shape).
        const dropItems = (src.settings?.keep ?? []).includes('items');
        if (dropItems) upd['settings.keep'] = src.settings.keep.filter(k => k !== 'items');
        await shape.update(upd);
        await setCat(demonsRage.system.activities.get(shape.id), ['Demonic Shape: window', 'Demonic Shape: form'], [
            entryDemons('Demonic Shape: window', 'roll', 'activityPreTargeting', 50, shapePre),
            entryDemons('Demonic Shape: form', 'roll', 'activityRollFinished', 50, shapePost)]);
        report.push('<li>Demonic Shape: opens the Known Forms / Equipment window (' + (src.profiles?.length ?? 0) + ' forms), spends 1 ' + wild.name + ' use'
            + (was && String(was.value) !== '1' ? ' (it spent ' + was.value + ')' : '') + ', brings the chosen gear and his Demons Rage effects, and puts a revert item on the form. Reverting doesn\'t end the rage; the rage ending doesn\'t revert.'
            + (dropItems ? ' Its "keep items" setting was switched off so the Equipment boxes decide.' : '') + '</li>');
    }
    // The forms' Rend attacks, on the world actors Demonic Shape points at.
    if (shape) {
        const done = [], missing = [];
        for (const p of shape.toObject().profiles ?? []) {
            const form = p.uuid && !p.uuid.startsWith('Compendium.') ? await fromUuid(p.uuid) : null;
            const rend = form?.items.find(i => /^rend\b/i.test(i.name.trim()));
            const attack = rend?.system.activities.contents.find(a => a.type === 'attack');
            if (!attack) { missing.push(form?.name ?? p.uuid ?? p._id); continue; }
            await attack.update(rendUpdate(attack.toObject()));
            if (!rend.flags?.world?.nixRend) await rend.update({'flags.world.nixRend': true});
            done.push(form.name);
        }
        if (done.length) report.push('<li>Rend on ' + done.join(', ') + ': a Strength attack (Strength + Proficiency to hit, Strength to damage), so the Rage damage counts. A form already taken keeps the old one.</li>');
        if (missing.length) report.push('<li><b>Rend</b> not found on: ' + missing.join(', ') + '.</li>');
    }
    // Demonic Gamble and Blood Price: keep the macros in step with the module (they are also their own Nix Fix entries).
    const moduleMacro = async (file, marker) => {
        try {
            const res = await fetch(foundry.utils.getRoute('modules/nix-module/automations/fools-journey/quez/v14/' + file) + '?v=' + (game.modules.get('nix-module')?.version ?? ''), {cache: 'no-cache'});
            const code = res.ok ? await res.text() : '';
            return code.includes(marker) ? code : null;
        } catch (err) { console.warn('Quez fixes (v14): could not load ' + file, err); return null; }
    };
    const price = await moduleMacro('blood-price-embedded.js', 'BLOOD PRICE: Chris');
    if (!price) report.push('<li><b>Blood Price:</b> could not load its macro from the module. Apply "Blood Price" in the Nix Fix window instead.</li>');
    else {
        await setCat(demonsRage, ['Blood Price'], [{name: 'Blood Price', event: 'save', pass: 'actorBonus', macros: [{priority: 50, macro: price}]}]);
        report.push('<li>Blood Price: only while the Demons Rage rage is on him (his normal Rage doesn\'t count; the demon form does).</li>');
    }
    const gamble = demonsRage.system.activities.get('1ElBYWonGdYEqfUk') ?? actByName(demonsRage, 'Demonic Gamble');
    if (!gamble) report.push('<li><b>Demonic Gamble</b> activity not found on ' + demonsRage.name + '.</li>');
    else {
        const code = await moduleMacro('demonic-gamble-embedded.js', 'DEMONIC GAMBLE: Chris');
        if (!code) report.push('<li><b>Demonic Gamble:</b> could not load its macro from the module. Apply "Demonic Gamble" in the Nix Fix window instead.</li>');
        else {
            await setCat(gamble, ['Demonic Gamble'], [{name: 'Demonic Gamble', event: 'roll', pass: 'activityPreItemRoll', macros: [{priority: 50, macro: code}]}]);
            report.push('<li>Demonic Gamble: only while the Demons Rage rage is on him (his normal Rage doesn\'t count; the demon form does).</li>');
        }
    }
}
 
// ---- 2. Great Weapon Master ------------------------------------------------------------------
const gwm = find(/great weapon master/i);
if (!gwm) report.push('<li><b>Great Weapon Master</b> not found.</li>');
else if (premadeOn(gwm) === 'cpr2') {
    await setCat(gwm, ['GWM: Heavy Weapon Mastery', 'GWM: Hew'], []);
    await dropOld(gwm, ['GWM: Heavy Weapon Mastery', 'GWM: Hew']);
    report.push('<li>Great Weapon Master uses Chris\'s Premades 2 (ours removed).</li>');
} else {
    const old = gwm.effects.filter(e => !e.getFlag('world', 'nixKeep') && (e.system?.changes ?? []).some(c => /bonuses|damage/i.test(c.key)) && !e.disabled);
    for (const e of old) await e.update({disabled: true});
    await setCat(gwm, ['GWM: Heavy Weapon Mastery', 'GWM: Hew'], [
        entry('GWM: Heavy Weapon Mastery', 'roll', 'actorDamageRollBonuses', 250, gwmDamage),
        entry('GWM: Hew', 'roll', 'actorRollFinished', 450, gwmHew)]);
    await dropOld(gwm, ['GWM: Heavy Weapon Mastery', 'GWM: Hew']);
    const actorToggle = actor.effects.filter(e => /great weapon master/i.test(e.name));
    report.push('<li>Great Weapon Master: +Proficiency Bonus on Heavy weapon hits (Attack action, his turn); Hew after a melee crit or a kill.'
        + (old.length ? ' Old toggle effect switched off (' + old.map(e => e.name).join(', ') + ').' : '')
        + (actorToggle.length ? ' <b>A "Great Weapon Master" effect is active on him</b> (the old toggle): delete it, or damage gets the bonus twice.' : '') + '</li>');
}
 
// ---- 3. Sentinel ----------------------------------------------------------------------------
const sentinelItem = actor.items.find(i => i.type === 'feat' && /^sentinel\b/i.test(i.name));
if (!sentinelItem) report.push('<li><b>Sentinel</b> not found.</li>');
else {
    await setCat(sentinelItem, ['Sentinel: Guardian'], [entry('Sentinel: Guardian', 'roll', 'nearbyRollFinished', 50, sentinel, {distance: 5, dispositions: 'enemy'})]);
    await dropOld(sentinelItem, ['Sentinel: Guardian']);
    report.push('<li>Sentinel: when an enemy within 5 ft hits someone else, he is asked to use his reaction for an Opportunity Attack; a hit drops its Speed to 0 for the turn.</li>');
}
 
// ---- 4. Chieftain's Fury ----------------------------------------------------------------------
const fury = find(/chieftain'?s fury/i);
if (!fury) report.push('<li><b>Chieftain\'s Fury</b> not found.</li>');
else {
    const shatter = fury.system.activities.contents.find(a => /earth ?shatter/i.test(a.name));
    const fire = fury.system.activities.contents.find(a => /fire ?strike/i.test(a.name));
    if (shatter) {
        await shatter.update({'save.dc': {calculation: 'str', formula: ''},
            'target.template': {count: '1', contiguous: false, type: 'cube', size: '15', width: '', height: '', units: 'ft'}});
        await setCat(fury.system.activities.get(shatter.id), ['Earth Shatter: rage', 'Earth Shatter: animation', 'Earth Shatter: small fail', 'Earth Shatter: result'], [
            entry('Earth Shatter: rage', 'roll', 'activityPreItemRoll', 20, shatterGate),
            entryAnim('Earth Shatter: animation', 'roll', 'activityPreambleComplete', 50, shatterAnim),
            entry('Earth Shatter: small fail', 'roll', 'activitySavesComplete', 50, shatterSmall),
            entry('Earth Shatter: result', 'roll', 'activityRollFinished', 50, shatterDone)]);
        report.push('<li>Earth Shatter: only while raging; first use per rage free, then asks before 1 Exhaustion. 15 ft cube, Str save DC, Small/Tiny fail, failed saves Prone. Animation.</li>');
    } else report.push('<li>Chieftain\'s Fury: no <b>Earth Shatter</b> activity found.</li>');
    if (fire) {
        await setCat(fury.system.activities.get(fire.id), ['Fire Strike: animation'], [entryAnim('Fire Strike: animation', 'roll', 'activityPreambleComplete', 50, fireStrikeAnim)]);
        report.push('<li>Fire Strike: swing, fire bolt and explosion animation.</li>');
    }
    await dropOld(fury, ['Earth Shatter: rage', 'Earth Shatter: animation', 'Earth Shatter: small fail', 'Earth Shatter: result', 'Fire Strike: animation']);
}
 
// ---- 5. Javelin of Lightning --------------------------------------------------------------------
const jav = find(/javelin of lightning/i);
if (!jav) report.push('<li><b>Javelin of Lightning</b> not found.</li>');
else {
    const keep = jav.system.activities.contents.find(a => a.type === 'attack' && !/lightning/i.test(a.name)
        && !(a.damage?.parts ?? []).some(p => [...(p.types ?? [])].includes('lightning')));
    const removed = [];
    for (const a of jav.system.activities.contents) if (a.id !== keep?.id && !['Lightning Bolt', 'Lightning Bolt: Line'].includes(a.name)) { removed.push(a.name); await jav.update({['system.activities.-=' + a.id]: null}); }
    if (!jav.system.uses?.max) await jav.update({'system.uses': {max: '1', spent: 0, recovery: [{period: 'dawn', type: 'recoverAll'}]}});
    const bolt = await ensureActivity(jav, 'Lightning Bolt', 'attack', {
        img: 'icons/magic/lightning/bolt-strike-blue.webp',
        activation: {type: 'action', value: 1, override: true},
        consumption: {targets: [{type: 'itemUses', target: '', value: '1', scaling: {}}], scaling: {allowed: false}},
        range: {value: '120', units: 'ft', override: true},
        target: {affects: {type: 'creature', count: '1'}, override: true},
        attack: {type: {value: 'ranged', classification: 'weapon'}},
        damage: {includeBase: true, parts: [{number: 4, denomination: 6, types: ['lightning']}]}
    });
    const line = await ensureActivity(jav, 'Lightning Bolt: Line', 'save', {
        img: 'icons/magic/lightning/bolt-forked-blue.webp',
        activation: {type: 'special', value: null, override: true},
        consumption: {targets: [], scaling: {allowed: false}},
        target: {affects: {type: 'creature', count: ''}, override: true},
        save: {ability: ['dex'], dc: {calculation: '', formula: '13'}},
        damage: {onSave: 'half', parts: [{number: 4, denomination: 6, types: ['lightning']}]}
    });
    // Hide the helper: dnd5e riders (Chris's Premades 1's hiddenActivities flag isn't read on v14).
    const riders = Array.from(new Set([...(jav.flags?.dnd5e?.riders?.activity ?? []), line.id]));
    await jav.update({'flags.dnd5e.riders.activity': riders});
    await setCat(bolt, ['Lightning Bolt: animation', 'Lightning Bolt: line'], [
        entryAnim('Lightning Bolt: animation', 'roll', 'activityPreambleComplete', 50, javelinAnim),
        entryAnim('Lightning Bolt: line', 'roll', 'activityRollFinished', 50, javelinLine)]);
    if (jav.flags?.['chris-premades']?.embeddedActivityMacros) await jav.update({'flags.chris-premades.-=embeddedActivityMacros': null});
    report.push('<li>Javelin of Lightning: <b>Lightning Bolt</b> (1/dawn): ranged attack (javelin + 4d6 lightning on a hit) and a DC 13 Dex save for 4d6 lightning on every other creature in the 5-ft line.'
        + (removed.length ? ' Removed old activities: ' + removed.join(', ') + '.' : '')
        + (premadeOn(jav) === 'cpr1' ? ' (It still carries a Chris\'s Premades 1 tag, which does nothing. <b>Don\'t apply a Medkit automation to it</b>: that would wipe these activities.)' : '') + '</li>');
}
 
// ---- 6. Tina's Gravity Gloves --------------------------------------------------------------------
const gloves = find(/gravity gloves/i);
if (!gloves) report.push('<li><b>Tina\'s Gravity Gloves</b> not found.</li>');
else {
    for (const a of gloves.system.activities.contents) if (!['Bond Weapons', 'Recall Weapons'].includes(a.name)) await gloves.update({['system.activities.-=' + a.id]: null});
    if (!gloves.system.attunement) await gloves.update({'system.attunement': 'required'});
    const bond = await ensureActivity(gloves, 'Bond Weapons', 'utility', {
        img: 'icons/magic/control/silhouette-hold-change-blue.webp',
        activation: {type: 'special', value: null, override: true}, consumption: {targets: [], scaling: {allowed: false}},
        range: {units: 'self', override: true}, target: {affects: {type: 'self'}, override: true}});
    const recall = await ensureActivity(gloves, 'Recall Weapons', 'utility', {
        img: 'icons/magic/movement/pinwheel-turning-blue.webp',
        activation: {type: 'bonus', value: 1, override: true}, consumption: {targets: [], scaling: {allowed: false}},
        range: {units: 'self', override: true}, target: {affects: {type: 'self'}, override: true}});
    await setCat(bond, ['Gravity Gloves: bond'], [entry('Gravity Gloves: bond', 'roll', 'activityRollFinished', 50, glovesBond)]);
    await setCat(recall, ['Gravity Gloves: recall'], [entryAnim('Gravity Gloves: recall', 'roll', 'activityRollFinished', 50, glovesRecall)]);
    await dropOld(gloves, ['Gravity Gloves: bond', 'Gravity Gloves: recall']);
    report.push('<li>Tina\'s Gravity Gloves: <b>Bond Weapons</b> (one Heavy or two others gain Thrown 20/60) and <b>Recall Weapons</b> (Bonus Action).</li>');
}
 
// ---- 7. Hold Person (Chris's Premades 2 does the repeat save on v14) ---------------------------------
const hold = actor.items.find(i => i.type === 'spell' && lc(i.name) === 'hold person');
if (hold) {
    await dropOld(hold, ['Hold spell live DC']);
    report.push('<li>Hold Person: ' + (premadeOn(hold) === 'cpr2' ? 'Chris\'s Premades 2 handles the repeat save.' : '<b>apply Chris\'s Premades 2\'s Hold Person in the Medkit</b> (repeat save at the end of each turn). The old v13 macro was removed.') + '</li>');
}
 
// ---- 7b. Belt of Dwarvenkind: darkvision through his senses (1.7.9) --------------------------------
// v14 effect had token.sight.* changes (DAE's ATL migration) that rewrite the token's vision directly, and the old
// system.attributes.senses.darkvision key, which dnd5e 6 ignores. Writing the token's sight bypasses dnd5e's
// "Sync Senses to Token Vision" / Vision 5e, so his token used its stored vision angle (a 135-degree cone) while the
// belt was on. Now: the belt's sight keys are removed and nothing replaces them (Nix 2026-11-28: his Devil's Sight,
// 120 ft through Vision 5e, already beats the belt's 60 ft darkvision). The belt's other changes stay.
{
    const belt = actor.items.find(i => /belt of dwarvenkind/i.test(i.name));
    const sightish = c => /^(token|ATL)\.sight\./.test(String(c.key)) || String(c.key) === 'system.attributes.senses.darkvision';
    const done = [];
    for (const e of belt?.effects ?? []) {
        const src = e.toObject();
        const path = src.system?.changes ? 'system.changes' : 'changes';
        const changes = foundry.utils.getProperty(src, path) ?? [];
        if (!changes.some(sightish)) continue;
        const next = changes.filter(c => !sightish(c));
        await e.update({[path]: next});
        done.push(e.name);
    }
    if (done.length) report.push('<li><b>Belt of Dwarvenkind:</b> its token vision overrides are gone (vision back to 360 with the belt on; his Devil\'s Sight 120 ft covers the dark).</li>');
    else if (belt) report.push('<li>Belt of Dwarvenkind: no token vision overrides (already fixed).</li>');
}

// ---- 8. What's left --------------------------------------------------------------------------------------
{
    const later = [];
    const cpr1 = actor.items.filter(i => premadeOn(i) === 'cpr1' && !/demons? rage|javelin of lightning|hold person/i.test(i.name));
    if (cpr1.length) later.push('Still tagged for Chris\'s Premades 1 (does nothing on v14; re-apply in the Medkit if Chris\'s Premades 2 has it): ' + cpr1.map(i => i.name).join(', ') + '.');
    const dupes = Object.entries(actor.items.contents.reduce((m, i) => ((m[i.type + '|' + i.name] = (m[i.type + '|' + i.name] ?? 0) + 1), m), {}))
        .filter(([k, n]) => n > 1 && !k.startsWith('class|')).map(([k, n]) => k.split('|')[1] + ' x' + n);
    if (dupes.length) later.push('Duplicate items (check which to delete): ' + dupes.join(', ') + '.');
    const oldRage = actor.effects.filter(e => /^rage$/i.test(e.name.trim()) && e.flags?.['chris-premades'] && !e.flags?.cat);
    if (oldRage.length) later.push('A Rage effect from v13 is still on him (Chris\'s Premades 1). End it before testing.');
    for (const l of later) report.push('<li><i>' + l + '</i></li>');
}
 
await ChatMessage.create({whisper: [game.user.id], content: '<b>Quez fixes (v14) on ' + actor.name + '</b><ul>' + report.join('') + '</ul>'});
 