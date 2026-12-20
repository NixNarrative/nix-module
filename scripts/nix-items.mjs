// =====================================================================
//  NIX FIX: homebrew magic items, 1.8.1, Foundry v14 (dnd5e 6.1, CAT / Chris's Premades 2).
//
//  Item data (one place for installers, tests and the offline checker) plus the runtime that recognises each item by
//  flags.nix-module.identifier, so it works on whatever sheet it is on, under any name:
//   - Sun Stone Amulet (Vina): +1 Channel Divinity use (effect on the scale value, applied before item uses are
//     prepared) and Channel Divinity ranges / areas doubled at preparation time (never written to her items).
//   - Hide of the Wild Guardian: attunement only by a Druid or Barbarian (refused in preUpdateItem); +1 AC, +1 saves,
//     Wis save advantage (one transferred effect); "Fearless" (Charmed / Frightened immunity) switched on while raging or
//     wild shaped; copied onto a dnd5e transformation form when the Hide wasn't carried into it.
//   - Blair's Shadow Boots: Stealth advantage while equipped (one transferred effect).
//   - Westly's hat / cloak / boots and PIB's Outfit: set activities shown only while the set is complete, worn and the
//     outfit attuned; Nine Lives on a death save (through roll-dedupe.mjs's guard, so a Midi retry asks once); bat form
//     reverts when its temporary hit points are gone or its effect is deleted.
//  Every item carries flags.cat.ignoreItem (CAT Mass Apply leaves it alone).
//  API: game.modules.get('nix-module').api.nixItems
// =====================================================================
import {MODULE_ID, TITLE} from './constants.mjs';

const ART = 'modules/' + MODULE_ID + '/assets/items/';
export const ident = doc => doc?.flags?.[MODULE_ID]?.identifier ?? null;
export const byIdent = (items, id) => Array.from(items ?? []).find(i => ident(i) === id) ?? null;
const tagged = (id, more = {}) => ({[MODULE_ID]: {identifier: id, ...more}, cat: {ignoreItem: true}});
const withArt = (file, html) => '<p><img src="' + ART + file + '" style="max-width:100%;border:none"></p>' + html;
const fx = (key, name, img, changes, more = {}) => ({name, img, transfer: true, disabled: false,
    system: {changes: changes.map(c => ({priority: 20, phase: 'initial', ...c}))}, flags: {[MODULE_ID]: {effect: key}}, ...more});
// Worn and (when it needs it) attuned: when dnd5e applies the item's transferred effects.
export const worn = item => !!item?.system?.equipped && (item.system.attunement !== 'required' || !!item.system.attuned);
const effectsOf = actor => Array.from(actor?.appliedEffects ?? actor?.effects ?? []);
const isForm = actor => !!(actor?.isPolymorphed ?? actor?.flags?.dnd5e?.isPolymorphed);

// ---------------------------------------------------------------- Sun Stone Amulet
export const SUN_STONE = 'sunStoneAmulet';
// shortcut: placeholder until Nix sends the item text (NEXT-UPDATE-LIST Open item), then replace this one constant.
export const SUN_STONE_TEXT = '<p>While you are attuned to this amulet, you have one extra use of Channel Divinity, and the range and '
    + 'area of your Channel Divinity features (such as Turn Undead, Sear Undead, Radiance of the Dawn and Divine Spark) are doubled.</p>';
export const SUN_STONE_EFFECT = 'Sun Stone Amulet: Channel Divinity +1, ranges doubled';
export const sunStoneData = () => ({name: 'Sun Stone Amulet', type: 'equipment', img: ART + 'sun-stone-amulet-icon.webp',
    system: {type: {value: 'trinket', baseItem: ''}, rarity: 'rare', attunement: 'required', attuned: false, equipped: false,
        properties: ['mgc'], weight: {value: 1, units: 'lb'}, description: {value: withArt('sun-stone-amulet-art.webp', SUN_STONE_TEXT)}},
    effects: [fx('sunStone', SUN_STONE_EFFECT, ART + 'sun-stone-amulet-icon.webp',
        [{key: 'system.scale.cleric.channel-divinity.value', type: 'add', value: '1'}])],
    flags: tagged(SUN_STONE)});
