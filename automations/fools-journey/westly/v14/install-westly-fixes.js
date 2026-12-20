// =====================================================================
//  WESTLY FIXES, Foundry v14 (Chris's Premades 2 / CAT) copy
//  Run by Nix Fix (or as a Script macro with Westly selected, as GM).
//  Safe to re-run: it replaces what it wrote.
//
//  CAT embedded macros for:
//   - Radiant / Silent Strike (2d6 Cunning Strikes): condition on a failed save, and
//     Sneak Attack damage turns radiant / necrotic
//   - Panache 5.5: Goad (1d6) and Awe (3d6) Cunning Strikes
//   - Fancy Footwork 5.5 (no Opportunity Attacks from creatures he swung at)
//   - Illari's Cloak of the Bat (was Iysaya's; fly only in dim light / darkness)
//   - 1.8.1: Percival's Fancy Hat (was Pistachio's): Charm Person once per day; with the cloak and Blair's Shadow
//     Boots, the PIB's Outfit bond (one attunement, 9 charges, set spells, Nine Lives). Data and rules: scripts/nix-items.mjs
//  Lucky is the world Lucky installer. Uncanny Dodge: Chris's Premades 2 spends the
//  reaction itself, so ours is retired. Twin Blades bond, Panache text and Skill
//  Expert merge were one-time v13 changes; this only checks them.
//
//  Chris's Premades 2 runs Cunning Strike from its Sneak Attack automation (an optional damage
//  bonus). 1.7.5, checked in Chris's Premades 2.1.9: its menu lists activities carrying the generic
//  attackRider macro tagged 'cunningStrike', rolls the picked ones on the hit target, and records them
//  in the workflow property 'attackRiders', which the damage-type change reads after the bonuses.
// =====================================================================
 
const actor = canvas.tokens.controlled[0]?.actor ?? game.user.character;
if (!actor) return ui.notifications.warn('Westly fixes (v14): select Westly\'s token first.');
const report = [];
const lc = s => String(s ?? '').toLowerCase().trim();
const find = re => actor.items.find(i => re.test(i.name));
const run = fn => 'return await (' + fn.toString() + ')();';
const entry = (name, event, pass, priority, fn) => ({name, event, pass, macros: [{priority, macro: run(fn)}]});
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
const baseName = s => lc(s).replace(/\s*\(\s*\d+d\d+\s*\)\s*$/, '');
const actByName = (item, name) => (item.system.activities?.contents ?? []).find(a => baseName(a.name) === baseName(name));
async function ensureActivity(item, name, type, data) {
    let act = actByName(item, name);
    if (act && act.type !== type) { await item.update({['system.activities.-=' + act.id]: null}); act = null; }
    if (!act) await item.createActivity(type, {name, ...data}, {renderSheet: false});
    else await act.update({name, ...data});
    return actByName(item, name);
}
async function ensureItemEffect(item, tag, data) {
    const old = item.effects.find(e => e.getFlag('world', tag));
    const full = foundry.utils.mergeObject({transfer: false, flags: {world: {[tag]: true}}}, data);
    if (old) { await old.update(full); return item.effects.get(old.id); }
    return (await item.createEmbeddedDocuments('ActiveEffect', [full]))[0];
}
const strikeData = (cost, extra = {}) => foundry.utils.mergeObject({
    activation: {type: 'special', value: null, override: true},
    consumption: {targets: [], scaling: {allowed: false}},
    uses: {max: String(cost), spent: 0, recovery: []},
    range: {units: 'ft', value: '5', override: true},
    target: {affects: {type: 'creature', count: '1'}, override: true},
    duration: {units: 'inst', override: true}
}, extra);
// Chris's Premades 2.1.9 offers a Cunning Strike option only when the activity carries its generic attackRider macro
// tagged 'cunningStrike' (as its own Poison / Trip / Withdraw do); it then rolls the activity on the hit target itself.
const RIDER = {
    'flags.cat.macros.roll': [{source: 'chris-premades', identifier: 'attackRider', rules: 'all'}],
    'flags.cat.genericConfig.chris-premades.attackRider': {tag: 'cunningStrike', workflowProperty: 'canSneak'}
};
const premadeOn = item => {
    if (!item) return null;
    const cat = item.flags?.cat ?? {};
    if (cat.automation?.source === 'chris-premades' || Object.values(cat.macros ?? {}).flat().some(m => m?.source === 'chris-premades')) return 'cpr2';
    if (item.flags?.['chris-premades']?.info?.identifier) return 'cpr1';
    return null;
};
const dexDC = {calculation: 'dex', formula: ''};
 
