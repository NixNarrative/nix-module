// =====================================================================
//  CHRIS'S PREMADES 1 CONDITIONS (Nix Fix, Foundry v14). Run as GM; safe to re-run.
//  1.8.0 (Nix 2026-12-01): Chris's Premades 1 items put their conditions on effects with a flag
//  (flags.chris-premades.conditions, e.g. Hold Person: ["paralyzed"]) and added them itself when the effect landed.
//  v14 has no Chris's Premades 1, so those effects apply with no condition: Father Octavian's Hold Person held
//  nobody (the repeat Wisdom save, Midi's OverTime, still ran). This copies each flagged condition into the
//  effect's own statuses (dnd5e / Foundry apply them natively), on every item of every actor in the world
//  (sidebar and unlinked tokens). Only real status ids (CONFIG.statusEffects) are added; "reaction" (Styx's
//  Apathy) is Nix Fix's own code and is skipped. Effects that already have the status are left alone.
// =====================================================================
const STANDARD = ['blinded', 'charmed', 'deafened', 'exhaustion', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'];
const known = new Set([...(CONFIG.statusEffects ?? []).map(s => s.id), ...Object.keys(CONFIG.DND5E?.conditionTypes ?? {}), ...STANDARD]);
const actors = new Map();
game.actors.forEach(a => actors.set(a.uuid, {actor: a, where: ''}));
for (const scene of game.scenes) for (const t of scene.tokens) if (!t.actorLink && t.actor) actors.set(t.actor.uuid, {actor: t.actor, where: ' (token in ' + scene.name + ')'});
const done = [], odd = [];
for (const {actor, where} of actors.values()) {
    for (const item of actor.items) {
        for (const e of item.effects) {
            const want = e.flags?.['chris-premades']?.conditions;
            if (!Array.isArray(want) || !want.length) continue;
            const have = new Set(e.statuses ?? []);
            const add = want.filter(c => known.has(c) && !have.has(c));
            const skip = want.filter(c => !known.has(c));
            if (skip.length) odd.push(actor.name + where + ': ' + item.name + ' > ' + e.name + ' (' + skip.join(', ') + ')');
            if (!add.length) continue;
            await e.update({statuses: Array.from(have).concat(add)});
            done.push(actor.name + where + ': ' + item.name + ' > ' + e.name + ' + ' + add.join(', '));
        }
    }
}
await ChatMessage.create({whisper: [game.user.id], content: '<b>Chris\'s Premades 1 conditions (v14)</b><br>'
    + (done.length ? 'Conditions added to these effects (they now apply them on v14):<br>' + done.join('<br>') : '<i>Nothing to add: every flagged effect already has its conditions.</i>')
    + (odd.length ? '<br><br>Not a status, left to the automation that handles it:<br>' + odd.join('<br>') : '')
    + '<br><br><i>Re-applying one of these items in the Medkit replaces it; run this again after.</i>'});
