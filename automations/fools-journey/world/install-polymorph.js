// =====================================================================
//  POLYMORPH, Foundry v13 (Nix Fix 1.7.9): report only.
//  The fix is for v14 (world/v14/install-polymorph.js): Midi QOL 14 runs dnd5e's Transform
//  activity off a failed save. Nix's v13 Polymorph already offers the creature list, so this
//  changes nothing; it lists each Polymorph and whether it has a Transform activity.
// =====================================================================
const rows = [];
for (const a of game.actors) for (const i of a.items.filter(i => i.type === 'spell' && /^polymorph$/i.test(i.name.trim()))) {
    const t = (i.system.activities?.contents ?? []).some(x => x.type === 'transform');
    rows.push('<li><b>' + a.name + '</b>: ' + (t ? 'has a Transform activity' : 'Save only') + '</li>');
}
await ChatMessage.create({whisper: [game.user.id], content: '<b>Polymorph (v13): nothing to change.</b> The Nix Fix Polymorph fix is for v14.<ul>'
    + (rows.join('') || '<li>No Polymorph spells found.</li>') + '</ul>'});
