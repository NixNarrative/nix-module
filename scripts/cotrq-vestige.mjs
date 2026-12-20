// =====================================================================
//  NIX FIX: Nethtari (CotRQ) Vestige Companion, 1.8.1, Foundry v14 (dnd5e 6.1).
//  Her Sentinel Raven grows into a Vestige Companion (Raven Queen's favor; permanent, not tied to the book).
//  One world actor, linked, built and kept up to date from her (flags.nix-module.vestigeOf = her uuid):
//   Small Celestial / Fiend / Undead (picked after a long rest), AC 13 + her Cha, HP 4 + 4 x Warlock level
//   (that many d6 Hit Dice), speed 5 ft, fly 30 ft (hover), Str 1 Dex 14 Con 10 Int 15 Wis 15 Cha 16,
//   immune to Charmed / Frightened / Prone, resists fire (Fiend) / necrotic (Undead) / radiant (Celestial),
//   her languages, Pact Bond (+ her proficiency bonus to its checks and saves), Vestige's Strike (her spell attack
//   bonus, 1d6 + 3 + her Cha of its type, reach 5 ft or range 60 ft), Divine Power 1/day (bonus action):
//   Cursed Invocation (Undead), Fiendish Swap (Fiend) or Healing Touch (Celestial).
//  Her side (activities on her Vestige Companion feature, runtime here):
//   - Manifest Vestige (1 minute): dnd5e's summon, at full HP. Sends her Find Familiar raven away; casting
//     Find Familiar sends the vestige away (the raven and the vestige are the same creature).
//   - Command Vestige (bonus action), Vestige's Strike in place of an attack, Dismiss / Recall (Magic actions).
//   - At 0 HP it disappears. Divine Power comes back on her short / long rest and her Magical Cunning (level 6).
//   - Vestige Power: while she is within 30 ft of it (manifested, not dismissed), she resists its damage type.
//   - Sentinel Raven's Perception bonus while it is manifested (it is her raven).
//  Vestige Recovery's cost (5 spell points while the book is worn) is in cotrq.mjs.
// =====================================================================
import {MODULE_ID, TITLE} from './constants.mjs';
import {addGmHandler, gm, stateOf, ACTOR_FLAG} from './cotrq.mjs';

export const FORMS = {
    celestial: {label: 'Celestial', damage: 'radiant', power: 'Healing Touch'},
    fiend: {label: 'Fiend', damage: 'fire', power: 'Fiendish Swap'},
    undead: {label: 'Undead', damage: 'necrotic', power: 'Cursed Invocation'}
};
export const DEFAULT_FORM = 'undead';
export const VESTIGE_FLAG = 'vestigeOf';
export const AURA_FT = 30;
export const SWAP_FT = 60;
export const ACT = {manifest: 'nixVestManifest1', command: 'nixVestCommand01', strike: 'nixVestStrike001', dismiss: 'nixVestDismiss01',
    recall: 'nixVestRecall001', form: 'nixVestForm00001'};
export const V_ACT = {melee: 'nixVestStrikeMel', ranged: 'nixVestStrikeRng', power: 'nixVestDivinePwr'};
export const CURSE_FLAG = 'vestigeCurse';

const items = actor => Array.from(actor?.items ?? []);
const feat = (actor, id, re) => items(actor).find(i => i.type === 'feat' && (i.system?.identifier === id || re.test(String(i.name ?? '').trim()))) ?? null;
export const companionFeat = actor => feat(actor, 'vestige-companion', /^vestige companion\b/i);
export const powerFeat = actor => feat(actor, 'vestige-power', /^vestige power\b/i);
export const isCotrq = actor => !!companionFeat(actor);
export const formOf = actor => FORMS[stateOf(actor).form] ? stateOf(actor).form : DEFAULT_FORM;
export const warlockLevel = actor => Number(actor?.classes?.warlock?.system?.levels
    ?? items(actor).find(i => i.type === 'class' && /^warlock$/i.test(String(i.system?.identifier || i.name)))?.system?.levels ?? 0);
export const isVestigeOf = (vActor, her) => !!vActor && !!her && vActor.flags?.[MODULE_ID]?.[VESTIGE_FLAG] === her.uuid;

