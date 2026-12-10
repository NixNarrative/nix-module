// =====================================================================
//  SHADOWFELL SHARD: Chris's Premades 2 (CAT) Embedded Macro, Foundry v14
//  On: the Shadowfell Shard ITEM (Bangiras fixes and the Nix Module write it)
//  Event: roll   |   Pass: actorRollFinished   |   Priority: 50
//  CAT runs actor* passes from every item on the actor, so this also runs when
//  the shard itself is used (CAT 0.1.9 lib/event.mjs getActorTriggers).
//
//  1.8.0 (Nix 2026-11-29): the shard is off until he clicks it.
//  1. He uses the shard (equipped, attuned, a use left): it turns on, a
//     "Shadowfell Shard: On" effect with a token icon. No uses left: it says so
//     and stays off. Using it while it's on turns it off again.
//  2. While it's on, using a Metamagic option primes it; when the spell resolves
//     he picks one creature the spell targeted (target marker on the picked row)
//     and an ability. Cursing spends one use and turns the shard off. "No curse"
//     keeps it on for the next Metamagic spell. While it's off, Metamagic asks nothing.
//  3. The curse: disadvantage on the creature's next ability check (skills
//     included) and its next saving throw with that ability (see CURSE_ENDS).
//  The item's uses stay as they are (proficiency bonus, recovering at dusk).
// =====================================================================
return await (async () => {
    const METAMAGIC_NAMES = ['careful spell', 'distant spell', 'empowered spell', 'extended spell',
        'heightened spell', 'quickened spell', 'seeking spell', 'subtle spell', 'transmuted spell', 'twinned spell'];
    const REQUIRE_EQUIPPED = true;
    const REQUIRE_ATTUNED = true;
    //   'first' = the curse ends after the creature's next roll with that ability (save OR check)
    //   'both'  = it lasts until it has hit one save AND one check with that ability
    const CURSE_ENDS = 'first';
    const ON_IDENTIFIER = 'shadowfellShardOn';
    const PRIMED_IDENTIFIER = 'shadowfellShardPrimed';
    const CURSE_IDENTIFIER = 'shadowfellShardCurse';

    const shard = document;
    const me = workflow.actor;
    const title = shard.name;
    const getEffect = (a, id) => (actorUtils.getEffectByIdentifier ?? documentUtils.getEffectByIdentifier)(a, id);
    const preview = game.modules.get('nix-module')?.api?.targetPreview?.TAG ?? '';

    const isMetamagic = (it) => it?.type === 'feat' && (
        it.system.type?.subtype === 'metamagic'
        || METAMAGIC_NAMES.includes(it.name.toLowerCase().replace(/^metamagic\s*[:\-–]\s*/, '').trim()));
    const worn = () => (!REQUIRE_EQUIPPED || shard.system.equipped)
        && (!REQUIRE_ATTUNED || !shard.system.attunement || shard.system.attuned);
    const usesLeft = () => !shard.system.uses?.max || (shard.system.uses.value ?? 0) > 0;

    // ---- Step 1: the shard itself was used -> on (or off again) -----------------
    if (workflow.item?.id === shard.id) {
        const on = getEffect(me, ON_IDENTIFIER);
        if (on) {
            await documentUtils.deleteDocument(on);
            const primedNow = getEffect(me, PRIMED_IDENTIFIER);
            if (primedNow) await documentUtils.deleteDocument(primedNow);
            ui.notifications.info(title + ' is off.');
            return;
        }
        if (!worn()) { ui.notifications.warn(title + ' has to be equipped and attuned to use it.'); return; }
        if (!usesLeft()) { ui.notifications.warn(title + ' has no uses left (they come back at dusk). It stays off.'); return; }
        await effectUtils.createEffects(me, [{
            name: title + ': On',
            img: shard.img,
            origin: shard.uuid,
            showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2,
            description: 'His next Metamagic spell can curse one creature it targeted (one use of the shard). Use the shard again to turn it off.',
            flags: {cat: {identifier: ON_IDENTIFIER}}
        }]);
        await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: me}),
            content: '<b>' + title + ':</b> the shard stirs. His next Metamagic spell can carry its curse ('
                + (shard.system.uses?.max ? shard.system.uses.value + '/' + shard.system.uses.max + ' uses left' : 'no use limit') + ').'});
        return;
    }

    // ---- Step 2: a Metamagic option was used while on -> prime -------------------
    const on = getEffect(me, ON_IDENTIFIER);
    if (isMetamagic(workflow.item)) {
        if (!on || !worn() || !usesLeft()) return;
        if (getEffect(me, PRIMED_IDENTIFIER)) return;
        await effectUtils.createEffects(me, [{
            name: title + ': Primed',
            img: shard.img,
            origin: shard.uuid,
            duration: {value: 1, units: 'rounds'},
            showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON?.NEVER ?? 0,
            flags: {cat: {identifier: PRIMED_IDENTIFIER}}
        }]);
        return;
    }

    // ---- Step 3: a spell finished while primed -> offer the curse --------------
    if (workflow.item?.type !== 'spell') return;
    const primed = getEffect(me, PRIMED_IDENTIFIER);
    if (!primed) return;
    const targets = Array.from(workflow.targets ?? []).filter(t => t.actor && t.actor.uuid !== me.uuid);
    if (!targets.length) return;            // e.g. a self spell: stay primed for the real one
    await documentUtils.deleteDocument(primed);
    if (!on || !worn() || !usesLeft()) return;

    const userId = queryUtils.firstOwner(me, true) ?? game.user.id;
    let pick = targets[0].document;
    if (targets.length > 1) {
        const casterToken = workflow.token?.document;
        const chosen = await dialogUtils.selectTargetDialog(title,
            'As ' + workflow.item.name + ' fades, the Shadowfell lingers. Curse which creature it targeted?' + preview,
            targets.map(t => t.document), {skipDeadAndUnconscious: false, coverToken: casterToken, displayDistance: !!casterToken, userId});
        // CAT 0.1.9 returns {result, skip}; result is the TokenDocument.
        pick = chosen?.result !== undefined ? chosen.result : (chosen?.[0]?.document ?? chosen?.[0]);
        if (!pick) return;
    }
    const cursed = pick?.actor;
    if (!cursed) return;
    const abilityButtons = Object.entries(CONFIG.DND5E.abilities).map(([k, a]) => [a.label, k]);
    abilityButtons.push(['No curse', false]);
    const ability = await dialogUtils.buttonDialog(title,
        'Curse ' + pick.name + ': disadvantage on its next ability check and its next saving throw with which ability?',
        abilityButtons, {userId});
    if (!ability || !CONFIG.DND5E.abilities[ability]) return;

    if (shard.system.uses?.max) {
        await documentUtils.update(shard, {'system.uses.spent': (shard.system.uses.spent ?? 0) + 1});
    }
    const stillOn = getEffect(me, ON_IDENTIFIER);
    if (stillOn) await documentUtils.deleteDocument(stillOn);

    // ---- Step 4: the curse ------------------------------------------------------
    // CAT scope in the save/check/skill events: document = the curse effect,
    // actor = the roller, saveId / checkId / skillId, config, options.
    const onSituational = async () => {
        const c = document.flags.world?.shadowfellCurse;
        if (!c) return;
        const group = KIND === 'save' ? 'save' : 'check';
        if (c.used?.[group]) return;
        const ab = KIND === 'save' ? saveId
            : KIND === 'check' ? checkId
            : (config?.ability ?? actor.system.skills?.[skillId]?.ability);
        if (ab !== c.ability) return;
        options.disadvantage = true;
    };
    const onPost = async () => {
        const effect = document;
        const c = effect.flags.world?.shadowfellCurse;
        if (!c) return;
        const group = KIND === 'save' ? 'save' : 'check';
        if (c.used?.[group]) return;
        const ab = KIND === 'save' ? saveId
            : KIND === 'check' ? checkId
            : (config?.ability ?? actor.system.skills?.[skillId]?.ability);
        if (ab !== c.ability) return;
        const used = {...(c.used ?? {}), [group]: true};
        if (c.ends !== 'both' || (used.save && used.check)) {
            await documentUtils.deleteDocument(effect);
            await ChatMessage.create({
                speaker: ChatMessage.getSpeaker({actor}),
                content: '<b>Shadowfell Shard:</b> the curse on ' + actor.name + ' fades.'
            });
            return;
        }
        const left = used.save ? 'check' : 'save';
        await documentUtils.update(effect, {
            'flags.world.shadowfellCurse.used': used,
            name: effect.name.replace(/\s*\(.*\)\s*$/, '') + ' (' + c.label + ' ' + left + ' only)'
        });
    };
    const script = (kind, fn) => 'const KIND = ' + JSON.stringify(kind) + ';\nreturn await (' + fn.toString() + ')();';
    const curseMacros = ['save', 'check', 'skill'].flatMap(kind => [
        {name: 'Shadowfell Curse ' + kind, event: kind, pass: 'actorSituational', macros: [{priority: 50, macro: script(kind, onSituational)}]},
        {name: 'Shadowfell Curse ' + kind + ' end', event: kind, pass: 'actorPost', macros: [{priority: 50, macro: script(kind, onPost)}]}
    ]);

    const abilityLabel = CONFIG.DND5E.abilities[ability].label;
    const old = getEffect(cursed, CURSE_IDENTIFIER);
    if (old) await documentUtils.deleteDocument(old);
    await effectUtils.createEffects(cursed, [{
        name: title + ': Cursed (' + abilityLabel + ')',
        img: shard.img,
        origin: shard.uuid,
        description: 'Disadvantage on the next ' + abilityLabel + ' ability check and the next '
            + abilityLabel + ' saving throw.',
        flags: {
            world: {shadowfellCurse: {ability, label: abilityLabel, ends: CURSE_ENDS, used: {save: false, check: false}}},
            cat: {identifier: CURSE_IDENTIFIER, embeddedMacros: curseMacros}
        }
    }]);

    await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({actor: me}),
        content: '<b>' + title + ':</b> ' + pick.name + ' is cursed: disadvantage on its next '
            + abilityLabel + ' check and ' + abilityLabel + ' saving throw. The shard goes quiet ('
            + (shard.system.uses?.max ? (shard.system.uses.value ?? 0) + '/' + shard.system.uses.max + ' uses left' : 'no use limit') + ').'
    });
})();
