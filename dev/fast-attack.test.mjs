// 1.8.1: autoFastAttack on Nix Fix's own attack rolls (scripts/fast-attack.mjs).
// usage: node dev/fast-attack.test.mjs
import assert from 'node:assert/strict';
const settings = {};
globalThis.game = {settings: {get: (m, k) => settings[m + '.' + k], register: (m, k, d) => { settings[m + '.' + k] = d.default; }}};
const F = await import('../scripts/fast-attack.mjs');
F.registerFastAttackSetting();
assert.equal(settings['nix-module.' + F.SETTING], true, 'on by default');

// set when on
const o = {options: {workflowOptions: {targetConfirmation: 'none'}}, config: {consume: false}};
const out = F.withFastAttack(o);
assert.equal(out.options.workflowOptions.autoFastAttack, true);
assert.equal(out.options.workflowOptions.targetConfirmation, 'none', 'other options kept');
assert.equal(out.config, o.config);
assert.equal(o.options.workflowOptions.autoFastAttack, undefined, 'caller\'s object not changed');
assert.equal(F.withFastAttack(undefined).options.workflowOptions.autoFastAttack, true);
assert.equal(F.withFastAttack({}).options.workflowOptions.autoFastAttack, true);
// left alone when the caller set it
const own = {options: {workflowOptions: {autoFastAttack: false}}};
assert.equal(F.withFastAttack(own), own);
assert.equal(F.withFastAttack(own).options.workflowOptions.autoFastAttack, false);
// absent when the setting is off
settings['nix-module.' + F.SETTING] = false;
const off = F.withFastAttack({options: {}});
assert.equal(off.options.workflowOptions, undefined);
assert.equal(F.withFastAttack({options: {}}, true).options.workflowOptions.autoFastAttack, true, 'explicit on');
// the global for embedded macros
F.registerFastAttackGlobal();
settings['nix-module.' + F.SETTING] = true;
assert.equal(globalThis.nixFast({}).options.workflowOptions.autoFastAttack, true);

console.log('fast-attack: all passed');