// ---------------------------------------------------------------- numbers (pure, tested)
export function vestigeNumbers({level, cha, prof, spellAttack}) {
    const lvl = Math.max(1, Number(level) || 1);
    return {ac: 13 + (Number(cha) || 0), hp: 4 + 4 * lvl, hd: lvl + 'd6', prof: Number(prof) || 2,
        strikeBonus: Number(spellAttack) || 0, strikeDamage: '3 + ' + (Number(cha) || 0), healBonus: Number(cha) || 0,
        powerRecovery: lvl >= 6 ? [{period: 'sr', type: 'recoverAll'}, {period: 'lr', type: 'recoverAll'}] : [{period: 'lr', type: 'recoverAll'}]};
}
// Her spell attack bonus: proficiency + Cha + spell attack bonuses (the book's +2 while it is worn).
export function spellAttackOf(actor) {
    const s = actor?.system ?? {};
    const prof = Number(s.attributes?.prof) || 0;
    const ab = s.attributes?.spellcasting || 'cha';
    const mod = Number(s.abilities?.[ab]?.mod) || 0;
    const rd = actor.getRollData?.() ?? {};
    const simplify = globalThis.dnd5e?.utils?.simplifyBonus ?? (v => Number(v) || 0);
    const bonus = simplify(s.rolls?.attack?.rsak?.bonus ?? s.bonuses?.rsak?.attack ?? 0, rd);
    return prof + mod + bonus;
}
export const distanceFt = (a, b, grid = canvas?.grid) => {
    if (!a || !b || !grid) return Infinity;
    const size = grid.size || 100, per = grid.distance || 5;
    const ca = {x: a.x + (a.width ?? 1) * size / 2, y: a.y + (a.height ?? 1) * size / 2};
    const cb = {x: b.x + (b.width ?? 1) * size / 2, y: b.y + (b.height ?? 1) * size / 2};
    const edge = ((Math.max(a.width ?? 1, a.height ?? 1) + Math.max(b.width ?? 1, b.height ?? 1)) / 2 - 1) * per;
    return Math.max(0, Math.round(Math.hypot(ca.x - cb.x, ca.y - cb.y) / size * per - edge));
};

