// =====================================================================
//  SCORCHING RAY (Nix Fix, Foundry v14 / CAT). Run as GM; safe to re-run.
//  1.8.0 (Nix 2026-12-01, Father Octavian): the Chris's Premades 1 Scorching Ray (a "cast" utility activity whose
//  macro fires a hidden "Scorching Ray: Bolt" attack once per ray) only played its animation on v14: nothing runs
//  Chris's Premades 1's macro there, and Chris's Premades 2.1.11 has no Scorching Ray automation (only an animation).
//  This puts a Nix Fix macro on every such Scorching Ray in the world (roll / itemRollFinished / 10):
//  rays = 3 at 2nd level + 1 per slot level above; one target gets them all, several targets: assign them;
//  then one attack (with its 2d6 fire) per ray through the Bolt activity, in order, no slot spent, no target window.
//  A Scorching Ray with a single attack activity (dnd5e / D&D Beyond) is left alone and listed.
//  1.8.0 (Nix 2026-12-01): rays can always be split between creatures, like Eldritch Blast: with 0 or 1 creature
//  targeted, the assign window lists every creature in range (120 ft), the targeted one first. The ray animation
//  (JB2A, through Sequencer) plays per ray AFTER its attack, aimed off when the ray misses. Automated Animations is
//  switched off on this spell so it doesn't play its own animation once at cast.
//  1.8.0: each ray's workflow carries workflowOptions.cat.nixRay, so Counterspell doesn't ask again per ray;
//  a countered cast fires no rays.
// =====================================================================
const ENTRY = 'Nix Scorching Ray rays';

const rays = async () => {
    // SCORCHING RAY (Nix Fix, v14 / CAT). Cast with your target(s) selected.
    const spell = workflow.item;
    const caster = workflow.token;
    const acts = spell.system.activities?.contents ?? [];
    const bolt = acts.find(a => a.type === 'attack' && a.id !== workflow.activity?.id);
    if (!bolt || workflow.activity?.type === 'attack' || workflow.activity?.id === bolt.id) return;   // a ray's own workflow
    // 1.8.0: a countered (or otherwise cancelled) cast still reaches this pass in Midi 14.7 (cancelled -> RollFinished): no rays.
    if (workflow.nixCounterspelled || workflow.aborted || ['cancelled', 'aborted'].includes(workflow.outcome)) return;
    if (!caster) return;
    const picked = Array.from(workflow.targets ?? []).filter(t => t.actor && t !== caster);
    // Creatures in range (120 ft) the rays can be split between when fewer than two were targeted.
    const rangeFt = Number(spell.system.range?.value) || 120;
    const feet = t => {
        try { const d = MidiQOL?.computeDistance?.(caster, t); if (Number.isFinite(d) && d >= 0) return d; } catch {}
        const g = canvas.dimensions;
        return Math.hypot(t.center.x - caster.center.x, t.center.y - caster.center.y) / g.size * g.distance;
    };
    let targets = picked;
    if (picked.length < 2) {
        const near = canvas.tokens.placeables.filter(t => t !== caster && t.actor && !picked.includes(t) && t.visible
            && (t.actor.system.attributes?.hp?.value ?? 1) > 0 && feet(t) <= rangeFt + 0.5)
            .sort((a, b) => feet(a) - feet(b));
        targets = [...picked, ...near];
    }
    if (!targets.length) return ui.notifications.warn(spell.name + ': no creature in range.');
    let level = Number(workflowUtils.getCastLevel?.(workflow));
    if (!(level > 0)) level = Number(workflow.castData?.castLevel ?? spell.system.level ?? 2) || 2;
    const n = 3 + Math.max(0, level - 2);
    const plan = [];
    if (targets.length === 1) for (let i = 0; i < n; i++) plan.push(targets[0]);
    else {
        let left = n;
        while (left > 0) {
            const choice = await dialogUtils.selectTargetDialog(spell.name,
                'Assign ' + left + ' ray' + (left > 1 ? 's' : '') + ' to your targets.', targets.map(t => t.document),
                {type: 'selectAmount', skipDeadAndUnconscious: false, coverToken: caster.document, maxAmount: left});
            // CAT 0.1.9 returns {result, skip}; result = [{document, value}].
            const selection = choice?.result !== undefined ? choice.result : (Array.isArray(choice) ? choice[0] : null);
            if (!selection?.length) break;
            let given = 0;
            for (const s of selection) {
                const tok = s.document?.object ?? s.document ?? s.object;
                for (let j = 0; j < Number(s.value ?? 0) && given < left; j++) { plan.push(tok); given++; }
            }
            if (!given) break;
            left -= given;
        }
    }
    if (!plan.length) return;
    // The ray (JB2A via Sequencer), played after its attack: off to the side on a miss.
    const has = k => { try { return !!globalThis.Sequencer?.Database?.entryExists?.(k); } catch { return false; } };
    const rayFile = typeof Sequence === 'undefined' ? null
        : ['jb2a.scorching_ray.02.orange', 'jb2a.scorching_ray.01.orange', 'jb2a.scorching_ray.orange'].find(has);
    const sound = has('psfx.2nd-level-spells.scorching-ray.v1') ? 'psfx.2nd-level-spells.scorching-ray.v1' : null;
    const playRay = async (t, missed) => {
        if (!rayFile || !t?.document) return;
        try {
            const seq = new Sequence()
                .effect().file(rayFile).atLocation(caster).stretchTo(t, {randomOffset: 0.6}).randomizeMirrorY().missed(!!missed).zIndex(1);
            if (sound) seq.sound().file(sound);
            if (!missed && has('jb2a.particles.outward.orange.01.03'))
                seq.effect().delay(300).file('jb2a.particles.outward.orange.01.03').attachTo(t).scaleToObject(1.5).fadeIn(300).fadeOut(900).duration(2500);
            await seq.play();
            await new Promise(r => setTimeout(r, 700));
        } catch (e) { console.warn('Nix Fix | Scorching Ray animation', e); }
    };
    for (let i = 0; i < plan.length; i++) {
        const t = plan[i];
        // A creature already down: its remaining rays are lost only if there were other creatures to pick.
        if (!t?.actor || ((t.actor.system.attributes?.hp?.value ?? 1) <= 0 && targets.length > 1)) continue;
        const wf = await workflowUtils.syntheticActivityRoll(bolt, [t.document ?? t], nixFast({consumeResources: false, spellSlot: false,
            options: {workflowOptions: {targetConfirmation: 'none', cat: {nixRay: i}}}}));
        const hit = Array.from(wf?.hitTargets ?? []).some(h => (h.document ?? h)?.id === t.document?.id);
        await playRay(t, !hit);
    }
};

