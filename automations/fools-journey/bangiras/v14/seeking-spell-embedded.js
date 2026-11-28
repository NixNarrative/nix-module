// =====================================================================
//  SEEKING SPELL (2024): Chris's Premades 2 (CAT) Embedded Macro, Foundry v14
//  On: the "Metamagic: Seeking Spell" feature (the Nix Module writes it)
//  Event: roll   |   Pass: actorAttackRoll   |   Priority: 50
//  (CPR's own Seeking Spell automation on this feature must stay off.)
//
//  Automatic: he never clicks Seeking Spell. Whenever one of his spell attack
//  rolls misses every target, he's asked whether to spend 1 Sorcery Point to
//  reroll the d20. He must use the new roll. actorAttackRoll runs before Midi
//  decides hit or miss, so the new roll is what counts.
//
//  v14 changes from the v13 copy: CAT scope (document instead of
//  trigger.entity), queryUtils.firstOwner, documentUtils.update.
// =====================================================================
return await (async () => {
    const COST = 1;
    const seeking = document;                        // the Seeking Spell feature
    const me = workflow.actor;
    if (workflow.item?.type !== 'spell' || !workflow.attackRoll || !workflow.targets?.size) return;
 
    // Missed everything? (A natural 1 always misses; otherwise compare to AC.)
    const total = workflow.attackRoll.total;
    const natOne = workflow.attackRoll.dice?.[0]?.total === 1 || workflow.isFumble;
    const missedAll = Array.from(workflow.targets).every(t => {
        const ac = t.actor?.system.attributes.ac.value;
        return natOne || (ac !== undefined && total < ac);
    });
    if (!missedAll) return;
    // 1.7.9: once per attack. Setting the new roll runs this pass again; without this it offered a second reroll.
    if (workflow.nixSeekingSpell) return;
 
    const points = me.items.find(i => i.type === 'feat' && i.name.toLowerCase().trim() === 'sorcery points');
    if (!points || (points.system.uses?.value ?? 0) < COST) return;
 
    const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
    const reroll = await dialogUtils.confirm(seeking.name,
        'Your ' + workflow.item.name + ' attack (' + total + ') misses. Spend ' + COST + ' Sorcery Point to reroll the d20? '
        + '(' + points.system.uses.value + ' left. You must use the new roll.)', {userId});
    workflow.nixSeekingSpell = true;
    if (!reroll) return;
 
    await documentUtils.update(points, {'system.uses.spent': (points.system.uses.spent ?? 0) + COST});
    const old = workflow.attackRoll;
    // 1.7.9 (Nix 2026-11-28): reroll ONE d20 and put it in place of the attack's d20(s); the rest of the roll stays.
    // Rebuilding the roll from its formula re-applied advantage (manual dice asked for 4 d20s, the kept ones were
    // summed, 19 + 18 = 37, and Midi read the d20 total as a critical: doubled damage).
    const die = await nixRoll('1d20', {actor: me, label: 'Seeking Spell: 1d20'});
    const newRoll = Roll.fromData(foundry.utils.deepClone(old.toJSON()));
    const d20 = newRoll.dice.find(d => d.faces === 20);
    if (!d20) return;
    d20.number = 1;
    d20.modifiers = [];
    d20.results = [{result: die.total, active: true}];
    newRoll.options.advantageMode = CONFIG.Dice.D20Roll?.ADV_MODE?.NORMAL ?? 0;
    newRoll.options.advantage = false;
    newRoll.options.disadvantage = false;
    newRoll.data = old.data;  if (typeof newRoll.resetFormula === 'function') newRoll.resetFormula(); else newRoll._formula = Roll.getFormula(newRoll.terms);
    newRoll._total = newRoll._evaluateTotal();
    await workflow.setAttackRoll(newRoll);
 
    await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({actor: me}),
        content: '<b>' + seeking.name + ':</b> ' + me.name + ' spends ' + COST + ' Sorcery Point and rerolls the d20 (' + die.total + '): '
            + total + ' → <b>' + newRoll.total + '</b>.'
    });
})();
 