// ---------------------------------------------------------------- the companion actor's data
const STRIKE_IMG = 'icons/magic/unholy/projectile-missile-green.webp';
const POWER_IMG = 'icons/magic/unholy/orb-glowing-purple.webp';
const BOND_IMG = 'icons/magic/symbols/runes-star-pentagon-blue.webp';
export function vestigeData(her, form, nums, art) {
    const f = FORMS[form] ?? FORMS[DEFAULT_FORM];
    const strike = (id, label, kind, range) => ({_id: id, type: 'attack', name: label,
        activation: {type: 'action', value: 1, override: false},
        attack: {ability: 'none', bonus: String(nums.strikeBonus), flat: true, type: {value: kind, classification: 'spell'}},
        damage: {includeBase: false, parts: [{number: 1, denomination: 6, bonus: nums.strikeDamage, types: [f.damage]}]},
        range: kind === 'melee' ? {value: 5, units: 'ft', override: false} : {value: 60, units: 'ft', override: false},
        target: {affects: {type: 'creature', count: '1'}, override: false},
        consumption: {targets: [], scaling: {allowed: false}, spellSlot: false}});
    const power = {_id: V_ACT.power, name: f.power + ' (' + f.label + ')', img: POWER_IMG,
        activation: {type: 'bonus', value: 1, override: false},
        consumption: {targets: [{type: 'itemUses', value: '1', target: ''}], scaling: {allowed: false}, spellSlot: false},
        flags: {[MODULE_ID]: {vestigePower: form}}};
    if (form === 'celestial') Object.assign(power, {type: 'heal', range: {value: 5, units: 'ft', override: false},
        target: {affects: {type: 'creature', count: '1'}, override: false},
        healing: {number: 2, denomination: 8, bonus: String(nums.healBonus), types: ['healing']}});
    else if (form === 'fiend') Object.assign(power, {type: 'utility', range: {value: SWAP_FT, units: 'ft', override: false},
        target: {affects: {type: 'self'}, override: false}});
    else Object.assign(power, {type: 'utility', range: {value: 30, units: 'ft', override: false},
        target: {affects: {type: 'creature', count: '1'}, override: false},
        duration: {value: '1', units: 'minute', override: false}});
    const text = {
        celestial: 'The vestige touches another creature. It regains 2d8 + ' + nums.healBonus + ' Hit Points, and one condition on it ends: Blinded, Deafened or Poisoned.',
        fiend: 'If ' + her.name + ' and the vestige are within 60 feet of each other, they both teleport, swapping places.',
        undead: 'The vestige curses a creature it can see within 30 feet for 1 minute. While cursed, the target has Disadvantage on attack rolls against '
            + her.name + ' and the vestige.'}[form];
    return {
        name: her.name.replace(/\s*\(.*\)\s*$/, '') + '\'s Vestige', type: 'npc', img: art,
        prototypeToken: {name: 'Vestige', actorLink: true, disposition: her.prototypeToken?.disposition ?? 1, width: 1, height: 1,
            texture: {src: art}, sight: {enabled: true}, displayName: 30},
        ownership: {...Object.fromEntries(Object.entries(her.ownership ?? {}).filter(([k]) => k !== 'default')), default: 0},
        system: {
            abilities: {str: {value: 1}, dex: {value: 14}, con: {value: 10}, int: {value: 15}, wis: {value: 15}, cha: {value: 16}},
            attributes: {ac: {calc: 'flat', flat: nums.ac}, hp: {max: nums.hp, formula: nums.hd},
                movement: {walk: 5, fly: 30, hover: true, units: 'ft'}},
            details: {type: {value: form, subtype: '', custom: ''}, alignment: 'Neutral', cr: 0,
                biography: {value: '<p>' + her.name + '\'s Sentinel Raven, grown into a vestige of her pact. Friendly to her and her allies; it obeys her commands and vanishes if she dies.</p>'}},
            traits: {size: 'sm', dr: {value: [f.damage]}, ci: {value: ['charmed', 'frightened', 'prone']},
                languages: foundry.utils.deepClone(her.system?.traits?.languages ?? {value: []})}
        },
        items: [
            {name: 'Pact Bond', type: 'feat', img: BOND_IMG, system: {type: {value: 'monster'},
                description: {value: '<p>Adds ' + her.name + '\'s Proficiency Bonus (+' + nums.prof + ') to any ability check or saving throw the vestige makes.</p>'}},
                effects: [{name: 'Pact Bond', img: BOND_IMG, transfer: true, disabled: false, system: {changes: [
                    {key: 'system.rolls.ability.check.bonus', type: 'add', value: '+' + nums.prof, priority: 20, phase: 'initial'},
                    {key: 'system.rolls.ability.save.bonus', type: 'add', value: '+' + nums.prof, priority: 20, phase: 'initial'}]}}],
                flags: {[MODULE_ID]: {identifier: 'vestigePactBond'}}},
            {name: 'Vestige\'s Strike', type: 'feat', img: STRIKE_IMG, system: {type: {value: 'monster'},
                description: {value: '<p><em>Melee or Ranged Attack Roll:</em> +' + nums.strikeBonus + ', reach 5 ft. or range 60 ft. <em>Hit:</em> 1d6 + '
                    + nums.strikeDamage.replace(/^3 \+ /, '3 + ') + ' ' + f.damage + ' damage.</p>'},
                activities: {[V_ACT.melee]: strike(V_ACT.melee, 'Vestige\'s Strike (melee)', 'melee'), [V_ACT.ranged]: strike(V_ACT.ranged, 'Vestige\'s Strike (ranged)', 'ranged')}},
                flags: {[MODULE_ID]: {identifier: 'vestigeStrike'}}},
            {name: 'Divine Power', type: 'feat', img: POWER_IMG, system: {type: {value: 'monster'},
                uses: {max: '1', recovery: nums.powerRecovery},
                description: {value: '<p><strong>' + f.power + ' (' + f.label + ').</strong> ' + text + '</p>'},
                activities: {[V_ACT.power]: power}},
                flags: {[MODULE_ID]: {identifier: 'vestigeDivinePower'}}}
        ],
        flags: {[MODULE_ID]: {[VESTIGE_FLAG]: her.uuid, form}, cat: {ignoreItem: true}}
    };
}