// Chris's Premades 2's Channel Divinity / Radiance of the Dawn activity ids (the same in 2.1.9 to 2.2.1), names as fallback.
export const CD_ACTIVITY_IDS = new Set(['addTurnUndead2II', 'saveRadiOTDclass', 'healChanDivclass', 'addDiviSpSaVsDa1']);
const CD_NAMES = /^(turn undead|sear undead|radiance of the dawn|divine spark)/i;
export const isChannelDivinityArea = a => CD_ACTIVITY_IDS.has(a?.id ?? a?._id)
    || (a?.item?.type === 'feat' && (CD_NAMES.test(String(a?.name ?? '').trim()) || CD_NAMES.test(String(a?.item?.name ?? '').trim())));
export const sunStoneOn = actor => worn(byIdent(actor?.items, SUN_STONE));
const doubled = new WeakSet();
// Doubles the prepared range and template size once per preparation (dnd5e builds fresh objects each time).
export function doubleArea(activity) {
    const mark = activity?.range ?? activity?.target;
    if (!mark || doubled.has(mark)) return false;
    doubled.add(mark);
    const r = activity.range, t = activity.target?.template;
    if (r && Number(r.value) > 0) r.value = Number(r.value) * 2;
    if (t && Number(t.size) > 0) t.size = Number(t.size) * 2;
    try {
        const shared = globalThis.dnd5e?.dataModels?.shared;
        if (r?.labels && shared?.RangeField) Object.assign(r.labels, shared.RangeField.getLabels(activity));
        if (t?.labels && shared?.TargetField) Object.assign(t, {labels: shared.TargetField.getLabels({dimensions: t.dimensions, target: activity.target}).template});
    } catch { /* labels are cosmetic */ }
    return true;
}

// ---------------------------------------------------------------- Hide of the Wild Guardian
export const HIDE = 'hideWildGuardian';
export const HIDE_TEXT = '<p><em>Requires attunement by a druid or barbarian.</em></p>'
    + '<p>While you wear this hide and are attuned to it, you gain a +1 bonus to Armor Class and saving throws, and you have Advantage on Wisdom saving throws.</p>'
    + '<p>While you are attuned to it and raging or in a Wild Shape form, you are immune to the Charmed and Frightened conditions. '
    + 'A Wild Shape form keeps these benefits even if the hide didn\'t merge into it.</p>';
export const FEARLESS = 'Hide of the Wild Guardian: Fearless';
const HIDE_ICON = ART + 'hide-of-the-wild-guardian-icon.webp';
const hideBonus = () => [{key: 'system.attributes.ac.bonus', type: 'add', value: '+1'},
    {key: 'system.rolls.ability.save.bonus', type: 'add', value: '+1'},
    {key: 'system.abilities.wis.save.roll.mode', type: 'add', value: '1'}];
const fearless = () => [{key: 'system.traits.ci.value', type: 'add', value: 'charmed'}, {key: 'system.traits.ci.value', type: 'add', value: 'frightened'}];
export const hideData = () => ({name: 'Hide of the Wild Guardian', type: 'equipment', img: HIDE_ICON,
    system: {type: {value: 'clothing', baseItem: ''}, rarity: 'rare', attunement: 'required', attuned: false, equipped: false,
        properties: ['mgc'], weight: {value: 4, units: 'lb'}, description: {value: withArt('hide-of-the-wild-guardian-art.webp', HIDE_TEXT)}},
    effects: [fx('hideBonus', 'Hide of the Wild Guardian', HIDE_ICON, hideBonus()),
        fx('hideFearless', FEARLESS, HIDE_ICON, fearless(), {disabled: true, flags: {[MODULE_ID]: {effect: 'hideFearless', runtime: true}}})],
    flags: tagged(HIDE)});
export const canWearHide = actor => !!(actor?.classes?.druid || actor?.classes?.barbarian)
    || Array.from(actor?.items ?? []).some(i => i.type === 'class' && /^(druid|barbarian)$/i.test(String(i.system?.identifier || i.name).trim()));
