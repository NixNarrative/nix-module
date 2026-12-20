// =====================================================================
//  NIX FIX: no second dice window when Midi's save timeout runs out, 1.8.0, Foundry v13 + v14.
//
//  Midi QOL 14.7.1 (GMAction rollAbility, the save / check request it sends to the creature's owner) starts the
//  roll, and if "player save timeout" runs out before it's answered, calls the SAME roll again (same config,
//  dialog and message objects) with dialog.configure = false. The first roll is never cancelled: with manual
//  dice its dice window (CAT's "Roll!" / Foundry's RollResolver) stays open and the retry opens a second,
//  identical one. Midi then takes whichever answers first; the other still posts a chat card.
//  (Midi's own cleanup, _closePlayerRollDialogs, only closes dnd5e's RollConfigurationDialog.)
//  Here: dnd5e's rollSavingThrow / rollAbilityCheck / rollSkill / rollToolCheck / rollDeathSave are wrapped
//  (libWrapper WRAPPER, so outside Midi's and CAT's MIXED wrappers and seeing Midi's own objects). A call
//  with the very same config object as a roll still in progress, once that roll is past dnd5e's settings
//  window (dnd5e.postRollConfiguration; or it never had one), gets that roll's promise back instead of
//  rolling again. So: one dice window, one chat card, and Midi gets the answer typed into it.
//  If the timeout runs out while dnd5e's settings window is still open, Midi's normal behaviour is kept.
//  Not covered: Midi's chat-card save requests ("Chat Message" player saves), whose timeout rolls on another
//  client with a new config.
//  Setting: "Fix double manual roll prompts" (world, on by default).
//  API: game.modules.get('nix-module').api.rollDedupe
// =====================================================================
import {MODULE_ID, TITLE} from './constants.mjs';

export const METHODS = ['rollSavingThrow', 'rollAbilityCheck', 'rollSkill', 'rollToolCheck', 'rollDeathSave'];
export const TAG = 'nixRollId';
export const SETTING = 'fixDoubleRollPrompt';

// ---------------------------------------------------------------- pure core (tested)
export function createDeduper({enabled = () => true, log = () => {}, newId} = {}) {
    let n = 0;
    const id = newId ?? (() => 'nixroll' + (++n));
    const inFlight = new WeakMap();   // the caller's config object -> entry
    const byId = new Map();           // TAG value -> entry (dnd5e copies config before its hooks)

    function call(actor, method, wrapped, config, dialog, message) {
        if (!enabled() || !config || typeof config !== 'object') return wrapped(config, dialog, message);
        const prev = inFlight.get(config);
        if (prev && prev.actor === actor && prev.method === method && (prev.rolling || !prev.configure)) {
            prev.dupes++;
            log(prev);
            return prev.promise;
        }
        const entry = {id: id(), actor, method, configure: dialog?.configure !== false, rolling: false, dupes: 0, promise: null};
        config[TAG] = entry.id;
        inFlight.set(config, entry);
        byId.set(entry.id, entry);
        const done = () => {
            if (inFlight.get(config) === entry) inFlight.delete(config);
            byId.delete(entry.id);
        };
        let result;
        try { result = wrapped(config, dialog, message); } catch (err) { done(); throw err; }
        entry.promise = Promise.resolve(result).finally(done);
        return entry.promise;
    }
    // dnd5e.postRollConfiguration: the roll is past its settings window and on to the dice.
    function configured(rollConfig) {
        const e = byId.get(rollConfig?.[TAG]);
        if (e) e.rolling = true;
    }
    const pending = () => byId.size;
    return {call, configured, pending};
}

// ---------------------------------------------------------------- Foundry wiring
let deduper;
export function registerRollDedupeSetting() {
    game.settings.register(MODULE_ID, SETTING, {
        name: 'Fix double manual roll prompts',
        hint: "When Midi's player save timeout runs out while a dice window is still open, Midi asks for the same roll again and a second, identical window opens. With this on, the open window is kept and the second one never appears.",
        scope: 'world', config: true, type: Boolean, default: true
    });
}

export function registerRollDedupe() {
    if (deduper) return api();
    deduper = createDeduper({
        enabled: () => { try { return game.settings.get(MODULE_ID, SETTING) !== false; } catch { return true; } },
        log: e => console.log(TITLE + ' | ' + (e.actor?.name ?? '?') + ' ' + e.method
            + ': same roll asked again while its dice window is open (Midi timeout); kept the open window.')
    });
    Hooks.on('dnd5e.postRollConfiguration', (rolls, config) => deduper.configured(config));
    const proto = CONFIG.Actor.documentClass.prototype;
    for (const method of METHODS) {
        if (typeof proto[method] !== 'function') continue;
        const target = 'CONFIG.Actor.documentClass.prototype.' + method;
        // 1.8.1: a guard (Nine Lives, nix-items.mjs) runs around the deduplicated roll, so a Midi retry meets it once.
        const guarded = (actor, wrapped, config, dialog, message) => {
            const run = (c, d, m) => deduper.call(actor, method, wrapped, c, d, m);
            return guards[method] ? guards[method](actor, run, config, dialog, message) : run(config, dialog, message);
        };
        if (globalThis.libWrapper) {
            libWrapper.register(MODULE_ID, target, function (wrapped, config, dialog, message) {
                return guarded(this, wrapped, config, dialog, message);
            }, 'WRAPPER');
        } else {
            const original = proto[method];
            proto[method] = function (config, dialog, message) {
                return guarded(this, (c, d, m) => original.call(this, c, d, m), config, dialog, message);
            };
        }
    }
    return api();
}
const api = () => ({pending: () => deduper?.pending() ?? 0, METHODS, SETTING});
// 1.8.1: one guard per roll method: fn(actor, run, config, dialog, message); run() is the normal roll.
const guards = {};
export const setRollGuard = (method, fn) => { guards[method] = fn; };
