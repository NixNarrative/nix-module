// =====================================================================
//  CHRIS'S PREMADES 1 CONDITIONS (Nix Fix, Foundry v14). Run as GM; safe to re-run.
//  1.8.0 (Nix 2026-12-01): Chris's Premades 1 items put their conditions on effects with a flag
//  (flags.chris-premades.conditions, e.g. Hold Person: ["paralyzed"]) and added them itself when the effect landed.
//  v14 has no Chris's Premades 1, so those effects apply with no condition: Father Octavian's Hold Person held
//  nobody (the repeat Wisdom save, Midi's OverTime, still ran). This copies each flagged condition into the
//  effect's own statuses (dnd5e / Foundry apply them natively), on every item of every actor in the world
//  (sidebar and unlinked tokens). Only real status ids (CONFIG.statusEffects) are added; "reaction" (Styx's
//  Apathy) is Nix Fix's own code and is skipped. Effects that already have the status are left alone.
//  1.8.1: CAT 0.1.14 stopped reading its own flags.cat.conditions too (commit "Replace CAT condition flags with
//  effect statuses"; CAT 1.0.0 effectUtils.getConditions reads only changes and statuses). Effects that still
//  carry it (Vina's Channel Divinity > Turned: frightened, incapacitated; Westly's Cunning Strike: poisoned)
//  apply no condition on CAT 0.1.14+. Both flags are copied now, on item effects and on effects already on actors.
// =====================================================================
const STANDARD = ['blinded', 'charmed', 'deafened', 'exhaustion', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'];
const known = new Set([...(CONFIG.statusEffects ?? []).map(s => s.id), ...Object.keys(CONFIG.DND5E?.conditionTypes ?? {}), ...STANDARD]);
const actors = new Map();
game.actors.forEach(a => actors.set(a.uuid, {actor: a, where: ''}));
for (const scene of game.scenes) for (const t of scene.tokens) if (!t.actorLink && t.actor) actors.set(t.actor.uuid, {actor: t.actor, where: ' (token in ' + scene.name + ')'});
const done = [], odd = [];
// Conditions an effect asks for through either flag (Chris's Premades 1, or CAT before 0.1.14).
const wanted = e => [...new Set([e.flags?.['chris-premades']?.conditions, e.flags?.cat?.conditions]
    .filter(Array.isArray).flat().filter(c => typeof c === 'string').map(c => c.toLowerCase()))];
const fix = async (e, label) => {
    const want = wanted(e);
    if (!want.length) return;
    const have = new Set(e.statuses ?? []);
    const add = want.filter(c => known.has(c) && !have.has(c));
    const skip = want.filter(c => !known.has(c));
    if (skip.length) odd.push(label + ' (' + skip.join(', ') + ')');
    if (!add.length) return;
    await e.update({statuses: Array.from(have).concat(add)});
    done.push(label + ' + ' + add.join(', '));
};
for (const {actor, where} of actors.values()) {
    for (const item of actor.items) for (const e of item.effects) await fix(e, actor.name + where + ': ' + item.name + ' > ' + e.name);
    for (const e of actor.effects) await fix(e, actor.name + where + ': ' + e.name + ' (on the actor)');
}
await ChatMessage.create({whisper: [game.user.id], content: '<b>Chris\'s Premades 1 / CAT conditions (v14)</b><br>'
    + (done.length ? 'Conditions added to these effects (they now apply them on v14):<br>' + done.join('<br>') : '<i>Nothing to add: every flagged effect already has its conditions.</i>')
    + (odd.length ? '<br><br>Not a status, left to the automation that handles it:<br>' + odd.join('<br>') : '')
    + '<br><br><i>Re-applying one of these items in the Medkit replaces it; run this again after.</i>'});