// =====================================================================
//  Macros
// =====================================================================
// Cunning Strike item: roll / actorDamageRollBonuses / 5. Count the damage rolls before Sneak Attack adds its own
// (CAT runs the optional bonuses, Sneak Attack among them, right after actorDamageRollBonuses).
const bladeMark = async () => {
    workflow.nixRollsBeforeSneak ??= workflow.damageRolls?.length ?? 0;
};
// Cunning Strike item: roll / actorDamageRollComplete / 50. Retype the Sneak Attack dice.
// Chris's Premades 2.1.9's Sneak Attack is an optional damage bonus; the strikes picked in its menu are stored as
// activity uuids in the workflow property 'attackRiders' (generic attackRider). Both exist only after the optional
// bonuses ran, so this can't run at actorDamageRollBonuses (1.7.5 fix: it never found the strike there).
const bladeDamage = async () => {
    const strikes = document.getFlag('world', 'nixBladeStrikes') ?? {};
    const ids = new Set(Object.keys(strikes));
    if (!ids.size) return;
    const riders = workflowUtils.getWorkflowProperty(workflow, 'attackRiders') ?? [];
    const picked = [];
    for (const uuid of riders) for (const id of ids) if (String(uuid).endsWith('.' + id) && !picked.includes(id)) picked.push(id);
    if (!picked.length) return;
    const type = strikes[picked[0]]?.kind === 'radiant' ? 'radiant' : 'necrotic';
    const rolls = workflow.damageRolls ?? [];
    const from = workflow.nixRollsBeforeSneak ?? rolls.length;
    let changed = false;
    for (let i = 0; i < rolls.length; i++) {
        const sneaky = i >= from || /sneak/i.test(String(rolls[i].options?.flavor ?? '') + String(rolls[i].options?.itemName ?? ''));
        if (!sneaky) continue;
        rolls[i].options.type = type;
        for (const t of rolls[i].terms) if (t.options && 'flavor' in t.options) t.options.flavor = type;
        changed = true;
    }
    if (changed) await workflow.setDamageRolls(rolls);
};
// Silent Strike activity: roll / activityRollFinished / 50.
const silent = async () => {
    const me = workflow.actor;
    const status = CONFIG.statusEffects.find(s => s.id === 'silenced') ? ['silenced'] : [];
    for (const t of workflow.failedSaves ?? []) {
        if (!t.actor) continue;
        await effectUtils.createEffects(t.actor, [{
            name: 'Silenced (Silent Strike)', img: 'icons/magic/perception/silhouette-stealth-shadow.webp', origin: workflow.item.uuid,
            duration: {value: 1, units: 'rounds'}, statuses: status,
            description: 'Silenced until the start of ' + me.name + '\'s next turn: can\'t speak or cast spells with a Verbal component.',
            system: {changes: [{key: 'flags.midi-qol.fail.spell.vocal', type: 'override', value: '1', priority: 20}]},
            flags: {dae: {specialDuration: ['turnStartSource']}}
        }]);
    }
};
// Radiant Strike activity: roll / activityRollFinished / 50.
const radiant = async () => {
    const me = workflow.actor;
    const noInvis = async () => {
        const fx = document;
        const off = [];
        for (const e of fx.parent.effects) {
            if (e.id === fx.id || e.disabled || !e.statuses?.has('invisible')) continue;
            await e.update({disabled: true});
            off.push(e.uuid);
        }
        if (off.length) await fx.setFlag('world', 'nixRadiantOff', off);
    };
    const invisBack = async () => {
        for (const uuid of document.flags?.world?.nixRadiantOff ?? []) {
            const e = await fromUuid(uuid);
            if (e?.disabled) await e.update({disabled: false});
        }
    };
    const m = (name, pass, fn) => ({name, event: 'effect', pass, macros: [{priority: 50, macro: 'return await (' + fn.toString() + ')();'}]});
    for (const t of workflow.failedSaves ?? []) {
        if (!t.actor) continue;
        await effectUtils.createEffects(t.actor, [{
            name: 'Radiant Strike', img: 'icons/magic/light/explosion-star-glow-yellow.webp', origin: workflow.item.uuid,
            duration: {value: 1, units: 'rounds'},
            description: 'Until the start of ' + me.name + '\'s next turn: sheds Bright Light in a 5-foot radius, attack rolls against it have Advantage, and it can\'t benefit from the Invisible condition.',
            system: {changes: [
                {key: 'token.light.bright', type: 'override', value: '5', priority: 20},
                {key: 'token.light.dim', type: 'override', value: '5', priority: 20},
                {key: 'flags.midi-qol.grants.advantage.attack.all', type: 'override', value: '1', priority: 20}]},
            flags: {
                dae: {specialDuration: ['turnStartSource']},
                cat: {embeddedMacros: [m('Radiant Strike: no invisibility', 'created', noInvis), m('Radiant Strike: invisibility back', 'deleted', invisBack)]}
            }
        }]);
    }
};
// Goad activity: roll / activityRollFinished / 50.
const goad = async () => {
    const westly = workflow.actor;
    for (const t of workflow.failedSaves ?? []) {
        if (!t.actor) continue;
        await effectUtils.createEffects(t.actor, [{
            name: 'Goaded by ' + westly.name, img: 'icons/skills/social/intimidation-impressing.webp', origin: workflow.item.uuid,
            duration: {value: 2, units: 'rounds'},
            description: 'Disadvantage on attack rolls against creatures other than ' + westly.name
                + ', and can\'t make Opportunity Attacks against creatures other than ' + westly.name + ', until the end of its next turn.',
            system: {changes: [{key: 'flags.midi-qol.disadvantage.attack.all', type: 'override', value: 'targetActorId !== "' + westly.id + '"', priority: 20}]},
            flags: {dae: {specialDuration: ['turnEnd']}}
        }]);
    }
};
// Awe activity: roll / activityPreambleComplete / 50. Pick the creatures within 30 ft.
const awe = async () => {
    const mine = workflow.token;
    if (!mine) return;
    const near = canvas.tokens.placeables.filter(t => t.actor && t.id !== mine.id && t.visible
        && (t.actor.system.attributes?.hp?.value ?? 1) > 0 && tokenUtils.getDistance(mine.document, t.document) <= 30);
    if (!near.length) { await workflowUtils.updateTargets(workflow, []); return; }
    const first = workflow.targets?.first?.()?.id;
    const preselected = Object.fromEntries(near.map(t => [t.document.id, t.id === first || t.document.disposition !== mine.document.disposition]));
    const userId = queryUtils.firstOwner(workflow.actor, true) ?? game.user.id;
    const pick = await dialogUtils.selectTargetDialog(workflow.activity.name,
        'Choose the creatures within 30 ft that must make a Wisdom save or be Charmed.', near.map(t => t.document),
        {type: 'multiple', maxAmount: near.length, skipDeadAndUnconscious: false, coverToken: mine.document, displayDistance: true, preselected, userId});
    const list = Array.isArray(pick?.result) ? pick.result : (Array.isArray(pick?.[0]) ? pick[0] : []);   // CAT 0.1.9: {result, skip}
    const chosen = list.map(p => (p?.document ?? p)?.object ?? p).filter(Boolean);
    await workflowUtils.updateTargets(workflow, chosen);
};
// Fancy Footwork: roll / actorRollFinished / 60.
const footwork = async () => {
    if (!workflowUtils.isAttackType(workflow, 'meleeAttack')) return;
    const me = workflow.actor;
    for (const t of workflow.targets ?? []) {
        if (!t.actor || t.actor.effects.some(e => e.flags?.world?.nixFootwork === me.id)) continue;
        await effectUtils.createEffects(t.actor, [{
            name: 'Fancy Footwork (' + me.name + ')', img: 'icons/skills/movement/feet-winged-boots-brown.webp', origin: workflow.item.uuid,
            duration: {value: 1, units: 'rounds'},
            description: 'Can\'t make Opportunity Attacks against ' + me.name + ' for the rest of ' + me.name + '\'s turn.',
            system: {changes: [{key: 'flags.gambits-premades.oaSuppression', type: 'override', value: 'true', priority: 20}]},
            flags: {world: {nixFootwork: me.id}, dae: {specialDuration: ['turnEndSource']}}
        }]);
    }
};
// Shared light check for the cloak (pasted into both macros).
const LIGHT_AT = `
    const lightAt = (tok) => {
        const p = tok.document.getCenterPoint?.() ?? tok.center;
        const env = canvas.scene.environment ?? {};
        const dark = canvas.environment?.darknessLevel ?? env.darknessLevel ?? 0;
        const g = canvas.environment?.globalLightSource;
        const globalOn = g ? (g.active && !g.disabled && dark < 1) :
            (env.globalLight?.enabled && dark >= (env.globalLight?.darkness?.min ?? 0) && dark <= (env.globalLight?.darkness?.max ?? 1) && dark < 1);
        let level = 'dark', why = 'no light reaches him (scene darkness ' + Math.round(dark * 100) + '%)';
        if (globalOn) { level = 'bright'; why = 'global illumination (scene darkness ' + Math.round(dark * 100) + '%)'; }
        if (level !== 'bright') {
            const Global = foundry.canvas?.sources?.GlobalLightSource;
            for (const src of canvas.effects.lightSources) {
                if (!src.active || src.isDarkness || src === g || (Global && src instanceof Global)) continue;
                if (src.object?.document?.id === tok.document.id) continue;
                if (!src.shape?.contains?.(p.x, p.y)) continue;
                const r = (src.ratio ?? 0) * (src.shape.config?.radius ?? src.radius ?? 0);
                const name = src.object?.document?.name ?? src.object?.name ?? 'a light';
                if (r > 0 && Math.hypot(p.x - src.data.x, p.y - src.data.y) <= r) { level = 'bright'; why = 'bright light from ' + name; break; }
                level = 'dim'; why = 'dim light from ' + name;
            }
        }
        if (level !== 'dark' && canvas.effects.testInsideDarkness?.(p, tok.document.elevation ?? 0)) { level = 'dark'; why = 'magical darkness'; }
        return {level, why};
    };`;
