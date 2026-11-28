// =====================================================================
//  POLYMORPH, Foundry v14 copy (Nix Fix 1.7.9)
//  World installer: run by Nix Fix (or as a Script macro, as GM). Safe to re-run.
//  Nix 2026-11-28: Bangiras cast Polymorph on v14 and nothing happened (no creature list).
//  His D&D Beyond Polymorph has only a Save activity. dnd5e's SRD Polymorph (spells24) adds a
//  Transform activity (beasts, by CR, preset "polymorph"), which Midi QOL 14 runs: a compendium
//  list of beasts up to the target's CR / level, then dnd5e transforms the target.
//  This, on every Polymorph in the world:
//   - adds that Transform activity if the spell has none (Cordelia's / Tsuki's already do);
//   - makes it free (no second spell slot, no action): the cast already paid;
//   - wires the Save to trigger it on the targets that FAIL the save (Midi "triggered activity").
//  A willing ally: use the spell's Transform activity directly with the ally targeted.
//  True Polymorph is left alone.
// =====================================================================
const done = [], left = [];
const isPoly = i => i.type === 'spell' && /^polymorph$/i.test(i.name.trim());
const transformData = () => ({
    name: 'Transform',
    activation: {type: '', value: null, condition: '', override: true},
    consumption: {spellSlot: false, targets: [], scaling: {allowed: false}},
    duration: {units: 'inst', concentration: false, override: true},
    range: {units: 'self', override: false},
    target: {prompt: true, override: false, affects: {choice: false}},
    profiles: [{_id: foundry.utils.randomID(), name: 'Creature into Creature', cr: '', uuid: null, sizes: [], types: ['beast'],
        movement: [], level: {min: null, max: null}}],
    settings: null,
    transform: {customize: false, mode: 'cr', preset: 'polymorph', formless: false}
});
const handle = async (actor, where) => {
    for (const item of actor.items.filter(isPoly)) {
        const what = [];
        let tr = item.system.activities.contents.find(a => a.type === 'transform');
        if (!tr) {
            await item.createActivity('transform', transformData(), {renderSheet: false});
            tr = item.system.activities.contents.find(a => a.type === 'transform');
            what.push('Transform added (beasts by CR)');
        }
        if (!tr) { left.push(actor.name + where + ': could not add a Transform activity to ' + item.name + '.'); continue; }
        if (tr.consumption?.spellSlot || tr.activation?.type) {
            await tr.update({'consumption.spellSlot': false, activation: {type: '', value: null, condition: '', override: true}});
            what.push('Transform made free (no second slot / action)');
        }
        const save = item.system.activities.contents.find(a => a.type === 'save');
        if (!save) { left.push(actor.name + where + ': ' + item.name + ' has no Save activity; use its Transform activity directly.'); continue; }
        const mp = save.midiProperties ?? {};
        const other = mp.triggeredActivityId && !['none', tr.id].includes(mp.triggeredActivityId);
        if (other) { left.push(actor.name + where + ': ' + item.name + '\'s save already triggers another activity; left alone.'); continue; }
        if (mp.triggeredActivityId !== tr.id || mp.triggeredActivityTargets !== 'failedSaves' || mp.triggeredActivityConsume !== false) {
            await save.update({'midiProperties.triggeredActivityId': tr.id, 'midiProperties.triggeredActivityTargets': 'failedSaves',
                'midiProperties.triggeredActivityRollAs': 'self', 'midiProperties.triggeredActivityConsume': false});
            what.push('failed save opens the creature list');
        }
        done.push('<li><b>' + actor.name + where + '</b>: ' + (what.length ? what.join('; ') : 'already set') + '.</li>');
    }
};
for (const a of game.actors) await handle(a, '');
for (const s of game.scenes) for (const t of s.tokens) if (!t.actorLink && t.actor) await handle(t.actor, ' (token on ' + s.name + ')');
await ChatMessage.create({whisper: [game.user.id], content: '<b>Polymorph (v14)</b><ul>' + (done.join('') || '<li>No Polymorph spells found.</li>') + '</ul>'
    + (left.length ? '<p><b>Check:</b></p><ul>' + left.map(l => '<li>' + l + '</li>').join('') + '</ul>' : '')
    + '<p>Cast Polymorph with the target selected: a creature that fails the Wisdom save gets the list of beasts (up to its CR or level). '
    + 'A willing ally: target it and use the spell\'s <b>Transform</b> activity directly.</p>'});
