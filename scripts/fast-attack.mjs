// =====================================================================
//  NIX FIX: no attack configuration window on Nix Fix's extra attacks (1.8.1)
//  CAT 1.0.0's workflowUtils fast options dropped autoFastAttack ({fastForwardDamage, autoRollAttack}), so
//  Midi's isAutoFastForward('attack') falls back to the GM / player "Auto fast forward rolls" list and every
//  attack Nix Fix rolls itself (Eldritch Blast beams, Scorching Ray rays, Bloodrift, Illrigger features...)
//  opened dnd5e's attack window. With the world setting on (default), Nix Fix's synthetic rolls pass
//  options.workflowOptions.autoFastAttack: true again (what CAT 0.1.11 did). A value the caller set wins.
//  Only dnd5e's configuration window is skipped: CAT's Manual Rolls dice prompt is a dice fulfillment step
//  and still asks.
//  Embedded macros call the global nixFast(options) (like nixRoll); module code imports withFastAttack.
// =====================================================================
import {MODULE_ID} from './constants.mjs';

export const SETTING = 'skipExtraAttackWindow';

export function registerFastAttackSetting() {
    game.settings.register(MODULE_ID, SETTING, {
        name: 'Skip the attack window on Nix Fix\'s extra attacks',
        hint: 'Attacks Nix Fix rolls itself (Eldritch Blast beams, Scorching Ray rays, Bloodrift, Illrigger features, ...) roll without dnd5e\'s attack configuration window, as before CAT 1.0.0. CAT\'s Manual Rolls dice prompt still asks.',
        scope: 'world', config: true, type: Boolean, default: true
    });
}

const enabled = () => {
    try { return game.settings.get(MODULE_ID, SETTING) !== false; } catch { return true; }
};

// CAT roll options ({options: {workflowOptions}}) with autoFastAttack: true added, unless the setting is off or
// the caller set it. Returns a copy; never changes the caller's object.
export function withFastAttack(o, on = enabled()) {
    if (!on || o?.options?.workflowOptions?.autoFastAttack !== undefined) return o;
    const out = {...(o ?? {})};
    out.options = {...(out.options ?? {})};
    out.options.workflowOptions = {...(out.options.workflowOptions ?? {}), autoFastAttack: true};
    return out;
}

// CAT's workflowUtils.specialItemUse (0.1.11 / 1.0.0: a weapon attack as a Special action, granted by a feature)
// builds its own roll options, so it can't take autoFastAttack. Same steps, with the option, when the setting is on.
export async function specialItemUse(u, item, targets, sourceFeature, {activity, consumeResources = false, spellSlot = true, scaling} = {}) {
    if (!enabled()) return u.workflowUtils.specialItemUse(item, targets, sourceFeature, {activity, consumeResources, spellSlot, scaling});
    const changes = Object.keys(CONFIG.DND5E.activityTypes).map(type => ({key: 'activities[' + type + '].activation.type', type: 'override', value: 'special', priority: 20}));
    changes.push({key: 'system.activation.type', type: 'override', value: 'special', priority: 20});
    const effectData = u.documentUtils.getBaseEffectData(sourceFeature, {name: sourceFeature.name, img: u.constants.tempConditionIcon,
        origin: sourceFeature.uuid, changes, duration: {value: 1, units: 'seconds'}});
    const effect = await u.itemUtils.enchantItem(item, effectData);
    const options = withFastAttack({...(scaling !== undefined ? {config: {scaling}} : {}), consumeResources, spellSlot}, true);
    try {
        return activity ? await u.workflowUtils.syntheticActivityRoll(item.system.activities.get(activity.id), targets, options)
            : await u.workflowUtils.syntheticItemRoll(item, targets, options);
    } finally {
        if (effect) await u.documentUtils.deleteDocument(effect);
    }
}

// For embedded macros (global, like nixRoll).
export function registerFastAttackGlobal() {
    globalThis.nixFast = o => withFastAttack(o);
}