// Rage: Chris's Premades 2's Rage (its "raging" roll macro), flags.chris-premades.raging (also set by Nix Fix's Demonic Rage),
// CAT / Chris's Premades identifiers, or a Chris's Premades 1-style named rage effect (the same names Quez fixes checks).
const RAGE_NAMES = /^(rage|raging|demonic rage|demons?'?s? rage)\b/i;
export const isRaging = actor => !!actor?.flags?.['chris-premades']?.raging || effectsOf(actor).some(e => !e.disabled && !e.isSuppressed
    && ((e.flags?.cat?.macros?.roll ?? []).some(m => m?.source === 'chris-premades' && m.identifier === 'raging')
        || e.flags?.cat?.identifier === 'rage' || e.flags?.['chris-premades']?.info?.identifier === 'rage' || RAGE_NAMES.test(String(e.name ?? '').trim())));
export const fearlessWanted = actor => {
    const hide = byIdent(actor?.items, HIDE);
    return !!hide && worn(hide) && (isRaging(actor) || isForm(actor));
};
export async function syncFearless(actor) {
    const effect = byIdent(actor?.items, HIDE)?.effects?.find(e => e.flags?.[MODULE_ID]?.effect === 'hideFearless');
    if (!effect) return false;
    const want = fearlessWanted(actor);
    if (effect.disabled !== !want) { await effect.update({disabled: !want}); return true; }
    return false;
}
// dnd5e.transformActor(V2): the form's data before it is made. The Hide's benefits come along whether or not it was carried.
export function hideOntoForm(host, data) {
    const hide = byIdent(host?.items, HIDE);
    if (!hide || !hide.system.attuned || !canWearHide(host)) return false;
    const carried = (data.items ?? []).find(i => i?.flags?.[MODULE_ID]?.identifier === HIDE);
    if (carried) {
        for (const e of carried.effects ?? []) if (e.flags?.[MODULE_ID]?.effect === 'hideFearless') e.disabled = false;
        return true;
    }
    const add = [];
    if (hide.system.equipped) add.push(fx('hideFormBonus', 'Hide of the Wild Guardian', HIDE_ICON, hideBonus(), {transfer: false}));
    add.push(fx('hideFormFearless', FEARLESS, HIDE_ICON, fearless(), {transfer: false}));
    (data.effects ??= []).push(...add);
    return true;
}

// ---------------------------------------------------------------- Blair's Shadow Boots
export const BOOTS = 'blairsShadowBoots';
export const BOOTS_TEXT = '<p>While you wear these boots, your steps make no sound, regardless of the surface you are moving across. '
    + 'You also have Advantage on Dexterity (Stealth) checks.</p>';
const BOOTS_ICON = ART + 'blairs-shadow-boots-icon.webp';
export const bootsData = () => ({name: 'Blair\'s Shadow Boots', type: 'equipment', img: BOOTS_ICON,
    system: {type: {value: 'clothing', baseItem: ''}, rarity: 'uncommon', attunement: '', attuned: false, equipped: false,
        properties: ['mgc'], weight: {value: 1, units: 'lb'}, description: {value: withArt('blairs-shadow-boots-art.webp', BOOTS_TEXT)}},
    effects: [fx('bootsStealth', 'Blair\'s Shadow Boots: Stealth Advantage', BOOTS_ICON, [{key: 'system.skills.ste.roll.mode', type: 'add', value: '1'}])],
    flags: tagged(BOOTS)});

// ---------------------------------------------------------------- Westly: hat, cloak, PIB's Outfit
export const FIRST = 'Percival', MIDDLE = 'Illari';
export const HAT_NAME = FIRST + '\'s Fancy Hat', CLOAK_NAME = MIDDLE + '\'s Cloak of the Bat', OUTFIT_NAME = 'PIB\'s Outfit';
export const HAT = 'pibHat', CLOAK = 'pibCloak', OUTFIT = 'pibOutfit';
export const LIVES = 9;
export const DC = '8 + @prof + @abilities.cha.mod';
export const BAT_UUID = 'Compendium.dnd5e.actors24.Actor.mmBat00000000000';
const HAT_ICON = ART + 'pistachios-fancy-hat-icon.webp';
export const ACT = {hatCharm: 'nixHatCharmPers1', gab: 'nixPibGiftOfGab1', friends: 'nixPibFastFrnds1', charm: 'nixPibCharmPers1',
    misty: 'nixPibMistyStep1', bat: 'nixPibBatForm001'};
const SET_ACTS = new Set([ACT.gab, ACT.friends, ACT.charm, ACT.misty, ACT.bat]);
const maker = () => FIRST + ' ' + MIDDLE + ' Blair';
export const HAT_TEXT = () => withArt('pistachios-fancy-hat-art.webp',
    '<p>A dashing hat made by ' + maker() + '. While you wear it and are attuned to it, you can cast <em>Charm Person</em> from it once per day '
    + '(save DC 8 + your proficiency bonus + your Charisma modifier). It regains this use at dawn.</p>'
    + '<p><em>' + OUTFIT_NAME + ':</em> worn with ' + CLOAK_NAME + ' and Blair\'s Shadow Boots and attuned as one outfit, it can also cast '
    + '<em>Gift of Gab</em> (2 charges), <em>Fast Friends</em> (3 charges) and <em>Charm Person</em> (1 charge) from the outfit\'s charges.</p>');
export const OUTFIT_TEXT = lost => '<p>The three pieces made by ' + maker() + ': ' + HAT_NAME + ', ' + CLOAK_NAME + ' and Blair\'s Shadow Boots. '
    + 'Attuning to the outfit attunes you to all three, using one attunement slot.</p>'
    + '<p>The outfit has ' + (LIVES - lost) + ' charges and regains 1d6 + 3 expended charges daily at dawn (on a long rest). While all three are worn: '
    + 'hat: <em>Gift of Gab</em> (2), <em>Fast Friends</em> (3), <em>Charm Person</em> (1); boots: <em>Misty Step</em> (2); cloak: turn into a bat (4).</p>'
    + '<p><b>Nine Lives.</b> When you make a death saving throw at 0 hit points, you can spend 1 charge to succeed automatically. '
    + 'That charge is gone for good: the outfit\'s maximum drops by 1.</p>';
export const livesLost = bond => Math.max(0, Number(bond?.flags?.[MODULE_ID]?.livesLost) || 0);
const livesName = lost => OUTFIT_NAME + ': Nine Lives (' + (LIVES - lost) + ' left)';
export const outfitData = (lost = 0) => ({name: OUTFIT_NAME, type: 'equipment', img: HAT_ICON,
    system: {type: {value: 'trinket', baseItem: ''}, rarity: 'rare', attunement: 'required', attuned: false, equipped: true, properties: ['mgc'],
        weight: {value: 0, units: 'lb'}, description: {value: OUTFIT_TEXT(lost)},
        uses: {max: String(LIVES - lost), spent: 0, recovery: [{period: 'lr', type: 'formula', formula: '1d6 + 3'}]}},
    effects: [fx('nineLives', livesName(lost), HAT_ICON, [])],
    flags: tagged(OUTFIT, {livesLost: lost})});
export function outfit(actor) {
    const items = actor?.items;
    const [bond, hat, cloak, boots] = [OUTFIT, HAT, CLOAK, BOOTS].map(id => byIdent(items, id));
    const complete = !!(hat && cloak && boots);
    const active = complete && !!bond?.system?.attuned && [hat, cloak, boots].every(i => i.system.equipped);
    return {bond, hat, cloak, boots, complete, active};
}
export const charges = bond => {
    const u = bond?.system?.uses ?? {};
    return Number(u.value ?? ((Number(u.max) || 0) - (Number(u.spent) || 0))) || 0;
};
// Hidden set activities (and the hat's own cast while the outfit holds its attunement): dnd5e hides an activity whose
// minimum level is above the item's (activity isHidden), so this needs no getter wrapped.
export function gateActivity(activity) {
    const id = activity?.id ?? activity?._id;
    if (id !== ACT.hatCharm && !SET_ACTS.has(id)) return false;
    const o = outfit(activity.item?.actor ?? activity.actor);
    const hide = SET_ACTS.has(id) ? !o.active : (!!o.bond && !o.bond.system.attuned && !activity.item?.system?.attunement);
    if (hide && activity.visibility) { activity.visibility.level ??= {}; activity.visibility.level.min = Infinity; }
    return hide;
}
export const deathSuccess = death => {
    const s = (Number(death?.success) || 0) + 1;
    return s >= 3 ? {'system.attributes.death.success': 0, 'system.attributes.death.failure': 0} : {'system.attributes.death.success': s};
};
const asking = new Map();
// roll-dedupe.mjs guard for rollDeathSave. run(config, dialog, message) is the normal (deduplicated) roll.
export function nineLivesGuard(actor, run, config, dialog, message, {ask = askLife} = {}) {
    const o = outfit(actor), death = actor?.system?.attributes?.death, hp = Number(actor?.system?.attributes?.hp?.value);
    if (!o.active || !death || hp > 0 || death.success >= 3 || death.failure >= 3 || charges(o.bond) < 1) return run(config, dialog, message);
    const key = actor.uuid ?? actor.id;
    if (asking.has(key)) return asking.get(key);   // Midi's retry of the same death save: one question, one charge
    const p = (async () => {
        if (!await ask(actor, o.bond)) return run(config, dialog, message);
        await spendLife(actor, o.bond);
        return null;
    })().finally(() => asking.delete(key));
    asking.set(key, p);
    return p;
}
async function askLife(actor, bond) {
    const title = 'Nine Lives', text = actor.name + ' makes a death saving throw. Spend a charge of ' + bond.name
        + ' to succeed automatically? The charge is gone for good (' + (LIVES - livesLost(bond)) + ' lives left).';
    const cat = globalThis.cat?.utils;
    if (cat?.dialogUtils?.confirm) return !!await cat.dialogUtils.confirm(title, text, {userId: cat.queryUtils?.firstOwner?.(actor, true) ?? game.user.id});
    return !!await foundry.applications.api.DialogV2.confirm({window: {title}, content: '<p>' + text + '</p>'});
}
export async function spendLife(actor, bond) {
    const lost = livesLost(bond) + 1;
    await bond.update({'system.uses.max': String(LIVES - lost), ['flags.' + MODULE_ID + '.livesLost']: lost, 'system.description.value': OUTFIT_TEXT(lost)});
    const fxLives = bond.effects?.find(e => e.flags?.[MODULE_ID]?.effect === 'nineLives');
    if (fxLives) await fxLives.update({name: livesName(lost)});
    await actor.update(deathSuccess(actor.system.attributes.death));
    await globalThis.ChatMessage?.create({speaker: ChatMessage.getSpeaker?.({actor}), content: '<b>Nine Lives</b>: ' + actor.name
        + ' spends a charge of ' + bond.name + '. The death saving throw succeeds. ' + (LIVES - lost) + ' lives left.'});
    return lost;
}
export const isBat = source => String(source?.system?.identifier ?? '') === 'bat' || /^bat$/i.test(String(source?.name ?? '').trim());
export function batOntoForm(host, source, data) {
    if (!outfit(host).active || !isBat(source)) return false;
    (data.effects ??= []).push(fx('batForm', 'Bat Form (' + OUTFIT_NAME + ')', HAT_ICON, [], {transfer: false,
        description: 'Delete this effect to change back. The form ends when its temporary hit points are gone.'}));
    return true;
}
const castData = (id, name, uuid, img, {bondId, cost, uses} = {}) => ({_id: id, type: 'cast', name, img,
    activation: {type: 'action', value: 1, override: false},
    consumption: {targets: bondId ? [{type: 'itemUses', target: bondId, value: String(cost), scaling: {mode: '', formula: ''}}] : [],
        spellSlot: false, scaling: {allowed: false}},
    uses: uses ? {max: '1', recovery: [{period: 'day', type: 'recoverAll'}]} : {max: '', recovery: []},
    spell: {uuid, challenge: {attack: null, save: DC, override: true}, spellbook: true}});
const batData = (img, bondId) => ({_id: ACT.bat, type: 'transform', name: 'Bat Form', img,
    activation: {type: 'action', value: 1, override: true},
    consumption: {targets: [{type: 'itemUses', target: bondId, value: '4', scaling: {mode: '', formula: ''}}], spellSlot: false, scaling: {allowed: false}},
    range: {units: 'self', override: true}, target: {affects: {type: 'self'}, override: true, prompt: false},
    profiles: [{_id: 'nixPibBatProfil1', name: 'Bat', uuid: BAT_UUID, cr: '', sizes: [], types: [], movement: [], level: {min: null, max: null}}],
    settings: null, transform: {customize: false, mode: '', preset: 'polymorph', formless: false}});
// Chris's Premades first (automated), then dnd5e, then any other Item compendium (D&D Beyond Importer); 2024 before 2014.
export async function findSpellUuid(name) {
    const want = String(name).trim().toLowerCase();
    const rank = p => ({'chris-premades': 0, dnd5e: 1}[p.metadata?.packageName] ?? 2);
    let best = null;
    for (const p of Array.from(globalThis.game?.packs ?? []).filter(p => p.documentName === 'Item')) {
        let index;
        try { index = await p.getIndex(); } catch { continue; }
        for (const e of index) {
            if (e.type !== 'spell' || String(e.name).trim().toLowerCase() !== want) continue;
            const score = rank(p) * 2 + (String(e.system?.source?.rules) === '2024' ? 0 : 1);
            if (!best || score < best.score) best = {score, uuid: e.uuid ?? 'Compendium.' + p.collection + '.Item.' + e._id};
        }
    }
    return best?.uuid ?? null;
}
async function setActivity(item, data) {
    const old = item.system.activities?.get?.(data._id);
    const d = foundry.utils.deepClone(data);
    d.uses = {...d.uses, spent: Number(old?.uses?.spent) || 0};   // a use already spent today stays spent
    await item.update({['system.activities.' + data._id]: d});
}
async function dropActivity(item, id) {
    if (item?.system.activities?.get?.(id)) await item.update({['system.activities.-=' + id]: null});
}
// Westly fixes (v14), section 8. Returns report lines (<li>).
export async function westlyOutfit(actor, {findSpell = findSpellUuid} = {}) {
    const out = [], li = s => out.push('<li>' + s + '</li>');
    const items = actor.items;
    const hat = byIdent(items, HAT) ?? items.find(i => /fancy hat/i.test(i.name));
    const cloak = byIdent(items, CLOAK) ?? items.find(i => /cloak of the bat/i.test(i.name));
    const boots = byIdent(items, BOOTS) ?? items.find(i => /shadow boots/i.test(i.name));
    const tag = (item, id, extra = {}) => item.update({['flags.' + MODULE_ID + '.identifier']: id, 'flags.cat.ignoreItem': true, ...extra});
    if (cloak) await tag(cloak, CLOAK, {name: CLOAK_NAME});
    if (boots && ident(boots) !== BOOTS) await tag(boots, BOOTS);
    let bond = byIdent(items, OUTFIT);
    const complete = !!(hat && cloak && boots);
    const spells = {};
    for (const n of ['Charm Person', 'Gift of Gab', 'Fast Friends', 'Misty Step']) spells[n] = await findSpell(n);
    const missing = Object.entries(spells).filter(([n, u]) => !u && (complete || n === 'Charm Person')).map(([n]) => n);
    if (missing.length) li('<b>Not found in any compendium:</b> ' + missing.join(', ') + ' (Chris\'s Premades, dnd5e, D&D Beyond Importer). Those casts were not added.');

    if (!hat) li('<b>Fancy hat</b> not found.');
    else {
        const old = hat.effects.filter(e => (e.system?.changes ?? []).some(c => c.key === 'system.skills.per.roll.mode')).map(e => e.id);
        if (old.length) await hat.deleteEmbeddedDocuments('ActiveEffect', old);
        await tag(hat, HAT, {name: HAT_NAME, img: HAT_ICON, 'system.description.value': HAT_TEXT(), 'system.rarity': 'uncommon',
            'system.attunement': complete && bond ? '' : 'required', ...(complete && bond ? {'system.attuned': false} : {})});
        if (spells['Charm Person']) await setActivity(hat, castData(ACT.hatCharm, 'Charm Person', spells['Charm Person'], HAT_ICON, {uses: true}));
        li(HAT_NAME + ': ' + (spells['Charm Person'] ? 'Charm Person once per day (DC 8 + PB + Cha, back at dawn), only while attuned' : 'new art and text; no Charm Person cast (spell not found)')
            + (old.length ? '; old Persuasion advantage removed' : '') + '.');
    }
    if (!complete) {
        const gone = [!hat && 'hat', !cloak && 'cloak', !boots && 'Blair\'s Shadow Boots'].filter(Boolean);
        li(OUTFIT_NAME + ': ' + (bond ? 'the set is incomplete (missing ' + gone.join(', ') + '); its abilities stay hidden until all three are back.'
            : 'not made yet (missing ' + gone.join(', ') + '). Re-run Westly fixes once he has all three.'));
        return out;
    }
    const lost = livesLost(bond);
    const data = outfitData(lost);
    if (!bond) {
        [bond] = await actor.createEmbeddedDocuments('Item', [data]);
        await hat.update({'system.attunement': '', 'system.attuned': false});
        li('<b>' + OUTFIT_NAME + '</b> made: attune it (one slot for all three pieces; the hat no longer needs its own).');
    } else {
        await refreshItem(bond, data, {keep: ['system.uses.spent', 'system.attuned', 'system.equipped']});
        li(OUTFIT_NAME + ' refreshed: ' + (LIVES - lost) + ' charges max (Nine Lives spent: ' + lost + ').');
    }
    for (const [n, id, cost] of [['Gift of Gab', ACT.gab, 2], ['Fast Friends', ACT.friends, 3], ['Charm Person', ACT.charm, 1]]) {
        if (spells[n]) await setActivity(hat, castData(id, n + ' (' + cost + ' charge' + (cost > 1 ? 's' : '') + ')', spells[n], HAT_ICON, {bondId: bond.id, cost}));
        else await dropActivity(hat, id);
    }
    if (spells['Misty Step']) await setActivity(boots, castData(ACT.misty, 'Misty Step (2 charges)', spells['Misty Step'], boots.img, {bondId: bond.id, cost: 2}));
    await setActivity(cloak, batData(cloak.img, bond.id));
    if (!(await globalThis.fromUuid?.(BAT_UUID))) li('<i>The 2024 Bat (dnd5e Actors compendium) was not found; Bat Form needs it.</i>');
    li('Set abilities (hat spells, boots Misty Step, cloak Bat Form, Nine Lives) show only while all three are worn and the outfit is attuned.');
    return out;
}

// ---------------------------------------------------------------- create / refresh
// Effects matched by flags.nix-module.effect; a runtime-switched effect keeps its on/off state.
export async function syncEffects(item, wanted) {
    const key = e => e.flags?.[MODULE_ID]?.effect;
    const ours = item.effects.filter(e => key(e));
    for (const w of wanted) {
        const old = ours.find(e => key(e) === key(w));
        if (!old) await item.createEmbeddedDocuments('ActiveEffect', [w]);
        else await old.update(w.flags?.[MODULE_ID]?.runtime ? {...w, disabled: old.disabled} : w);
    }
    const stale = ours.filter(e => !wanted.some(w => key(w) === key(e))).map(e => e.id);
    if (stale.length) await item.deleteEmbeddedDocuments('ActiveEffect', stale);
}
// Refresh data and effects; the name (Nix may rename it) and the owner's state stay.
export async function refreshItem(item, data, {keep = ['system.equipped', 'system.attuned']} = {}) {
    const {effects = [], name, ...rest} = foundry.utils.deepClone(data);
    for (const k of keep) foundry.utils.setProperty(rest, k, foundry.utils.getProperty(item, k));
    await item.update(rest);
    await syncEffects(item, effects);
    return item;
}
export async function ensureActorItem(actor, data) {
    const old = byIdent(actor.items, ident(data));
    if (old) return {item: await refreshItem(old, data), created: false};
    const [item] = await actor.createEmbeddedDocuments('Item', [data]);
    return {item, created: true};
}
export async function ensureSidebarItem(data) {
    const old = byIdent(game.items, ident(data));
    if (old) return {item: await refreshItem(old, data), created: false};
    return {item: await Item.create(data), created: true};
}

// ---------------------------------------------------------------- Foundry wiring (v14)
const gm = () => !!game.users?.activeGM?.isSelf;
const ownerActor = doc => doc?.documentName === 'Actor' ? doc : (doc?.actor ?? doc?.parent?.actor ?? (doc?.parent?.documentName === 'Actor' ? doc.parent : null));
let registered = false;
export function registerNixItems({rollGuard} = {}) {
    if (registered) return api();
    registered = true;
    const target = 'dnd5e.dataModels.activity.BaseActivityData.prototype.prepareFinalData';
    const after = activity => {
        try {
            if (isChannelDivinityArea(activity) && sunStoneOn(activity.item?.actor)) doubleArea(activity);
            gateActivity(activity);
        } catch (err) { console.error(TITLE + ' | items', err); }
    };
    if (globalThis.libWrapper) libWrapper.register(MODULE_ID, target, function (wrapped, ...args) { const r = wrapped(...args); after(this); return r; }, 'WRAPPER');
    else {
        const proto = dnd5e.dataModels.activity.BaseActivityData.prototype, original = proto.prepareFinalData;
        proto.prepareFinalData = function (...args) { const r = original.apply(this, args); after(this); return r; };
    }
    rollGuard?.('rollDeathSave', nineLivesGuard);

    // Hide: attunement by a Druid or Barbarian only.
    const refuse = item => { ui.notifications.warn(item.name + ': requires attunement by a druid or barbarian (' + (item.actor?.name ?? '') + ' is neither).'); };
    Hooks.on('preUpdateItem', (item, changes) => {
        if (ident(item) !== HIDE || !item.actor || canWearHide(item.actor)) return;
        if (changes['system.attuned'] === true) { changes['system.attuned'] = false; refuse(item); }
        else if (changes.system?.attuned === true) { changes.system.attuned = false; refuse(item); }
    });
    Hooks.on('preCreateItem', item => {
        if (ident(item) === HIDE && item.system?.attuned && item.actor && !canWearHide(item.actor)) item.updateSource({'system.attuned': false});
    });
    // Fearless follows rage / form (GM's client).
    const resync = doc => { if (!gm()) return; const a = ownerActor(doc); if (a && byIdent(a.items, HIDE)) syncFearless(a); };
    for (const h of ['createActiveEffect', 'deleteActiveEffect', 'updateActiveEffect']) Hooks.on(h, e => { if (e.flags?.[MODULE_ID]?.effect !== 'hideFearless') resync(e); });
    Hooks.on('updateItem', item => { if (ident(item) === HIDE) resync(item); });
    Hooks.on('createItem', item => { if (ident(item) === HIDE) resync(item); });
    // A dnd5e transformation: the Hide's benefits and the bat form's way back, put into the form's data before it is made.
    // shortcut: an unlinked token transforms by updating its actor (no transformActor hook), so it gets neither; fine for PCs.
    Hooks.on('dnd5e.transformActorV2', (host, source, data) => {
        try { hideOntoForm(host, data); batOntoForm(host, source, data); } catch (err) { console.error(TITLE + ' | transform', err); }
    });
    const reverting = new Set();
    const revert = actor => {
        if (!actor?.revertOriginalForm || reverting.has(actor.uuid)) return;
        reverting.add(actor.uuid);
        actor.revertOriginalForm().catch(err => console.error(TITLE + ' | bat form revert', err)).finally(() => reverting.delete(actor.uuid));
    };
    const batFx = actor => Array.from(actor?.effects ?? []).find(e => e.flags?.[MODULE_ID]?.effect === 'batForm');
    Hooks.on('updateActor', (actor, changes) => {
        if (!gm() || !isForm(actor) || !batFx(actor) || !foundry.utils.hasProperty(changes, 'system.attributes.hp')) return;
        const hp = actor.system.attributes.hp;
        if ((Number(hp.temp) || 0) <= 0 || (Number(hp.value) || 0) <= 0) revert(actor);
    });
    Hooks.on('deleteActiveEffect', effect => {
        if (gm() && effect.flags?.[MODULE_ID]?.effect === 'batForm' && isForm(effect.parent) && game.actors?.get(effect.parent.id)) revert(effect.parent);
    });
    return api();
}
const api = () => ({SUN_STONE, HIDE, BOOTS, HAT, CLOAK, OUTFIT, syncFearless, outfit});
