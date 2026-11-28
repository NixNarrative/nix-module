// =====================================================================
//  Nix Fix roll tool (1.7.9): nixRoll / nixRolls
//  A plain `new Roll(formula).evaluate()` in our macros has no workflow / actor / hook context, so CAT 0.1.9's
//  Manual Rolls roll it digitally (roll-resolver.mjs #checkPreferences), or, with Prompt on No Data on, open the
//  window on whichever client ran the code. This tool asks the right person instead:
//   - CAT active, Manual Rolls on, and CAT's Inclusion covers the actor (same rules as CatRollResolver.shouldForce,
//     but judged for the actor's owner, not the client running the code):
//       answering user = an active non-GM owner (the one whose character it is first), else the active GM
//       (Midi's preferred GM when active), as CAT's queryUtils.firstOwner;
//       that user must be ticked in Manual Rolls Enabled For (cat.manualRollsUsers), else the roll is digital.
//       Me: CAT's own batch prompt here (CatRollResolver.fulfillBatch, prompt: true), as rollUtils.resolveManualRolls.
//       Someone else: their client shows CAT's prompt through CAT's own query (CONFIG.queries['cat.manualRoll']).
//       Closed / empty / timed out / offline / error: digital.
//   - CAT Manual Rolls on but not covered: digital (no window on the wrong client).
//   - CAT off or not in manual mode: plain roll.evaluate() (Foundry / ACDC manual dice unchanged). v13 always lands here.
//  nixRolls asks several rolls in one window. Runs on v13 and v14.
//  Reachable as game.modules.get('nix-module').api.nixRoll / nixRolls and as globalThis.nixRoll / nixRolls
//  (embedded macros).
// =====================================================================

export const QUERY_TIMEOUT = 300000;   // CAT's own manualRoll query uses 5 minutes

const catSetting = key => {
    try { return game.settings.get('cat', key); } catch { return undefined; }
};

/** CAT is active and its Manual Rolls are switched on. */
export function catManualOn() {
    return !!game.modules?.get?.('cat')?.active && !!catSetting('manualRollsEnabled');
}

/** CAT's Inclusion setting (CatRollResolver.shouldForce rules, without the local-user check). */
export function inclusionCovers(actor, inclusion = catSetting('manualRollsInclusion')) {
    switch (Number(inclusion)) {
        case 1: return true;
        case 2: return actor?.type === 'character';
        case 3: return actor?.prototypeToken?.actorLink === true;
        case 4: return actor?.prototypeToken?.actorLink === true && !!actor?.hasPlayerOwner;
        case 5: return !!actor?.hasPlayerOwner;
        default: return false;
    }
}

const userList = () => game.users?.contents ?? [...(game.users?.values?.() ?? [])];
const getUser = id => game.users?.get?.(id);

/** The GM queries go to: Midi's preferred GM when active, else the active GM (CAT queryUtils.gmID). */
export function gmUser() {
    let gm = game.users?.activeGM ?? null;
    let preferred = '';
    try { preferred = globalThis.MidiQOL?.configSettings?.()?.preferredGM ?? ''; } catch { /* no Midi */ }
    if (preferred) {
        const p = getUser(preferred);
        if (p?.active) gm = p;
    }
    return gm;
}

/** Who answers this actor's roll: an active non-GM owner (assigned character first), else the GM. */
export function answererFor(actor) {
    const base = actor?.actor ?? actor;
    if (base) {
        const ownership = base.ownership ?? {};
        const owners = Object.entries(ownership)
            .filter(([id, level]) => id !== 'default' && level === 3)
            .map(([id]) => getUser(id))
            .filter(u => u && !u.isGM && u.active);
        if (owners.length) return owners.find(u => u.character?.uuid && u.character.uuid === base.uuid) ?? owners[0];
    }
    return gmUser();
}

/** How this roll will be made: 'plain' | 'digital' | 'local' | 'remote' (+ the answering user). */
export function routeFor(actor) {
    if (!catManualOn()) return {mode: 'plain'};
    if (!inclusionCovers(actor)) return {mode: 'digital', why: 'inclusion'};
    const user = answererFor(actor);
    if (!user) return {mode: 'digital', why: 'nobody'};
    if (!(catSetting('manualRollsUsers') ?? []).includes(user.id)) return {mode: 'digital', why: 'not ticked', user};
    if (user.id === game.user?.id) return {mode: 'local', user};
    if (!user.active) return {mode: 'digital', why: 'offline', user};
    return {mode: 'remote', user};
}

const fulfillable = roll => Roll.defaultImplementation.identifyFulfillableTerms(roll.terms);
const hasDice = roll => fulfillable(roll).length > 0;
const escape = text => (globalThis.foundry?.utils?.escapeHTML ?? (s => String(s)))(String(text ?? ''));

function combine(rolls) {
    if (rolls.length === 1) return rolls[0];
    const {OperatorTerm} = foundry.dice.terms;
    const terms = [];
    for (const roll of rolls) {
        if (terms.length) terms.push(new OperatorTerm({operator: '+'}));
        terms.push(...roll.terms);
    }
    return Roll.defaultImplementation.fromTerms(terms, {...rolls[0].options});
}

