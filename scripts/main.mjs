// =====================================================================
//  NIX FIX (module id: nix-module)
//  Nix's homebrew automations for The Fool's Journey, Journey to the East,
//  Espalian Escapades and the Court of Ravenloft, kept in one place:
//   - every table-tested installer and embedded macro ships in automations/
//   - the GM applies them from one window, per world, without selecting tokens
//   - when the module updates, the GM is told which automations changed
//   - health check, version check and world-settings sync across campaigns
//   - players' Smart Target / dice-mode choices kept on their user, not the browser
//
//  API: game.modules.get('nix-module').api
// =====================================================================
import {MODULE_ID, TITLE} from './constants.mjs';
import {CAMPAIGNS, CHARACTERS, ENTRIES, entriesFor} from './registry.mjs';
import {compatReport, detectEngine, generation} from './compat.mjs';
import {actorFor, bind, runEntry, statusOf} from './runner.mjs';
import {currentCampaign} from './campaign.mjs';
import {healthReport, showHealth, scanEmbedded} from './health.mjs';
import {checkSettings, exportSettings, fixSettings, importSettings, pickAndImport} from './world-settings.mjs';
import {NixPanel, applyAll} from './panel.mjs';
import {revertEntry, revertChain, undoIndex} from './undo.mjs';
import {registerPlayerSettings, restorePlayerSettings, playerSettingsReport, clearPlayerSettings} from './player-settings.mjs';
import {registerSidebarCollapse} from './sidebar-collapse.mjs';
import {registerIllrigger} from './court/illrigger.mjs';
import {registerBloodrift} from './court/bloodrift.mjs';
import {registerBoss} from './court/boss.mjs';
import {registerLieutenants} from './court/lieutenants.mjs';
import {registerPetraSpells} from './court/petra-spells.mjs';
import {registerStatBlock} from './court/statblock.mjs';
import {registerBrawl} from './court/brawl.mjs';
import {registerIllriggerSpells} from './court/illrigger-spells.mjs';
import {registerCourtExtras} from './court/court-extras.mjs';
import {registerJuggernaut} from './court/juggernaut.mjs';
import * as illriggerFeatures from './court/illrigger-features.mjs';
import {registerSunlight} from './sunlight.mjs';
import {registerDispelMagic} from './dispel-magic.mjs';
import {registerVampireWeakness} from './vampire-weakness.mjs';
import {registerRollTool} from './roll-tool.mjs';
import {registerTargetPreview} from './target-preview.mjs';
import {registerSentinelHalt} from './sentinel-halt.mjs';
import {registerRollDedupe, registerRollDedupeSetting, setRollGuard} from './roll-dedupe.mjs';
import {carriesNixCode, protectItems, protectWorld} from './protect-items.mjs';
import {registerFastAttackGlobal, registerFastAttackSetting, withFastAttack} from './fast-attack.mjs';
import * as nixItems from './nix-items.mjs';
import {registerCotrq} from './cotrq.mjs';
import {registerVestige, vestigeApi} from './cotrq-vestige.mjs';

// 1.7.9: nixRoll / nixRolls on globalThis from load, for embedded macros (the API copy is added at init).
registerRollTool();
// 1.8.1: nixFast(options) on globalThis for embedded macros (no dnd5e attack window on Nix Fix's extra attacks).
registerFastAttackGlobal();
 
let panel;
const open = () => (panel ??= new NixPanel()).render({force: true});
 