// Her token art for the raven: her Find Familiar raven's last token, else her stored art, else a raven icon.
const RAVEN_ART = 'icons/creatures/birds/corvid-watchful-glowing-green.webp';
export const vestigeActorOf = her => {
    const id = stateOf(her).vestige;
    const a = id ? (game.actors.get(id) ?? fromUuidSync?.(id)) : null;
    return (a && isVestigeOf(a, her)) ? a : game.actors.find(x => isVestigeOf(x, her)) ?? null;
};

// Create or refresh the companion (GM). Keeps its current HP (clamped), Divine Power uses and token art.
export async function ensureVestige(her, {form} = {}) {
    const f = FORMS[form] ? form : formOf(her);
    const nums = vestigeNumbers({level: warlockLevel(her), cha: her.system.abilities?.cha?.mod, prof: her.system.attributes?.prof, spellAttack: spellAttackOf(her)});
    const old = vestigeActorOf(her);
    const art = old?.prototypeToken?.texture?.src || stateOf(her).ravenArt || RAVEN_ART;
    const data = vestigeData(her, f, nums, art);
    let actor = old, created = false;
    if (!old) {
        data.system.attributes.hp.value = nums.hp;
        actor = await Actor.create(data);
        created = true;
    } else {
        const {items: itemData, ...rest} = data;
        rest.system.attributes.hp.value = Math.min(Number(old.system.attributes.hp.value) || 0, nums.hp);
        delete rest.ownership; delete rest.img; delete rest.prototypeToken.texture;
        await old.update(rest);
        for (const d of itemData) {
            const cur = items(old).find(i => i.flags?.[MODULE_ID]?.identifier === d.flags[MODULE_ID].identifier);
            if (cur) {
                const keepSpent = cur.system.uses?.spent ?? 0;
                await old.deleteEmbeddedDocuments('Item', [cur.id]);
                if (d.system.uses) d.system.uses.spent = keepSpent;
            }
            await old.createEmbeddedDocuments('Item', [d]);
        }
    }
    await her.update({['flags.' + MODULE_ID + '.' + ACTOR_FLAG + '.vestige']: actor.id, ['flags.' + MODULE_ID + '.' + ACTOR_FLAG + '.form']: f});
    return {actor, created, form: f};
}

// ---------------------------------------------------------------- her feature's activities (installer)
export function companionActivities(vActor) {
    const base = (id, name, type, act, more = {}) => ({_id: id, type, name, activation: {type: act, value: act === 'minute' ? 1 : 1, override: false},
        consumption: {targets: [], scaling: {allowed: false}, spellSlot: false}, flags: {[MODULE_ID]: {vestigeAct: id}}, ...more});
    return {
        [ACT.manifest]: base(ACT.manifest, 'Manifest Vestige', 'summon', 'minute', {
            profiles: [{_id: 'nixVestProfile01', uuid: vActor?.uuid ?? null, name: 'Vestige', count: '1', level: {min: null, max: null}, types: []}],
            bonuses: {ac: '', hd: '', hp: '', attackDamage: '', saveDamage: '', healing: ''},
            match: {attacks: false, disposition: true, proficiency: false, saves: false, ability: ''}, summon: {mode: '', prompt: true},
            description: {chatFlavor: '1-minute ceremony: the vestige appears within 5 feet at full Hit Points (sends her Find Familiar raven away).'}}),
        [ACT.command]: base(ACT.command, 'Command Vestige', 'utility', 'bonus', {description: {chatFlavor: 'The vestige takes an action in its stat block (or another action) this turn instead of Dodge.'}}),
        [ACT.strike]: base(ACT.strike, 'Vestige\'s Strike (instead of an attack)', 'utility', 'special', {description: {chatFlavor: 'Give up one attack of the Attack action: the vestige makes its Strike.'}}),
        [ACT.dismiss]: base(ACT.dismiss, 'Dismiss Vestige', 'utility', 'action', {description: {chatFlavor: 'Magic action: the vestige goes to a pocket dimension, leaving behind what it carried.'}}),
        [ACT.recall]: base(ACT.recall, 'Recall Vestige', 'utility', 'action', {description: {chatFlavor: 'Magic action: the vestige reappears in an unoccupied space within 30 feet.'}}),
        [ACT.form]: base(ACT.form, 'Choose Vestige Form', 'utility', 'special', {description: {chatFlavor: 'Celestial, Fiend or Undead (normally after a Long Rest).'}})
    };
}