async function withTimeout(promise, ms) {
    let timer;
    const late = new Promise(resolve => { timer = setTimeout(() => resolve(undefined), ms + 1000); });
    try { return await Promise.race([promise, late]); } finally { clearTimeout(timer); }
}

/** Ask another user through CAT's manualRoll query. Returns true when every die got a value. */
async function askRemote(rolls, label, actor, user, timeout) {
    const combined = combine(rolls);
    const terms = fulfillable(combined);
    if (!terms.length) return false;
    const data = {
        roll: combined.toJSON(),
        label: {label: escape(label), icon: null, sub: actor?.name ? escape(actor.name) : null},
        info: [], damage: false, id: foundry.utils.randomID(), user: user.name, userId: game.user.id, mode: 'player'
    };
    let values;
    try { values = await withTimeout(user.query('cat.manualRoll', data, {timeout}), timeout); }
    catch (err) { console.warn('Nix Fix | roll tool: ' + user.name + ' did not answer (' + (err?.message ?? err) + '), rolling digitally'); return false; }
    if (!Array.isArray(values) || !values.some(v => Array.isArray(v) && v.length)) return false;
    terms.forEach((term, i) => {
        term._id ??= foundry.utils.randomID();
        for (const result of values[i] ?? []) term.results.push({result, active: true});
    });
    return true;
}

/**
 * Several rolls answered in one window, by the owner of `actor`.
 * @param {Array<string|{formula: string, data?: object, flavor?: string, options?: object}>} specs
 * @param {object} [opts]
 * @param {Actor} [opts.actor] Whose roll this is (picks the answering user, and roll data by default).
 * @param {object} [opts.data] Roll data for every roll (default actor.getRollData()).
 * @param {string} [opts.label] Window heading, e.g. "Weal: 1d6".
 * @param {object} [opts.speaker] With toMessage: the chat speaker.
 * @param {boolean} [opts.toMessage] Post each roll to chat.
 * @param {number} [opts.timeout] Remote answer timeout (ms).
 * @returns {Promise<Roll[]>} Evaluated rolls, in order.
 */
export async function nixRolls(specs, {actor, data, label, speaker, toMessage = false, timeout = QUERY_TIMEOUT} = {}) {
    const base = actor?.actor ?? actor ?? null;
    let baseData = data;
    if (baseData === undefined) { try { baseData = base?.getRollData?.() ?? {}; } catch { baseData = {}; } }
    const rolls = specs.map(spec => {
        const s = typeof spec === 'string' ? {formula: spec} : spec;
        return new Roll(String(s.formula), s.data ?? baseData, {...(s.options ?? {}), ...(s.flavor ? {flavor: s.flavor} : {})});
    });
    const heading = label ?? specs.map(s => (typeof s === 'string' ? s : (s.flavor ? s.flavor + ': ' : '') + s.formula)).join(', ');
    const route = routeFor(base);
    const dice = route.mode === 'local' || route.mode === 'remote' ? rolls.filter(hasDice) : [];
    let manual = false;
    if (dice.length && route.mode === 'local') {
        const Resolver = CONFIG.Dice?.fulfillment?.methods?.cat?.resolver;
        if (Resolver?.fulfillBatch) {
            try { await Resolver.fulfillBatch(dice, heading, {prompt: true}); manual = true; }
            catch (err) { console.warn('Nix Fix | roll tool: CAT prompt failed, rolling digitally', err); }
        }
    } else if (dice.length && route.mode === 'remote') {
        manual = await askRemote(dice, heading, base, route.user, timeout);
    }
    for (const roll of rolls) {
        if (route.mode === 'plain') await roll.evaluate();
        else await roll.evaluate({allowInteractive: false});   // digital, or the dice already hold the typed values
    }
    for (const roll of rolls) if (roll.options) roll.options.nixRoll = {mode: route.mode, manual, user: route.user?.id ?? null};
    if (toMessage) {
        const sp = speaker ?? (base ? ChatMessage.getSpeaker({actor: base}) : undefined);
        for (const roll of rolls) await roll.toMessage({speaker: sp, flavor: roll.options.flavor ?? heading});
    }
    return rolls;
}

/**
 * One roll, answered by the owner of `actor`.
 * @param {string} formula
 * @param {object} [opts] actor, data, flavor (also the window heading unless label is given), label, speaker, toMessage, timeout.
 * @returns {Promise<Roll>} The evaluated roll.
 */
export async function nixRoll(formula, {actor, data, flavor, label, speaker, toMessage = false, timeout} = {}) {
    const [roll] = await nixRolls([{formula, flavor}], {actor, data, speaker, toMessage, timeout,
        label: label ?? (flavor ? flavor + ': ' + formula : String(formula))});
    return roll;
}

/** Put the tool on the module API and on globalThis (embedded macros call nixRoll / nixRolls directly). */
export function registerRollTool(api) {
    if (api) Object.assign(api, {nixRoll, nixRolls, rollRoute: routeFor});
    globalThis.nixRoll = nixRoll;
    globalThis.nixRolls = nixRolls;
    return {nixRoll, nixRolls};
}