Hooks.once('init', () => {
    const s = (key, data) => game.settings.register(MODULE_ID, key, {config: false, ...data});
    s('campaign', {scope: 'world', type: String, default: 'auto'});
    s('bindings', {scope: 'world', type: Object, default: {}});
    s('applied', {scope: 'world', type: Object, default: {}});
    s('undo', {scope: 'world', type: Object, default: {}});
    s('lastCompatWarning', {scope: 'world', type: String, default: ''});
    // 1.8.0: no second dice window when Midi's save timeout runs out (scripts/roll-dedupe.mjs).
    try { registerRollDedupeSetting(); } catch (err) { console.error(TITLE + ' | roll dedupe setting', err); }
    // 1.8.1: Nix Fix's extra attacks skip dnd5e's attack window (scripts/fast-attack.mjs).
    try { registerFastAttackSetting(); } catch (err) { console.error(TITLE + ' | attack window setting', err); }
    game.settings.register(MODULE_ID, 'autoUpdate', {
        name: 'Apply automation updates on GM login',
        hint: 'When ' + TITLE + ' updates, automations that were already applied in this world are re-applied automatically the next time the GM logs in. New ones still wait for you.',
        scope: 'world', config: true, type: Boolean, default: false
    });
    registerPlayerSettings();
    registerSidebarCollapse();
    game.settings.registerMenu(MODULE_ID, 'panel', {
        name: TITLE, label: 'Open ' + TITLE, hint: 'Apply and update the campaign automations, health check, settings sync.',
        icon: 'fa-solid fa-hat-wizard', type: NixPanel, restricted: true
    });
 
    game.modules.get(MODULE_ID).api = {
        open, applyAll, runEntry, revertEntry, revertChain, undoIndex, statusOf, healthReport, showHealth, scanEmbedded,
        checkSettings, fixSettings, exportSettings, importSettings, pickAndImport,
        compatReport, detectEngine, currentCampaign, actorFor, bind,
        restorePlayerSettings, playerSettingsReport, clearPlayerSettings,
        registry: {CAMPAIGNS, CHARACTERS, ENTRIES, entriesFor},
        // 1.8.1: flags.cat.ignoreItem on items carrying Nix Fix code (CAT Mass Apply skips them).
        protectItems: {carriesNixCode, protectItems, protectWorld},
        withFastAttack,
        // 1.8.1: homebrew item data + create / refresh helpers for the installers (scripts/nix-items.mjs).
        nixItems
    };
    registerRollTool(game.modules.get(MODULE_ID).api);
    // 1.8.0: target marker preview in CAT's target pickers (macros opt in with api.targetPreview.TAG).
    game.modules.get(MODULE_ID).api.targetPreview = registerTargetPreview();
    // 1.8.1: Nethtari (CotRQ): spell points, Knowledge of Past Lives, Vestige Companion (v14). At init: her slot rows are
    // prepared before ready. Everything keys off items her CotRQ installer marked.
    if (generation() >= 14) {
        try {
            game.modules.get(MODULE_ID).api.cotrq = registerCotrq();
            registerVestige();
            game.modules.get(MODULE_ID).api.cotrqVestige = vestigeApi();
        } catch (err) { console.error(TITLE + ' | CotRQ', err); }
    }
});
 