const withLight = fn => 'return await (async () => {' + LIGHT_AT + '\n    return await (' + fn.toString() + ')();\n})();';
// Cloak item: move / actorMoved and combat / actorEveryTurn. token = his TokenDocument.
const cloakLight = async () => {
    const cloak = document;
    const tok = (token?.object ?? token) ?? actorUtils.getFirstToken(cloak.parent)?.object;
    if (!tok?.document) return;
    const fly = cloak.effects.find(e => e.getFlag('world', 'nixCloakFly'));
    if (!fly || fly.disabled) return;
    const {level, why} = lightAt(tok);
    if (level !== 'bright') return;
    await fly.update({disabled: true});
    await cloak.setFlag('world', 'nixCloakGrip', false);
    ui.notifications.info(cloak.name + ': no longer in dim light or darkness (' + why + '). He loses the fly speed.');
};
// Grip the Cloak activity: roll / activityRollFinished / 50.
const cloakGrip = async () => {
    const cloak = workflow.item;
    const tok = workflow.token ?? actorUtils.getFirstToken(cloak.actor)?.object;
    const fly = cloak.effects.find(e => e.getFlag('world', 'nixCloakFly'));
    if (!fly || !tok) return;
    if (!fly.disabled) {
        await fly.update({disabled: true});
        await cloak.setFlag('world', 'nixCloakGrip', false);
        return ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: cloak.actor}), content: '<b>' + cloak.name + ':</b> ' + cloak.actor.name + ' lets go of the cloak and stops flying.'});
    }
    const {level, why} = lightAt(tok);
    if (level === 'bright') return ui.notifications.warn(cloak.name + ': he must be in dim light or darkness to grip the cloak (' + why + ').');
    await fly.update({disabled: false});
    await cloak.setFlag('world', 'nixCloakGrip', true);
    await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: cloak.actor}),
        content: '<b>' + cloak.name + ':</b> ' + cloak.actor.name + ' grips the edges of the cloak: <b>fly speed 40 ft</b> (' + level + ': ' + why + ').'});
};
 
