// =====================================================================
//  NIX FIX: Court of Ravenloft, table-test fixes of 2026-11-12 (1.7.1), v13 and v14
//
//   Hellsight (Lucian's boon): the token switches to its Truesight vision mode while the
//     effect is on (the old mode comes back after), and Darkness's Blinded comes off when it
//     starts (cast inside Darkness); when it ends inside Darkness he's blinded again (v13).
//   Invoke Hell: Honey-Sweet Blades (Lucian): 1 minute; weapon attacks against a creature
//     carrying his seal have advantage, and a hit is a critical hit.
//   Vengeful Shot (v13): one prompt. The weapon is picked (ranged first), asked only if several fit.
//   Infernal Conduit (v13): its dice are the activity's own damage (fixes installer); this
//     file keeps Chris's Premades' range check (5 ft, 30 with Unfettered) and the heal / cost.
//   Mage Slayer (2024): concentration breaker (disadvantage on the concentration save of a
//     creature she damages) and Guarded Mind (api.court.guardedMind, called from the feat's
//     save-bonus macro the fixes installer writes). 1.8.0: also Petra's (flags.nix-module.mageSlayer),
//     every creature damaged in the workflow (Midi's isDamaged), not only attack targets.
//  Activity kinds (flags.nix-module.court): honeySweet, vengefulShot, conduit.
// =====================================================================
import {MODULE_ID, TITLE} from '../constants.mjs';
import {isActiveGM, sealsOf} from './illrigger.mjs';
import {cpr, fxAll, isCat, MODES, HOOKS, ident} from './engine.mjs';
import {ltOf, gm} from './lieutenants.mjs';
import {conduitRange as conduitFt} from './illrigger-range.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const say = (actor, content) => ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}), content});
const kindOf = activity => activity?.flags?.[MODULE_ID]?.court ?? null;
const gmId = () => game.users.activeGM?.id ?? game.user.id;
const tokUuid = t => t?.document?.uuid ?? t?.uuid;
const isWeaponAttack = wf => wf?.item?.type === 'weapon' && wf?.activity?.type === 'attack';
const dist = (a, b) => (cpr()?.tokenUtils?.getDistance ?? MidiQOL.getDistance)(a, b, {});