// ---------------------------------------------------------------- runtime helpers
const isActiveGM = () => !!game.users?.activeGM?.isSelf;
const herTokens = her => (canvas?.scene?.tokens?.contents ?? []).filter(t => t.actorId === her.id || t.actor?.id === her.id);
export const vestigeTokens = (her, scene = canvas?.scene) => (scene?.tokens?.contents ?? []).filter(t => isVestigeOf(t.actor, her));
const ownerOf = vActor => game.actors.find(a => a.uuid === vActor?.flags?.[MODULE_ID]?.[VESTIGE_FLAG]) ?? null;
const say = (actor, content) => ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}), content});
const effectsOf = actor => Array.from(actor?.effects ?? []);
const findFamiliarEffects = her => effectsOf(her).filter(e => e.flags?.cat?.identifier === 'findFamiliar'
    || (/^find familiar$/i.test(String(e.name ?? '').trim()) && (e.flags?.cat || e.flags?.['chris-premades'])));

// GM handlers (a player's client asks through cotrq.mjs's socket).
async function dismissAll(herUuid, {why, keepHidden = false} = {}) {
    const her = await fromUuid(herUuid);
    if (!her) return false;
    let n = 0;
    for (const scene of game.scenes) for (const t of vestigeTokens(her, scene)) { await t.delete(); n++; }
    await syncSide(her);
    if (n && why) await say(her, '<b>Vestige Companion:</b> ' + why);
    return n;
}
async function setHidden({her: herUuid, hidden}) {
    const her = await fromUuid(herUuid);
    const tok = vestigeTokens(her)[0];
    if (!tok) return false;
    const upd = {hidden};
    if (!hidden) {
        const mine = herTokens(her)[0];
        if (mine) { const size = canvas.grid.size; upd.x = mine.x + size; upd.y = mine.y; }
    }
    await tok.update(upd);
    await syncSide(her);
    return true;
}
// Her side effects: Sentinel Raven's Perception while it is manifested, Vestige Power's resistance within 30 ft.
export async function syncSide(her) {
    if (!her || !isCotrq(her)) return;
    const vTok = vestigeTokens(her).find(t => !t.hidden) ?? null;
    const myTok = herTokens(her)[0] ?? null;
    const form = formOf(her);
    const wantPerch = !!vTok;
    const wantAura = !!vTok && !!myTok && !!powerFeat(her) && warlockLevel(her) >= 6 && distanceFt(myTok, vTok) <= AURA_FT;
    const perch = effectsOf(her).find(e => e.flags?.[MODULE_ID]?.effect === 'vestigePerch');
    const aura = effectsOf(her).find(e => e.flags?.[MODULE_ID]?.effect === 'vestigeAura');
    if (wantPerch && !perch) await her.createEmbeddedDocuments('ActiveEffect', [{name: 'Sentinel Raven (Vestige)', img: 'icons/creatures/birds/corvid-watchful-glowing-green.webp',
        description: 'Her vestige is manifested: + Charisma modifier to Perception checks and passive Perception.',
        system: {changes: [{key: 'system.skills.prc.bonuses.check', type: 'add', value: '+@abilities.cha.mod', priority: 20},
            {key: 'system.skills.prc.bonuses.passive', type: 'add', value: '+@abilities.cha.mod', priority: 20}]},
        flags: {[MODULE_ID]: {effect: 'vestigePerch'}}}]);
    else if (!wantPerch && perch) await perch.delete();
    const auraType = aura?.flags?.[MODULE_ID]?.type;
    if (aura && (!wantAura || auraType !== FORMS[form].damage)) await aura.delete();
    if (wantAura && (!aura || auraType !== FORMS[form].damage)) await her.createEmbeddedDocuments('ActiveEffect', [{name: 'Vestige Power (' + FORMS[form].damage + ')',
        img: POWER_IMG, description: 'Within 30 feet of her ' + FORMS[form].label + ' vestige: Resistance to ' + FORMS[form].damage + ' damage.',
        system: {changes: [{key: 'system.traits.dr.value', type: 'add', value: FORMS[form].damage, priority: 20}]},
        flags: {[MODULE_ID]: {effect: 'vestigeAura', type: FORMS[form].damage}}}]);
}
export async function setForm(her, form) {
    if (!FORMS[form]) return null;
    const r = await ensureVestige(her, {form});
    await syncSide(her);
    return r;
}
async function resetPower(her) {
    const v = vestigeActorOf(her);
    const p = items(v).find(i => i.flags?.[MODULE_ID]?.identifier === 'vestigeDivinePower');
    if (p && (p.system.uses?.spent ?? 0) > 0) { await p.update({'system.uses.spent': 0}); return true; }
    return false;
}