// =====================================================================
//  Install
// =====================================================================
 
// ---- 0. Twin Blades bond (made on v13; checked only) ---------------------------------------
const bond = actor.items.find(i => i.getFlag('world', 'nixTwinBond'));
const solaris = find(/^solaris/i), nocturna = find(/^nocturna/i);
if (bond) report.push('<li>Twin Blades bond present' + (bond.system.attuned ? ' and attuned' : ' (<b>not attuned</b>)') + '.</li>');
else if (solaris || nocturna) report.push('<li><b>No Twin Blades bond item.</b> Run the v13 Westly fixes once on v13, or attune the swords directly.</li>');
 
// ---- 0b. Blade extra damage on the weapon's own roll (1.7.9) ------------------------------------
// Each blade's attack had its extra 1d6 (Nocturna necrotic, Solaris radiant) as a second damage part, which dnd5e
// rolls as a separate damage roll (two damage rolls / cards per hit). Move it into the base damage's bonus as a
// flavored term (Nocturna: 1d6[necrotic]), like Earwyn's Radiant Strikes (1d8[radiant]): one roll, Midi still splits
// the damage by type, a critical doubles it. The Sneak Attack retyping counts rolls at roll time, so it still works.
for (const [blade, type] of [[nocturna, 'necrotic'], [solaris, 'radiant']]) {
    if (!blade) continue;
    const term = '1d6[' + type + ']';
    const bonus = String(blade.system.damage?.base?.bonus ?? '').trim();
    const has = bonus.toLowerCase().includes('[' + type + ']');
    let moved = 0;
    for (const act of blade.system.activities?.contents ?? []) {
        const parts = act.damage?.parts ?? [];
        const keep = parts.filter(pt => !(!pt.custom?.enabled && pt.number === 1 && pt.denomination === 6 && !String(pt.bonus ?? '').trim()
            && (pt.types ? [...pt.types] : []).length === 1 && [...pt.types][0] === type));
        if (keep.length === parts.length) continue;
        await act.update({'damage.parts': keep.map(pt => (typeof pt.toObject === 'function' ? pt.toObject() : foundry.utils.deepClone(pt)))});
        moved++;
    }
    // 1.8.0 (Nix 2026-11-30): only add the term when the separate part was actually taken off. 1.7.9 also added it
    // when no exact "1d6 <type>" part was found and the bonus was empty, so a blade whose extra die was in a part with
    // another type (Nocturna's had become 1d6 piercing) kept that part AND got the term: 2d6 piercing + 1d6 necrotic.
    const add = !has && moved > 0;
    // A plain 1d6 part left on an attack (no bonus, untyped or the weapon's own type) next to the term = the old
    // extra die counted twice. Reported, not deleted (it could be deliberate).
    const baseTypes = [...(blade.system.damage?.base?.types ?? [])];
    const strays = (has || add) ? (blade.system.activities?.contents ?? []).filter(act => (act.damage?.parts ?? []).some(pt => !pt.custom?.enabled
        && pt.number === 1 && pt.denomination === 6 && !String(pt.bonus ?? '').trim()
        && ((pt.types ? [...pt.types] : []).length === 0 || (pt.types ? [...pt.types] : []).every(t => baseTypes.includes(t))))) : [];
    if (add) await blade.update({'system.damage.base.bonus': bonus ? bonus + ' + ' + term : term});
    if (add) report.push('<li><b>' + blade.name + ':</b> extra ' + term + ' now rolls with the weapon\'s piercing damage (one damage roll per hit).</li>');
    else if (has) report.push('<li>' + blade.name + ': extra ' + type + ' already on the weapon roll (' + bonus + ')' + (moved ? '; removed a leftover separate ' + type + ' part' : '') + '.</li>');
    else report.push('<li><b>Check ' + blade.name + ':</b> no separate 1d6 ' + type + ' part found (damage bonus "' + bonus + '"): nothing moved, nothing added.</li>');
    if (strays.length) report.push('<li><b>Check ' + blade.name + ' (' + strays.map(a => a.name || a.type).join(', ') + '):</b> an extra plain 1d6 '
        + (baseTypes.join('/') || 'untyped') + ' damage part is still on the attack, on top of ' + term + ' in the weapon\'s damage. If the sheet shows 2d6, delete that part.</li>');
}