// ======================================================== Hellsight
export const HELLSIGHT = /hell ?sight/i;
const isHellsight = e => !!e && !e.transfer && HELLSIGHT.test(e.name ?? '');
function truesightMode() {
    const modes = CONFIG.Canvas?.visionModes ?? {};
    return ['truesight', 'trueSight', 'trueseeing'].find(k => modes[k]) ?? null;
}
async function onHellsightOn(effect) {
    const actor = effect.parent;
    if (!(actor instanceof Actor)) return;
    const mode = truesightMode();
    for (const t of actor.getActiveTokens(false, true)) {
        const sight = t.sight ?? {};
        const upd = {};
        if (mode && sight.visionMode !== mode) {
            upd['flags.' + MODULE_ID + '.hellsightVision'] = {mode: sight.visionMode ?? 'basic', range: sight.range ?? 0};
            upd['sight.visionMode'] = mode;
            upd['sight.range'] = Math.max(Number(sight.range) || 0, 60);
        }
        if (Object.keys(upd).length) await t.update(upd);
    }
    if (!mode) console.warn(TITLE + ' | Hellsight: no Truesight vision mode registered (Vision 5e?); the vision mode was left as is.');
    // Inside Darkness when it starts: the Blinded that Darkness gave goes.
    const blind = actor.effects.filter(e => e.flags?.world?.nixDarkBlind);
    if (blind.length) {
        await actor.deleteEmbeddedDocuments('ActiveEffect', blind.map(e => e.id));
        await say(actor, '<b>Hellsight:</b> ' + esc(actor.name) + ' sees through the Darkness (no longer blinded).');
    }
}
async function onHellsightOff(effect) {
    const actor = effect.parent;
    if (!(actor instanceof Actor)) return;
    if (actor.effects.some(e => e.id !== effect.id && isHellsight(e))) return;
    for (const t of actor.getActiveTokens(false, true)) {
        const prev = t.flags?.[MODULE_ID]?.hellsightVision;
        if (!prev) continue;
        await t.update({'sight.visionMode': prev.mode, 'sight.range': prev.range, ['flags.' + MODULE_ID + '.-=hellsightVision']: null});
    }
    if (!isCat()) await reblind(actor).catch(err => console.error(TITLE + ' | Hellsight (Darkness)', err));
}
// v13: back inside a Chris's Premades Darkness template with nothing to see through it -> Blinded again.
async function reblind(actor) {
    const tok = actor.getActiveTokens()[0];
    const tu = cpr()?.templateUtils;
    if (!tok || !tu?.getTokensInTemplate || !canvas.templates) return;
    const ranges = actor.system.attributes?.senses?.ranges ?? actor.system.attributes?.senses ?? {};
    const dm = tok.document.detectionModes;
    const tokenMode = id => { const m = Array.isArray(dm) ? dm.find(x => x.id === id) : dm?.[id]; return m && m.enabled !== false && (m.range ?? 0) > 0; };
    const sees = (actor.flags?.['chris-premades']?.senses?.magicalDarkness ?? 0) > 0 || tokenMode('devilsSight')
        || (ranges.blindsight ?? 0) > 0 || (ranges.truesight ?? 0) > 0 || tokenMode('blindsight') || tokenMode('seeAll');
    if (sees) return;
    for (const tpl of canvas.templates.placeables) {
        if (!tpl.document.flags?.['chris-premades']?.template?.visibility?.magicalDarkness) continue;
        const inside = Array.from(tu.getTokensInTemplate(tpl.document ?? tpl) ?? []).some(t => (t.document ?? t).id === tok.document.id);
        if (!inside || actor.effects.some(e => e.flags?.world?.nixDarkBlind === tpl.document.uuid)) continue;
        await actor.createEmbeddedDocuments('ActiveEffect', [{name: 'Darkness: Blinded', img: 'icons/magic/perception/silhouette-stealth-shadow.webp',
            origin: tpl.document.flags?.dnd5e?.origin ?? tpl.document.uuid, statuses: ['blinded'], description: 'Inside magical Darkness without a way to see through it.',
            flags: {world: {nixDarkBlind: tpl.document.uuid}}}]);
        await say(actor, '<b>Hellsight</b> ends: ' + esc(actor.name) + ' is blind in the Darkness again.');
        return;
    }
}
function onCreateEffect(effect) {
    if (!isActiveGM() || !isHellsight(effect)) return;
    onHellsightOn(effect).catch(err => console.error(TITLE + ' | Hellsight', err));
}
function onDeleteEffect(effect) {
    if (!isActiveGM() || !isHellsight(effect)) return;
    onHellsightOff(effect).catch(err => console.error(TITLE + ' | Hellsight', err));
}