const MACRO = '// =====================================================================\n'
    + '//  SCORCHING RAY: one attack per ray (Nix Fix, Foundry v14 / CAT)\n'
    + '//  roll / itemRollFinished / 10. Written by install-scorching-ray.js (v14).\n'
    + '// =====================================================================\n'
    + 'return await (' + rays.toString() + ')();\n';

const actors = new Map();
game.actors.forEach(a => actors.set(a.uuid, {actor: a, where: 'sidebar'}));
for (const scene of game.scenes) for (const t of scene.tokens) if (!t.actorLink && t.actor) actors.set(t.actor.uuid, {actor: t.actor, where: 'token in ' + scene.name});
const done = [], skipped = [];
for (const {actor, where} of actors.values()) {
    for (const item of actor.items.filter(i => i.type === 'spell' && i.name.toLowerCase().trim() === 'scorching ray')) {
        const acts = item.system.activities?.contents ?? [];
        const bolts = acts.filter(a => a.type === 'attack');
        const cast = acts.find(a => a.type !== 'attack');
        if (!bolts.length || !cast) { skipped.push(actor.name + ' (' + where + ')'); continue; }
        const list = foundry.utils.deepClone(item.flags?.cat?.embeddedMacros ?? []).filter(m => m.name !== ENTRY);
        list.push({name: ENTRY, event: 'roll', pass: 'itemRollFinished', macros: [{priority: 10, macro: MACRO}]});
        const updates = {'flags.cat.embeddedMacros': list};
        // Chris's Premades 1 hid the Bolt with its own flag (ignored on v14): keep it off the sheet the CAT way.
        for (const b of bolts) updates['system.activities.' + b.id + '.flags.cat.hidden'] = true;
        // Our per-ray animation replaces Automated Animations' one-shot cast animation (harmless if it isn't installed).
        updates['flags.autoanimations.isEnabled'] = false;
        updates['flags.autoanimations.isCustomized'] = false;
        await item.update(updates);
        done.push(actor.name + ' (' + where + ')');
    }
}
await ChatMessage.create({whisper: [game.user.id], content: '<b>Scorching Ray (v14) installed on:</b><br>' + (done.join('<br>') || '<i>none</i>')
    + (skipped.length ? '<br><br><b>Skipped (one attack activity, no separate cast: the dnd5e / D&D Beyond version, roll each ray yourself):</b><br>' + skipped.join('<br>') : '')
    + '<br><br><i>Cast with your target(s) selected (or none): with one creature or none targeted, the window lists every creature in range so you can split the rays; each ray animates after its attack. 3 rays at 2nd level, +1 per level above. Re-applying Scorching Ray in the Medkit can remove this: run it again after.</i>'});