// ---- 1. Cunning Strike: Radiant / Silent Strike, Goad, Awe ------------------------------------
const sneak = actor.items.find(i => /^sneak attack$/i.test(i.name.trim()));
const cs = actor.items.find(i => /^cunning strike$/i.test(i.name.trim()));
if (!cs) report.push('<li><b>Cunning Strike</b> not found: strikes skipped.</li>');
else {
    const radiantAct = await ensureActivity(cs, 'Radiant Strike (2d6)', 'save', strikeData(2, {
        img: 'icons/magic/light/explosion-star-glow-yellow.webp', save: {ability: ['dex'], dc: dexDC}, effects: [],
        description: {chatFlavor: 'Dexterity save or shed Bright Light, attacks against it have Advantage, no Invisible, until the start of your next turn.'}}));
    const silentAct = await ensureActivity(cs, 'Silent Strike (2d6)', 'save', strikeData(2, {
        img: 'icons/magic/perception/silhouette-stealth-shadow.webp', save: {ability: ['wis'], dc: dexDC}, effects: [],
        description: {chatFlavor: 'Wisdom save or Silenced until the start of your next turn.'}}));
    const map = {};
    for (const a of [radiantAct, silentAct]) if (a) await a.update(RIDER);
    if (radiantAct) { map[radiantAct.id] = {kind: 'radiant', cost: 2}; await setCat(radiantAct, ['Blade strike effect'], [entry('Blade strike effect', 'roll', 'activityRollFinished', 50, radiant)]); }
    if (silentAct) { map[silentAct.id] = {kind: 'silent', cost: 2}; await setCat(silentAct, ['Blade strike effect'], [entry('Blade strike effect', 'roll', 'activityRollFinished', 50, silent)]); }
    await cs.update({'flags.world.-=nixBladeStrikes': null});
    await cs.setFlag('world', 'nixBladeStrikes', map);
    await setCat(cs, ['Blade strikes: mark', 'Blade strikes: damage'], [
        entry('Blade strikes: mark', 'roll', 'actorDamageRollBonuses', 5, bladeMark),
        entry('Blade strikes: damage', 'roll', 'actorDamageRollComplete', 50, bladeDamage)]);
    report.push('<li>Radiant Strike and Silent Strike (2d6 each): offered in Chris\'s Premades 2\'s Sneak Attack menu (Cunning Strike), conditions on a failed save; Sneak Attack damage turns radiant / necrotic (first strike picked wins).</li>');
 
    const goadAct = await ensureActivity(cs, 'Goad (1d6)', 'save', strikeData(1, {
        img: 'icons/skills/social/intimidation-impressing.webp', save: {ability: ['wis'], dc: dexDC},
        description: {chatFlavor: 'Wisdom save or Goaded until the end of its next turn.'}}));
    if (goadAct) await goadAct.update(RIDER);
    await setCat(goadAct, ['Goad'], [entry('Goad', 'roll', 'activityRollFinished', 50, goad)]);
    const charmFx = await ensureItemEffect(cs, 'nixAweFx', {
        name: 'Awed (Charmed)', img: 'icons/magic/control/hypnosis-mesmerism-swirl.webp', statuses: ['charmed'],
        duration: {value: 2, units: 'rounds'}, flags: {dae: {specialDuration: ['turnEndSource']}},
        description: 'Charmed by ' + actor.name + ' until the end of ' + actor.name + '\'s next turn.'});
    const aweAct = await ensureActivity(cs, 'Awe (3d6)', 'save', strikeData(3, {
        img: 'icons/magic/control/hypnosis-mesmerism-swirl.webp', save: {ability: ['wis'], dc: dexDC},
        range: {units: 'ft', value: '30', override: true}, target: {affects: {type: 'creature', count: ''}, override: true},
        effects: [{_id: charmFx.id, onSave: false}],
        description: {chatFlavor: 'Creatures of your choice within 30 ft: Wisdom save or Charmed until the end of your next turn.'}}));
    if (aweAct) await aweAct.update(RIDER);
    await setCat(aweAct, ['Awe targets'], [entry('Awe targets', 'roll', 'activityPreambleComplete', 50, awe)]);
    await dropOld(cs, ['Blade strikes: sync', 'Blade strikes: mark', 'Blade strikes: damage', 'Blade strike effect', 'Goad', 'Awe targets']);
    // Activity macros left under activity ids that no longer exist.
    const stale = Object.keys(cs.flags?.['chris-premades']?.embeddedActivityMacros ?? {}).filter(id => !cs.system.activities.get(id));
    for (const id of stale) await cs.update({['flags.chris-premades.embeddedActivityMacros.-=' + id]: null});
    report.push('<li>Panache (5.5): <b>Goad</b> (1d6) and <b>Awe</b> (3d6) in the Cunning Strike menu, save DC 8 + Dex + proficiency.</li>');
    if (premadeOn(sneak) !== 'cpr2') report.push('<li><b>Sneak Attack</b> has no Chris\'s Premades 2 automation: apply it in the Medkit (it runs the Cunning Strike menu on v14).</li>');
    // 1.7.9: Poison / Trip / Withdraw show in Chris's Premades 2's menu only from its own Cunning Strike (attackRider-tagged).
    const baseUntagged = cs.system.activities.contents.filter(a => /^(poison|trip|withdraw)\b/i.test(a.name ?? '')
        && !(a.flags?.cat?.macros?.roll ?? []).some(m => m?.identifier === 'attackRider'));
    if (baseUntagged.length) report.push('<li><b>Missing from the Sneak Attack menu:</b> ' + baseUntagged.map(a => a.name).join(', ')
        + ' (the D&amp;D Beyond Cunning Strike). Apply <b>Cunning Strike</b> in the Medkit (Chris\'s Premades 2), then run this installer again: it adds Silent / Radiant Strike, Goad and Awe back.</li>');
    // 1.7.9: Chris's Premades 2's Poison is offered only with an item identified 'poisoners-kit' (2024 rule) and is
    // hidden while the actor has Envenom Weapons ('envenom-weapons'): attackRider requiredItems / suppressedBy.
    const poisonAct = cs.system.activities.contents.find(a => /^poison\b/i.test(a.name ?? '')
        && (a.flags?.cat?.macros?.roll ?? []).some(m => m?.identifier === 'attackRider'));
    if (poisonAct) {
        const pcfg = poisonAct.flags?.cat?.genericConfig?.['chris-premades']?.attackRider ?? {};
        const idOf = i => i.system?.identifier ?? '';
        const needs = (pcfg.requiredItems ?? []).filter(Boolean);
        const blocks = (pcfg.suppressedBy ?? []).filter(Boolean);
        if (needs.length && !actor.items.some(i => needs.includes(idOf(i)))) report.push('<li><b>Poison not in the Sneak Attack menu:</b> Chris\'s Premades 2 offers it only when ' + actor.name
            + ' has a <b>Poisoner\'s Kit</b> (an item with identifier <code>' + needs.join(' / ') + '</code>; the 2024 rule needs one). Add the kit from the compendium, or set an existing item\'s identifier (Details tab) to <code>poisoners-kit</code>.</li>');
        const blocker = actor.items.find(i => blocks.includes(idOf(i)));
        if (blocker) report.push('<li><b>Poison hidden:</b> "' + blocker.name + '" (identifier ' + idOf(blocker) + ') suppresses Chris\'s Premades 2\'s Cunning Strike Poison.</li>');
    }
    if (premadeOn(cs) === 'cpr1') report.push('<li><b>Check:</b> Cunning Strike still carries the Chris\'s Premades 1 tag. If Chris\'s Premades 2\'s Sneak Attack doesn\'t offer the strike menu, apply Cunning Strike in the Medkit and run this installer again (it re-adds Radiant, Silent, Goad and Awe if the Medkit removes them).</li>');
}
const auto = actor.items.find(i => /^auto sneak attack/i.test(i.name));
if (auto) report.push('<li><b>Check:</b> "' + auto.name + '" (Midi\'s sample item) is on his sheet. With Chris\'s Premades 2\'s Sneak Attack it may add Sneak Attack twice: disable or delete it.</li>');
 