// ======================================================== Honey-Sweet Blades
const honeyOn = a => a?.effects.find(e => !e.disabled && e.flags?.[MODULE_ID]?.honeySweet) ?? null;
async function honeySweet(actor) {
    const old = honeyOn(actor);
    if (old) await old.delete();
    await actor.createEmbeddedDocuments('ActiveEffect', fxAll([{name: 'Invoke Hell: Honey-Sweet Blades', img: 'icons/skills/melee/blade-tip-chipped-blood-red.webp', transfer: false,
        duration: {seconds: 60}, description: 'His next weapon attack against a creature carrying his seal has advantage, and a hit is a critical hit. Ends after that hit (1 minute at most).',
        flags: {[MODULE_ID]: {honeySweet: {owner: actor.uuid}}}}]));
    await say(actor, '<b>Invoke Hell: Honey-Sweet Blades:</b> ' + esc(actor.name) + '\'s next weapon attack against a creature carrying his seal has advantage, and a hit is a critical hit (1 minute at most).');
}
const sealedBy = (t, a) => !!t?.actor && sealsOf(t.actor, a).length > 0;
async function honeyPreamble(wf) {
    const a = wf.actor;
    if (!honeyOn(a) || !isWeaponAttack(wf) || wf.nixHoney) return;
    const t = wf.targets?.first?.();
    if (!sealedBy(t, a)) return;
    wf.nixHoney = true;
    await a.createEmbeddedDocuments('ActiveEffect', fxAll([{name: 'Honey-Sweet Blades (advantage)', img: 'icons/skills/melee/blade-tip-chipped-blood-red.webp', transfer: false,
        duration: {turns: 1}, changes: [{key: 'flags.midi-qol.advantage.attack.all', mode: MODES.OVERRIDE, value: '1', priority: 20}],
        flags: {dae: {specialDuration: ['1Attack']}, [MODULE_ID]: {transient: true}}}]));
}
// 1.8.0 (Nix 2026-12-10, Lucian v14): it ends with his first hit on a sealed creature (it lasted the full minute).
async function honeyHit(wf) {
    const a = wf.actor, on = honeyOn(a);
    if (!wf.nixHoney || !on || !wf.hitTargets?.size) return;
    if (!sealedBy(wf.hitTargets.first(), a)) return;
    if (!wf.isCritical) {
        await wf.setAttackRoll(cpr().rollUtils.makeCritical(wf.attackRoll));
        wf.isCritical = true;
    }
    await on.delete().catch(() => {});
    await say(a, '<b>Honey-Sweet Blades:</b> the hit is a critical hit, and Honey-Sweet Blades ends.');
}

// ======================================================== Vengeful Shot (v13)
async function vengefulShot(wf) {
    const a = wf.actor, t = wf.targets?.first?.();
    if (!t) return ui.notifications.warn('Vengeful Shot: target the creature first.');
    const weapons = a.items.filter(i => i.type === 'weapon' && i.system.equipped && i.system.activities?.some?.(x => x.type === 'attack'));
    if (!weapons.length) return ui.notifications.warn('Vengeful Shot: no equipped weapon.');
    const me = wf.token;
    const reach = w => { const r = w.system.range ?? {}; return Math.max(Number(r.long) || 0, Number(r.value) || 0, Number(r.reach) || 0, w.system.properties?.has?.('rch') ? 10 : 5); };
    const d = me ? dist(me, t) : 0;
    const fits = weapons.filter(w => reach(w) >= d);
    const ranged = fits.filter(w => /R$/.test(w.system.type?.value ?? '') || w.system.properties?.has?.('thr'));
    const pool = ranged.length ? ranged : (fits.length ? fits : weapons);
    let w = pool[0];
    if (pool.length > 1) {
        const id = await cpr().dialogUtils.buttonDialog(wf.item.name, 'Which weapon?', pool.map(i => [i.name, i.id]), {userId: gmId()});
        w = a.items.get(id);
        if (!w) return;
    }
    await featureAttack(w, [t], wf.item);
}
// 1.7.4 (cr-dayus-18, "still two pop-ups"): Chris's Premades' specialItemUse rolled the weapon ITEM with
// no options, so a weapon with more than one activity opened dnd5e's "choose an activity" window and
// Midi asked to confirm the target it had just been given. This rolls the weapon's attack activity
// itself, at that target, with no Target Confirmation (engine.mjs fixedTargets), and keeps specialItemUse's
// one trick: for that roll the weapon's activation is "special", so it doesn't spend his action.
export function attackActivityOf(w) {
    const list = w?.system?.activities?.contents ?? Array.from(w?.system?.activities ?? []);
    return list.find(x => x.type === 'attack') ?? null;
}
export async function featureAttack(w, targets, source) {
    const u = cpr();
    const act = attackActivityOf(w);
    if (!act) return u.workflowUtils.syntheticItemRoll(w, targets, {consumeUsage: true, consumeResources: true});
    let ench = null;
    try {
        ench = await u.itemUtils?.enchantItem?.(w, {name: source?.name ?? 'Vengeful Shot', img: source?.img ?? w.img, origin: source?.uuid, duration: {seconds: 1},
            changes: Object.keys(CONFIG.DND5E?.activityTypes ?? {attack: 1}).flatMap(k => [
                {key: 'activities[' + k + '].activation.type', mode: 5, value: 'special', priority: 20},
                {key: 'system.activation.type', mode: 5, value: 'special', priority: 20}])}) ?? null;
    } catch (err) { console.warn(TITLE + ' | Vengeful Shot (activation)', err); }
    try { return await u.workflowUtils.syntheticActivityRoll(act, targets, {consumeUsage: true, consumeResources: true}); }
    finally { if (ench) await (u.genericUtils?.remove?.(ench) ?? ench.delete?.())?.catch?.(() => {}); }
}