// A button in the Settings sidebar for the GM.
Hooks.on('renderSettings', (app, html) => {
    if (!game.user.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector('.nix-module-open')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nix-module-open';
    btn.innerHTML = '<i class="fa-solid fa-hat-wizard"></i> ' + TITLE;
    btn.addEventListener('click', ev => { ev.preventDefault(); open(); });
    const target = root.querySelector('section.settings, #settings-game, .settings') ?? root;
    target.append(btn);
});
 
// Every campaign (1.7.7): Sunlight Sensitivity vs sunlight spells, Nix Fix's Dispel Magic (2024 rules), and
// Vampire Weakness's turn damage (only on items its Court installer marked).
// Both need Midi; they run on v13 and v14.
Hooks.once('ready', () => {
    const api = game.modules.get(MODULE_ID).api;
    try { api.sunlight = registerSunlight(); } catch (err) { console.error(TITLE + ' | sunlight', err); }
    try { api.dispelMagic = registerDispelMagic(); } catch (err) { console.error(TITLE + ' | Dispel Magic', err); }
    try { api.vampireWeakness = registerVampireWeakness(); } catch (err) { console.error(TITLE + ' | Vampire Weakness', err); }
    // 1.8.0: 2024 Sentinel hits with Gambit's opportunity attack stop the mover and put it back (v14, Gambit 3).
    if (generation() >= 14) try { api.sentinelHalt = registerSentinelHalt(); } catch (err) { console.error(TITLE + ' | Sentinel halt', err); }
    // 1.8.0: Midi's save timeout re-asking the same roll no longer opens a second dice window (v13 + v14).
    try { api.rollDedupe = registerRollDedupe(); } catch (err) { console.error(TITLE + ' | roll dedupe', err); }
    // 1.8.1: Sun Stone Amulet, Hide of the Wild Guardian, PIB's Outfit (v14, dnd5e 6.1).
    if (generation() >= 14) try { api.items = nixItems.registerNixItems({rollGuard: setRollGuard}); } catch (err) { console.error(TITLE + ' | items', err); }
});

// Court of Ravenloft runtime (Illrigger engine, Bloodrift, Dracula's boss kit, lieutenants, Petra's spells,
// Make stat block). Each part acts only on actors and items its installer marked. The same files run on
// v13 (Chris's Premades 1) and v14 (CAT): engine.mjs routes the helpers (docs/V14-PORT-COURT.md).
Hooks.once('ready', () => {
    const engine = detectEngine().id;
    if (engine !== 'cpr1' && engine !== 'cat') return;
    const api = game.modules.get(MODULE_ID).api;
    api.illrigger = registerIllrigger();
    api.bloodrift = registerBloodrift();
    api.boss = registerBoss();
    api.court = Object.assign(registerLieutenants(), registerCourtExtras());
    api.petraSpells = registerPetraSpells();
    api.statBlock = registerStatBlock();
    api.brawl = registerBrawl();
    api.illriggerSpells = registerIllriggerSpells();
    api.juggernaut = registerJuggernaut();
});

// Court of Ravenloft on v14: Nix Fix's own Illrigger class features (Chris's Premades 2.1.10+ has its own; we keep ours), as CAT
// function macros (court/illrigger-features.mjs). catReady only fires where CAT is active (v14).
Hooks.once('catReady', () => {
    illriggerFeatures.registerIllriggerFeatures();
    game.modules.get(MODULE_ID).api.illriggerFeatures = illriggerFeatures;
});

Hooks.once('ready', async () => {
    if (!game.user.isGM) return;
    if (game.users.activeGM && game.users.activeGM.id !== game.user.id) return;   // one GM does the checks
 
    // 1. Engine / versions.
    const engine = detectEngine();
    if (!engine.ok) ui.notifications.error(TITLE + ': ' + engine.why, {permanent: true});
    const warn = compatReport().filter(c => c.status === 'warn' || c.status === 'error');
    const signature = warn.map(w => w.id + '@' + w.version).join(',');
    if (warn.length && signature !== game.settings.get(MODULE_ID, 'lastCompatWarning')) {
        await ChatMessage.create({whisper: [game.user.id], content: '<b>' + TITLE + ': versions outside what was tested</b><ul>'
            + warn.map(w => '<li>' + w.label + ' ' + (w.version ?? '(inactive)') + ': ' + w.note + '</li>').join('')
            + '</ul>Run <b>Health check</b> in the ' + TITLE + ' window.'});
        await game.settings.set(MODULE_ID, 'lastCompatWarning', signature);
    }
    if (!engine.ok) return;
 
    // 2. Automations that changed since they were applied here.
    const campaign = currentCampaign();
    if (!campaign) return;
    const outdated = [], never = [];
    for (const e of entriesFor(campaign).filter(e => !e.manual)) {
        const s = await statusOf(e);
        if (s.state === 'outdated') outdated.push(e);
        else if (s.state === 'never') never.push(e);
    }
    if (outdated.length && game.settings.get(MODULE_ID, 'autoUpdate')) {
        await applyAll({confirm: false, onlyOutdated: true});
    } else if (outdated.length || never.length) {
        ui.notifications.info(TITLE + ': ' + [outdated.length && outdated.length + ' automation update(s)', never.length && never.length + ' not applied yet']
            .filter(Boolean).join(', ') + ' for ' + CAMPAIGNS[campaign] + '. Open Game Settings > ' + TITLE + '.', {permanent: true});
    }
    console.log(TITLE + ' | ready on Foundry v' + generation() + ', engine ' + engine.id);
});
 