// ---- 2. Fancy Footwork ------------------------------------------------------------------------
const footworkItem = find(/^fancy footwork/i);
if (!footworkItem) report.push('<li><b>Fancy Footwork</b> not found.</li>');
else {
    await setCat(footworkItem, ['Fancy Footwork'], [entry('Fancy Footwork', 'roll', 'actorRollFinished', 60, footwork)]);
    await dropOld(footworkItem, ['Fancy Footwork']);
    report.push('<li>Fancy Footwork: every melee attack stops that creature making Opportunity Attacks against him for the rest of his turn (Gambit\'s).</li>');
}
 
// ---- 3. Uncanny Dodge (Chris's Premades 2 spends the reaction) ------------------------------------
const dodge = find(/^uncanny dodge/i);
if (dodge) {
    await setCat(dodge, ['Uncanny Dodge reaction'], []);
    await dropOld(dodge, ['Uncanny Dodge reaction']);
    report.push('<li>Uncanny Dodge: ' + (premadeOn(dodge) === 'cpr2' ? 'Chris\'s Premades 2 handles it (our reaction marker retired).' : '<b>apply Chris\'s Premades 2\'s Uncanny Dodge in the Medkit</b>.') + '</li>');
}
 
// ---- 4. Lucky: world installer ------------------------------------------------------------------
const lucky = actor.items.find(i => i.type === 'feat' && /^lucky/i.test(i.name.trim()));
if (lucky) report.push('<li>Lucky: run the world <b>Lucky (2024)</b> installer' + ((lucky.flags?.cat?.embeddedMacros ?? []).length ? ' (already applied).' : '.') + '</li>');
 