// ======================================================== Infernal Conduit (v13)
function conduitRange(wf) {
    const t = wf.targets?.first?.();
    if (!wf.token || !t) return true;
    const max = conduitFt(wf.actor);
    if (dist(wf.token, t) <= max) return true;
    ui.notifications.info('Infernal Conduit: the target must be within ' + max + ' ft.');
    wf.aborted = true;
    return false;
}
async function conduitAfter(wf) {
    const t = wf.targets?.first?.();
    if (!t?.actor || !wf.token) return;
    const u = cpr().workflowUtils;
    const types = u.getDamageTypes?.(wf.damageRolls) ?? new Set();
    const type = types.first?.() ?? Array.from(types)[0];
    if (!type) return;
    const amount = Math.abs(u.getTotalDamageOfType?.(wf.damageDetail, t.actor, type) ?? 0);
    if (!amount) return;
    await u.applyDamage([wf.token], amount, type === 'necrotic' ? 'healing' : 'none');
    if (wf.actor.system.attributes.hp.value === 0 && wf.actor.type === 'character') await wf.actor.update({'system.attributes.death.success': 3});
}

// ======================================================== Mage Slayer (2024)
// Whose Mage Slayer is Nix Fix's: the lieutenants' fixes keep the feat's id in their court config (ltOf().mageSlayer);
// 1.8.0: anyone else's fixes (Petra) put it in flags.nix-module.mageSlayer on the actor.
export function mageSlayerItem(a) {
    const id = ltOf(a)?.mageSlayer || a?.flags?.[MODULE_ID]?.mageSlayer;
    return id ? a.items.get(id) ?? null : null;
}
const concentrating = a => !!a && (a.statuses?.has?.(CONFIG.specialStatusEffects?.CONCENTRATING ?? 'concentrating') || a.effects.some(e => !e.disabled && e.statuses?.has?.('concentrating')));
// Concentration Breaker, 1.8.0: on Midi's isDamaged (v13 and v14: once per target and damage list, with the damage
// worked out and before it's applied, so before the concentration save). Every creature the workflow damages counts
// (attack hits and save / area spells alike), only if it loses hit points (temp HP too when Midi checks
// concentration for those), once per creature per workflow. The effect goes after its next Con save:
// "isSave.con" on v13 + v14 (v13 Midi 13.0.73 never matches "isConcentrationSave"), "isConcentrationSave" on v14.
const tempChecks = () => { try { return !!globalThis.MidiQOL?.configSettings?.()?.tempHPDamageConcentrationCheck; } catch { return false; } };
async function mageSlayerDamaged(target, wf, ditem) {
    const a = wf?.actor;
    if (!a || !mageSlayerItem(a)) return;
    const ta = target?.actor;
    if (!ta || ta.uuid === a.uuid || !concentrating(ta)) return;
    if (!((Number(ditem?.hpDamage) || 0) > 0 || ((Number(ditem?.tempDamage) || 0) > 0 && tempChecks()))) return;
    const done = (wf.nixMageSlayer ??= new Set());
    if (done.has(ta.uuid)) return;
    done.add(ta.uuid);
    if (ta.effects.some(e => wf.id && e.flags?.[MODULE_ID]?.mageSlayer === wf.id)) return;
    await gm('effect', {actor: ta.uuid, data: {name: 'Mage Slayer: concentration', img: 'icons/magic/control/debuff-energy-hold-teal-blue.webp', transfer: false,
        duration: {seconds: 6}, description: 'Disadvantage on the saving throw to keep concentration (' + a.name + '\'s Mage Slayer).',
        changes: [{key: 'flags.midi-qol.disadvantage.concentration', mode: MODES.OVERRIDE, value: '1', priority: 20}],
        flags: {dae: {specialDuration: ['isSave.con', 'isConcentrationSave']}, [MODULE_ID]: {mageSlayer: wf.id ?? true, transient: true}}}});
}
// Guarded Mind: called from the feat's save-bonus macro. Returns the number to add (making it a success) or null.
export async function guardedMind(actor, roll, ability) {
    if (!['int', 'wis', 'cha'].includes(ability)) return null;
    const target = Number(roll?.options?.target);
    if (!target || !(roll.total < target)) return null;
    const ms = mageSlayerItem(actor) ?? actor.items.find(i => i.type === 'feat' && /^mage slayer\b/i.test(i.name));
    if (!ms || (ms.system.uses?.max && !(Number(ms.system.uses.value) > 0))) return null;
    const ok = await cpr().dialogUtils.confirm('Guarded Mind (' + actor.name + ')', actor.name + ' failed a ' + (CONFIG.DND5E.abilities[ability]?.label ?? ability)
        + ' save (' + roll.total + ' vs DC ' + target + '). Succeed instead? (Mage Slayer, once per short rest)', {userId: gmId()});
    if (!ok) return null;
    if (ms.system.uses?.max) await gm('update', {uuid: ms.uuid, data: {'system.uses.spent': (ms.system.uses.spent ?? 0) + 1}});
    await say(actor, '<b>Guarded Mind:</b> ' + esc(actor.name) + ' succeeds instead.');
    return target - roll.total;
}