// Attack rolls against her or the vestige by a creature it cursed: Disadvantage.
function curseCheck(config) {
    const attacker = config?.subject?.actor;
    if (!attacker) return;
    const curses = effectsOf(attacker).filter(e => e.flags?.[MODULE_ID]?.[CURSE_FLAG] && !e.disabled);
    if (!curses.length) return;
    // Midi 14.7 passes its workflow in the roll config (its targets survive a target re-pick); else the user's targets.
    const tset = config.workflow?.targets?.size ? config.workflow.targets : game.user.targets;
    const targets = Array.from(tset ?? []).map(t => (t.actor ?? t.object?.actor)?.uuid);
    const hit = curses.some(e => (e.flags[MODULE_ID][CURSE_FLAG].against ?? []).some(u => targets.includes(u)));
    if (hit) config.disadvantage = true;
}

let registered = false;
export function registerVestige() {
    if (registered) return;
    registered = true;
    const safe = (name, fn) => (...args) => { try { const r = fn(...args); r?.catch?.(err => console.error(TITLE + ' | Vestige ' + name, err)); return r; }
        catch (err) { console.error(TITLE + ' | Vestige ' + name, err); } };
    addGmHandler('vestigeDismissAll', ({her, why}) => dismissAll(her, {why}));
    addGmHandler('vestigeHidden', setHidden);
    addGmHandler('vestigeForm', async ({her, form}) => { const a = await fromUuid(her); return a ? setForm(a, form).then(r => !!r) : null; });
    addGmHandler('vestigeSync', async ({her}) => { const a = await fromUuid(her); if (a) await syncSide(a); return true; });
    addGmHandler('vestigeRefresh', async ({her}) => { const a = await fromUuid(her); if (a && isCotrq(a)) await ensureVestige(a); return true; });
    addGmHandler('vestigeSwap', async ({her}) => {
        const a = await fromUuid(her); const mine = a && herTokens(a)[0]; const v = a && vestigeTokens(a).find(t => !t.hidden);
        if (!mine || !v) return 'missing';
        if (distanceFt(mine, v) > SWAP_FT) return 'far';
        const p1 = {x: mine.x, y: mine.y}, p2 = {x: v.x, y: v.y};
        await canvas.scene.updateEmbeddedDocuments('Token', [{_id: mine.id, ...p2}, {_id: v.id, ...p1}], {animate: false, teleport: true});
        await syncSide(a);
        return 'ok';
    });
    addGmHandler('vestigeCurse', async ({target, her, vestige, origin}) => {
        const t = await fromUuid(target);
        const actor = t?.actor ?? t;
        if (!actor) return false;
        await actor.createEmbeddedDocuments('ActiveEffect', [{name: 'Cursed Invocation', img: POWER_IMG, origin,
            duration: {seconds: 60, rounds: 10}, description: 'Disadvantage on attack rolls against the warlock and her vestige.',
            flags: {[MODULE_ID]: {[CURSE_FLAG]: {against: [her, vestige]}}}}]);
        return true;
    });

    // Her feature's activities, the vestige's Divine Power, Find Familiar and Magical Cunning.
    Hooks.on('dnd5e.postUseActivity', safe('activity', async activity => {
        const actor = activity?.actor;
        if (!actor) return;
        const fl = activity.flags?.[MODULE_ID] ?? {};
        // Find Familiar on her: the vestige goes away (the raven is back).
        if (activity.item?.type === 'spell' && /^find familiar$/i.test(activity.item.name.trim()) && isCotrq(actor) && vestigeTokens(actor).length)
            return gm('vestigeDismissAll', {her: actor.uuid, why: 'the vestige becomes her raven familiar again.'});
        // Magical Cunning: Divine Power is back (Vestige Power, level 6).
        if (isCotrq(actor) && warlockLevel(actor) >= 6 && /^magical cunning\b/i.test(activity.item?.name?.trim() ?? '')) {
            const v = vestigeActorOf(actor);
            const p = items(v).find(i => i.flags?.[MODULE_ID]?.identifier === 'vestigeDivinePower');
            if (p && (p.system.uses?.spent ?? 0) > 0) { await p.update({'system.uses.spent': 0}); await say(actor, '<b>Vestige Power:</b> her vestige\'s Divine Power is back (Magical Cunning).'); }
        }
        const id = fl.vestigeAct ?? activity.id;
        if (id === ACT.dismiss) return gm('vestigeHidden', {her: actor.uuid, hidden: true}).then(ok => ok
            ? say(actor, '<b>Dismiss Vestige:</b> the vestige slips into a pocket dimension.') : ui.notifications.warn('No manifested vestige on this scene.'));
        if (id === ACT.recall) return gm('vestigeHidden', {her: actor.uuid, hidden: false}).then(ok => ok
            ? say(actor, '<b>Recall Vestige:</b> the vestige reappears beside her. Move it anywhere within 30 feet.') : ui.notifications.warn('No vestige to recall on this scene.'));
        if (id === ACT.strike) {
            const v = vestigeActorOf(actor);
            const strike = items(v).find(i => i.flags?.[MODULE_ID]?.identifier === 'vestigeStrike');
            if (!strike || !vestigeTokens(actor).some(t => !t.hidden)) return ui.notifications.warn('Her vestige isn\'t manifested.');
            const acts = strike.system.activities?.contents ?? [];
            const tgt = Array.from(game.user.targets ?? [])[0];
            const vt = vestigeTokens(actor).find(t => !t.hidden);
            const pick = tgt && vt && distanceFt(vt, tgt.document) <= 5 ? acts.find(a => a.id === V_ACT.melee) : acts.find(a => a.id === V_ACT.ranged);
            return (pick ?? acts[0])?.use();
        }
        // The vestige's own Divine Power.
        if (fl.vestigePower) {
            const her = ownerOf(actor);
            if (!her) return;
            if (fl.vestigePower === 'fiend') {
                const r = await gm('vestigeSwap', {her: her.uuid});
                return r === 'ok' ? say(actor, '<b>Fiendish Swap:</b> ' + her.name + ' and her vestige swap places.')
                    : ui.notifications.warn('Fiendish Swap: ' + (r === 'far' ? 'they are more than 60 feet apart.' : 'both tokens must be on this scene.'));
            }
            if (fl.vestigePower === 'undead') {
                const tgt = Array.from(game.user.targets ?? [])[0];
                if (!tgt?.actor) return ui.notifications.warn('Cursed Invocation: target the creature first.');
                await gm('vestigeCurse', {target: tgt.document.uuid, her: her.uuid, vestige: actor.uuid, origin: activity.item.uuid});
                return say(actor, '<b>Cursed Invocation:</b> ' + tgt.name + ' has Disadvantage on attack rolls against ' + her.name + ' and her vestige for 1 minute.');
            }
            if (fl.vestigePower === 'celestial') {
                const tgt = Array.from(game.user.targets ?? [])[0]?.actor;
                if (!tgt) return;
                const ends = ['blinded', 'deafened', 'poisoned'].filter(s => tgt.statuses?.has(s));
                if (!ends.length) return;
                const DialogV2 = foundry.applications.api.DialogV2;
                const pick = ends.length === 1 ? ends[0] : await DialogV2.prompt({window: {title: 'Healing Touch'}, rejectClose: false,
                    content: '<p>End which condition on ' + tgt.name + '?</p><select name="c">' + ends.map(c => '<option value="' + c + '">' + c + '</option>').join('') + '</select>',
                    ok: {callback: (e, b) => b.form.elements.c.value}});
                if (pick) await tgt.toggleStatusEffect?.(pick, {active: false});
            }
        }
    }));
    // Short / long rest: Divine Power back (level 6 for a short rest).
    Hooks.on('dnd5e.restCompleted', safe('rest', async (actor, result) => {
        if (!isCotrq(actor) || !actor.isOwner) return;
        if (!result?.longRest && warlockLevel(actor) < 6) return;
        await resetPower(actor);
    }));
    // Sentinel art: remember her raven's look when Find Familiar puts one on the scene.
    Hooks.on('createToken', safe('token', async (token, options, userId) => {
        const a = token.actor;
        if (!isActiveGM() || !a) return;
        const her = ownerOf(a);
        if (her) {
            // A fresh manifestation: full HP, her raven goes, stats refreshed.
            if (a.system.attributes.hp.value < a.system.attributes.hp.max) await a.update({'system.attributes.hp.value': a.system.attributes.hp.max});
            for (const e of findFamiliarEffects(her)) await e.delete();
            for (const t of vestigeTokens(her, token.parent).filter(t => t.id !== token.id)) await t.delete();
            await ensureVestige(her);
            await syncSide(her);
            return;
        }
        // Her Find Familiar raven: keep its art for the vestige.
        for (const her of game.actors.filter(x => isCotrq(x))) {
            const fam = findFamiliarEffects(her);
            if (!fam.length) continue;
            const blob = JSON.stringify(fam.map(e => e.flags ?? {}));
            if (blob.includes(token.id) || blob.includes(token.uuid) || blob.includes(a.uuid)) {
                await her.setFlag(MODULE_ID, ACTOR_FLAG + '.ravenArt', token.texture.src);
                const v = vestigeActorOf(her);
                if (v && v.prototypeToken?.texture?.src !== token.texture.src) await v.update({img: token.texture.src, 'prototypeToken.texture.src': token.texture.src});
            }
        }
    }));
    Hooks.on('deleteToken', safe('token gone', token => {
        if (!isActiveGM()) return;
        const her = ownerOf(token.actor);
        if (her) syncSide(her);
    }));
    // Movement: Vestige Power's range.
    Hooks.on('updateToken', safe('moved', (token, changes) => {
        if (!isActiveGM() || !('x' in changes || 'y' in changes || 'hidden' in changes)) return;
        const a = token.actor;
        const her = ownerOf(a) ?? (isCotrq(a) ? a : null);
        if (her) syncSide(her);
    }));
    // 0 HP: it disappears.
    Hooks.on('updateActor', safe('hp', async (actor, changes) => {
        if (!isActiveGM() || foundry.utils.getProperty(changes, 'system.attributes.hp.value') !== 0) return;
        const her = ownerOf(actor);
        if (her) await dismissAll(her.uuid, {why: 'the vestige drops to 0 Hit Points and disappears. A 1-minute ceremony (Manifest Vestige) brings it back.'});
    }));
    // Her spell attack changed (the book attuned / unattuned): the Strike's bonus follows.
    Hooks.on('updateItem', safe('book', item => {
        if (!isActiveGM() || item.flags?.[MODULE_ID]?.identifier !== 'rqSpellbook' || !item.actor || !isCotrq(item.actor)) return;
        if (vestigeActorOf(item.actor)) setTimeout(() => ensureVestige(item.actor), 50);
    }));
    Hooks.on('dnd5e.preRollAttackV2', safe('curse', curseCheck));
}
export const vestigeApi = () => ({FORMS, ensureVestige, setForm, syncSide, vestigeActorOf, vestigeNumbers, vestigeData, companionActivities, formOf});