// ---- 5. Skill Expert / Panache (v13 one-time changes) ---------------------------------------------
const experts = actor.items.filter(i => /skill expert/i.test(i.name));
if (experts.length > 1) report.push('<li><b>' + experts.length + ' Skill Expert items</b>: the v13 fixes merge them; merge by hand on v14.</li>');
const panache = actor.items.find(i => /^panache/i.test(i.name.trim()));
if (panache?.system.activities?.size) report.push('<li><b>Panache</b> still has its old action: delete the activity (Goad and Awe replace it).</li>');
 
// ---- 5b. Hat, cloak name, PIB's Outfit (1.8.1, scripts/nix-items.mjs) ------------------------------
{
    const items = game.modules.get('nix-module')?.api?.nixItems;
    if (!items) report.push('<li><b>Hat / PIB\'s Outfit</b>: needs Nix Fix 1.8.1 or later.</li>');
    else report.push(...await items.westlyOutfit(actor));
}
const byFlag = id => actor.items.find(i => i.flags?.['nix-module']?.identifier === id);
 
// ---- 6. Cloak of the Bat ---------------------------------------------------------------------------
const cloak = byFlag('pibCloak') ?? find(/cloak of the bat/i);
if (!cloak) report.push('<li><b>Cloak of the Bat</b> not found.</li>');
else {
    const fly = cloak.effects.find(e => e.getFlag('world', 'nixCloakFly'))
        ?? cloak.effects.find(e => (e.system?.changes ?? []).some(c => c.key === 'system.attributes.movement.fly'));
    const flyData = {name: 'Cloak of the Bat: Fly 40 ft', img: cloak.img, transfer: true, disabled: true,
        description: 'Fly speed 40 ft while gripping the cloak in dim light or darkness. Lost in bright light.',
        system: {changes: [{key: 'system.attributes.movement.fly', type: 'upgrade', value: '40', priority: 20}]},
        flags: {world: {nixCloakFly: true}}};
    if (fly) await fly.update({...flyData, disabled: fly.disabled}); else await cloak.createEmbeddedDocuments('ActiveEffect', [flyData]);
    const grip = await ensureActivity(cloak, 'Grip the Cloak', 'utility', {
        img: cloak.img, activation: {type: 'special', value: null, override: true},
        consumption: {targets: [], scaling: {allowed: false}},
        range: {units: 'self', override: true}, target: {affects: {type: 'self'}, override: true}});
    await setCat(grip, ['Grip the Cloak'], [{name: 'Grip the Cloak', event: 'roll', pass: 'activityRollFinished', macros: [{priority: 50, macro: withLight(cloakGrip)}]}]);
    await setCat(cloak, ['Cloak of the Bat light (move)', 'Cloak of the Bat light (turn)'], [
        {name: 'Cloak of the Bat light (move)', event: 'move', pass: 'actorMoved', macros: [{priority: 50, macro: withLight(cloakLight)}]},
        {name: 'Cloak of the Bat light (turn)', event: 'combat', pass: 'actorEveryTurn', macros: [{priority: 50, macro: withLight(cloakLight)}]}]);
    await dropOld(cloak, ['Grip the Cloak', 'Cloak of the Bat light (move)', 'Cloak of the Bat light (turn)']);
    report.push('<li>Cloak of the Bat: <b>Grip the Cloak</b> toggles the 40 ft fly speed, only in dim light or darkness; moving into bright light drops it.</li>');
}
 
// ---- 7. Leftovers ------------------------------------------------------------------------------------
{
    const later = [];
    const hat = byFlag('pibHat') ?? find(/fancy hat/i);
    if (hat && (hat.flags?.['chris-premades']?.embeddedMacros ?? []).length) { await hat.update({'flags.chris-premades.embeddedMacros': []}); }
    const auras = actor.effects.filter(e => /^aura of (protection|courage)/i.test(e.name));
    if (auras.length) later.push('Aura effects on him (' + auras.map(e => e.name).join(', ') + ') come from a Paladin nearby when exported; nothing to do.');
    for (const l of later) report.push('<li><i>' + l + '</i></li>');
}
 
await ChatMessage.create({whisper: [game.user.id], content: '<b>Westly fixes (v14) on ' + actor.name + '</b><ul>' + report.join('') + '</ul>'});
 