// ======================================================== hooks
async function onPreamble(wf) {
    try {
        if (!wf?.actor) return;
        if (kindOf(wf.activity) === 'conduit' && !wf.nixConduitChecked) { wf.nixConduitChecked = true; if (!conduitRange(wf)) return false; }
        await honeyPreamble(wf);
    } catch (err) { console.error(TITLE + ' | court extras preamble', err); }
    if (wf?.aborted) return false;
}
async function onAttackComplete(wf) { try { if (wf?.actor) await honeyHit(wf); } catch (err) { console.error(TITLE + ' | Honey-Sweet Blades', err); } }
async function onDamaged(target, data) { try { if (data?.workflow?.actor) await mageSlayerDamaged(target, data.workflow, data.ditem ?? data.damageItem); } catch (err) { console.error(TITLE + ' | Mage Slayer', err); } }
async function onRollFinished(wf) {
    try {
        const kind = kindOf(wf?.activity);
        if (!kind || !game.user.isGM || !wf.actor) return;
        if (kind === 'honeySweet') return honeySweet(wf.actor);
        if (kind === 'vengefulShot' && !isCat()) return vengefulShot(wf);
        if (kind === 'conduit' && !isCat()) return conduitAfter(wf);
    } catch (err) { console.error(TITLE + ' | court extras', err); }
}

export function registerCourtExtras() {
    Hooks.on(HOOKS.preambleComplete, onPreamble);
    if (!isCat()) Hooks.on('midi-qol.preambleComplete', onPreamble);
    Hooks.on(HOOKS.attackRollComplete, onAttackComplete);
    Hooks.on('midi-qol.isDamaged', onDamaged);
    Hooks.on(HOOKS.rollFinished, onRollFinished);
    Hooks.on('createActiveEffect', onCreateEffect);
    Hooks.on('deleteActiveEffect', onDeleteEffect);
    return {guardedMind, honeySweet};
}
