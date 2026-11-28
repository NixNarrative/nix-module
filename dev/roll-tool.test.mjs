// 1.7.9: the Nix Fix roll tool (scripts/roll-tool.mjs): CAT Inclusion judged for the actor's owner, who answers
// (player owner, else GM), the remote query through CAT's manualRoll, every fallback to a digital roll, plain
// evaluate with CAT off, one window for nixRolls; and the bare-roll scan (dev/bare-roll.mjs) over scripts/.
// usage: node dev/roll-tool.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bareRolls} from './bare-roll.mjs';

// ---------------------------------------------------------------- mocks
class Die {
    constructor(number, faces) { this.number = number; this.faces = faces; this.results = []; }
    randomFace() { return 1; }                       // "digital" results are always 1 here; typed values are never 1
}
class Num { constructor(n) { this.number = n; } }
class Op { constructor({operator}) { this.operator = operator; } }
const parse = f => String(f).split('+').map(s => s.trim()).filter(Boolean).flatMap((p, i) => {
    const m = p.match(/^(\d*)d(\d+)$/);
    const t = m ? new Die(Number(m[1] || 1), Number(m[2])) : new Num(Number(p));
    return i ? [new Op({operator: '+'}), t] : [t];
});
class Roll {
    static defaultImplementation = Roll;
    static identifyFulfillableTerms(terms) { return terms.filter(t => t instanceof Die); }
    static fromTerms(terms, options) { const r = new Roll('', {}, options); r.terms = terms; r.formula = 'combined'; return r; }
    constructor(formula, data = {}, options = {}) { this.formula = formula; this.data = data; this.options = options; this.terms = parse(formula); }
    toJSON() { return {formula: this.formula, dice: this.terms.filter(t => t instanceof Die).map(d => d.number + 'd' + d.faces)}; }
    async evaluate(opts) {
        this.evalOpts = opts;
        let total = 0;
        for (const t of this.terms) {
            if (t instanceof Die) { while (t.results.length < t.number) t.results.push({result: t.randomFace(), active: true}); total += t.results.reduce((s, r) => s + r.result, 0); }
            if (t instanceof Num) total += t.number;
        }
        this.total = total;
        return this;
    }
    async toMessage(d) { messages.push(d); }
}
let messages = [];
const batches = [];
const catResolver = {fulfillBatch: async (rolls, label, opts) => {
    batches.push({n: rolls.length, label, opts});
    for (const r of rolls) for (const d of Roll.identifyFulfillableTerms(r.terms)) for (let i = 0; i < d.number; i++) d.results.push({result: 5, active: true});
}};
globalThis.Roll = Roll;
globalThis.foundry = {utils: {randomID: () => 'rid' + Math.random().toString(36).slice(2, 8), escapeHTML: s => String(s).replace(/</g, '&lt;')},
    dice: {terms: {OperatorTerm: Op}}};
globalThis.CONFIG = {Dice: {fulfillment: {methods: {cat: {resolver: catResolver}}}}};
globalThis.ChatMessage = {getSpeaker: ({actor}) => ({alias: actor?.name})};

const queries = [];
let answer = async () => [];
const mkUser = (id, name, {isGM = false, active = true, character = null} = {}) => ({id, name, isGM, active, character,
    query: async (q, data, opts) => { queries.push({to: id, q, data, opts}); return answer(q, data, opts); }});
const users = new Map();
const setUsers = list => { users.clear(); for (const u of list) users.set(u.id, u); };
const cat = {manualRollsEnabled: true, manualRollsInclusion: 1, manualRollsUsers: []};
let catActive = true;
globalThis.game = {
    user: null,
    users: {get: id => users.get(id), get contents() { return [...users.values()]; }, get activeGM() { return [...users.values()].find(u => u.isGM && u.active) ?? null; }},
    modules: {get: id => (id === 'cat' ? {active: catActive} : undefined)},
    settings: {get: (scope, key) => { if (scope !== 'cat') throw new Error('no ' + scope); return cat[key]; }}
};
const T = await import('../scripts/roll-tool.mjs');

const gm = mkUser('gm', 'Nix', {isGM: true});
const gm2 = mkUser('gm2', 'Co-GM', {isGM: true});
const ana = mkUser('ana', 'Ana');
const ben = mkUser('ben', 'Ben');
const actor = (name, {type = 'character', owners = {}, link = true, playerOwned = true} = {}) =>
    ({name, uuid: 'Actor.' + name, type, ownership: {default: 0, ...owners}, prototypeToken: {actorLink: link}, hasPlayerOwner: playerOwned, getRollData: () => ({prof: 3})});
const reset = () => { queries.length = 0; batches.length = 0; messages = []; answer = async () => []; catActive = true;
    Object.assign(cat, {manualRollsEnabled: true, manualRollsInclusion: 1, manualRollsUsers: []}); globalThis.MidiQOL = undefined; };
const digital = r => r.evalOpts?.allowInteractive === false && r.terms.filter(t => t instanceof Die).every(d => d.results.every(x => x.result === 1));

// ---------------------------------------------------------------- inclusion (CatRollResolver.shouldForce rules)
const pc = actor('Akira', {owners: {ana: 3}});
const npcLinked = actor('Valintina', {type: 'npc', link: true, playerOwned: false});
const npcUnlinked = actor('Thrall', {type: 'npc', link: false, playerOwned: false});
const familiar = actor('Owl', {type: 'npc', link: false, owners: {ana: 3}});
assert.equal(T.inclusionCovers(pc, 0), false, '0 = none');
for (const a of [pc, npcLinked, npcUnlinked, familiar]) assert.equal(T.inclusionCovers(a, 1), true, '1 = all: ' + a.name);
assert.deepEqual([pc, npcLinked, npcUnlinked, familiar].map(a => T.inclusionCovers(a, 2)), [true, false, false, false], '2 = characters');
assert.deepEqual([pc, npcLinked, npcUnlinked, familiar].map(a => T.inclusionCovers(a, 3)), [true, true, false, false], '3 = linked');
assert.deepEqual([pc, npcLinked, npcUnlinked, familiar].map(a => T.inclusionCovers(a, 4)), [true, false, false, false], '4 = linked + player-owned');
assert.deepEqual([pc, npcLinked, npcUnlinked, familiar].map(a => T.inclusionCovers(a, 5)), [true, false, false, true], '5 = player-owned');
assert.equal(T.inclusionCovers(null, 2), false, 'no actor');

// ---------------------------------------------------------------- answering user
setUsers([gm, gm2, ana, ben]);
game.user = gm;
assert.equal(T.answererFor(pc), ana, 'player owner answers');
ana.character = null; ben.character = {uuid: 'Actor.Akira'};
assert.equal(T.answererFor(actor('Akira', {owners: {ana: 3, ben: 3}})), ben, 'the player whose character it is first');
ben.character = null;
assert.equal(T.answererFor(actor('Shared', {owners: {ana: 3, ben: 3}})), ana, 'else the first active player owner');
assert.equal(T.answererFor(actor('Observer', {owners: {ana: 2}})), gm, 'observer is not an owner: GM');
assert.equal(T.answererFor(npcLinked), gm, 'NPC: the active GM');
ana.active = false;
assert.equal(T.answererFor(pc), gm, 'player offline: GM answers');
ana.active = true;
assert.equal(T.answererFor(actor('GMowned', {owners: {gm: 3}})), gm, 'a GM owner is not a player owner');
globalThis.MidiQOL = {configSettings: () => ({preferredGM: 'gm2'})};
assert.equal(T.answererFor(npcLinked), gm2, 'Midi preferred GM when active');
gm2.active = false;
assert.equal(T.answererFor(npcLinked), gm, 'preferred GM offline: active GM');
gm2.active = true; globalThis.MidiQOL = undefined;

// ---------------------------------------------------------------- CAT off / manual off: plain evaluate
reset();
catActive = false;
let r = await T.nixRoll('1d6', {actor: pc, label: 'Weal: 1d6'});
assert.equal(r.evalOpts, undefined, 'CAT inactive: plain roll.evaluate()');
assert.equal(queries.length + batches.length, 0);
reset();
cat.manualRollsEnabled = false;
r = await T.nixRoll('1d6', {actor: pc});
assert.equal(r.evalOpts, undefined, 'CAT Manual Rolls off: plain evaluate');
assert.equal(T.routeFor(pc).mode, 'plain');

// ---------------------------------------------------------------- inclusion judged for the owner, not this client
reset();
game.user = gm;
cat.manualRollsUsers = ['ana'];                    // the GM running the code is NOT ticked; Ana (owner) is
answer = async () => [[4]];
r = await T.nixRoll('1d6', {actor: pc, label: 'Combat Inspiration: 1d6'});
assert.equal(queries.length, 1, 'asked the owner even though this client is not ticked');
assert.equal(queries[0].to, 'ana');
assert.equal(r.total, 4, 'typed value used');
assert.equal(r.evalOpts.allowInteractive, false);
assert.equal(r.options.nixRoll.manual, true);
const q = queries[0];
assert.equal(q.q, 'cat.manualRoll');
assert.equal(q.data.user, 'Ana'); assert.equal(q.data.userId, 'gm'); assert.equal(q.data.mode, 'player'); assert.equal(q.data.damage, false);
assert.deepEqual(q.data.info, []);
assert.equal(q.data.label.label, 'Combat Inspiration: 1d6'); assert.equal(q.data.label.sub, 'Akira');
assert.ok(q.data.id, 'query id');
assert.deepEqual(q.data.roll.dice, ['1d6']);
assert.equal(q.opts.timeout, T.QUERY_TIMEOUT);

reset();
cat.manualRollsInclusion = 5; cat.manualRollsUsers = ['gm', 'ana'];
r = await T.nixRoll('1d20 + 5', {actor: npcLinked});
assert.ok(digital(r), 'Inclusion 5, GM NPC: digital');
assert.equal(queries.length + batches.length, 0, 'no window anywhere');
cat.manualRollsInclusion = 0;
assert.ok(digital(await T.nixRoll('1d6', {actor: pc})), 'Inclusion none: digital');
cat.manualRollsInclusion = 2;
assert.ok(digital(await T.nixRoll('1d6', {actor: null})), 'no actor, Inclusion 2: digital');

// ---------------------------------------------------------------- answerer not ticked: digital
reset();
cat.manualRollsUsers = ['gm'];                     // Ana answers for her character but is not ticked
r = await T.nixRoll('1d6', {actor: pc});
assert.ok(digital(r), 'answerer not in manualRollsUsers: digital');
assert.equal(queries.length, 0, 'not asked');
assert.equal(T.routeFor(pc).why, 'not ticked');

// ---------------------------------------------------------------- remote: closed / timeout / offline / error
reset();
cat.manualRollsUsers = ['ana'];
answer = async () => [];                            // closed the window (CAT returns [] when not submitted)
assert.ok(digital(await T.nixRoll('1d6', {actor: pc})), 'closed: digital');
answer = async () => [[]];
assert.ok(digital(await T.nixRoll('1d6', {actor: pc})), 'empty answer: digital');
answer = async () => { throw new Error('User ana is not active'); };
assert.ok(digital(await T.nixRoll('1d6', {actor: pc})), 'query error / offline: digital');
answer = () => new Promise(() => {});              // never answers
const t0 = Date.now();
assert.ok(digital(await T.nixRoll('1d6', {actor: pc, timeout: 50})), 'timeout: digital');
assert.ok(Date.now() - t0 < 3000, 'timeout guard fires');
answer = async () => undefined;
assert.ok(digital(await T.nixRoll('1d6', {actor: pc})), 'undefined answer: digital');
ana.active = false;                                 // owner offline: GM answers, GM not ticked
r = await T.nixRoll('1d6', {actor: pc});
assert.ok(digital(r), 'owner offline, GM not ticked: digital');
cat.manualRollsUsers = ['ana', 'gm'];
r = await T.nixRoll('1d6', {actor: pc});
assert.equal(batches.length, 1, 'owner offline: the GM (me) gets CAT\'s prompt locally');
ana.active = true;
setUsers([ana]);                                     // nobody GM, actor without owners
assert.equal(T.routeFor(npcLinked).why, 'nobody');
setUsers([gm, gm2, ana, ben]);

// ---------------------------------------------------------------- local: CAT's own batch prompt
reset();
game.user = ana;
cat.manualRollsUsers = ['ana'];
r = await T.nixRoll('2d20', {actor: pc, label: 'Portent: 2d20'});
assert.equal(batches.length, 1); assert.equal(batches[0].label, 'Portent: 2d20'); assert.deepEqual(batches[0].opts, {prompt: true});
assert.equal(queries.length, 0);
assert.equal(r.total, 10, 'both d20s typed (5 + 5)'); assert.equal(r.evalOpts.allowInteractive, false);
r = await T.nixRoll('1d4 + 3', {actor: pc, flavor: 'Uncanny Metabolism'});
assert.equal(batches.at(-1).label, 'Uncanny Metabolism: 1d4 + 3', 'flavor makes the label');
assert.equal(r.total, 8);
assert.deepEqual(r.data, {prof: 3}, 'roll data from the actor');

// ---------------------------------------------------------------- nixRolls: one window (Robe of Useful Items)
reset();
game.user = ana; cat.manualRollsUsers = ['ana'];
let rolls = await T.nixRolls([{formula: '1d100', flavor: 'Patch 1'}, {formula: '1d100', flavor: 'Patch 2'}, '1d100'], {actor: pc, label: 'Robe: 3 patches'});
assert.equal(batches.length, 1, 'one batch window'); assert.equal(batches[0].n, 3);
assert.deepEqual(rolls.map(x => x.total), [5, 5, 5]);
reset();
game.user = gm; cat.manualRollsUsers = ['ana'];
answer = async (n, data) => data.roll.dice.map((d, i) => [10 * (i + 1)]);
rolls = await T.nixRolls(['1d100', '1d100', '1d100'], {actor: pc, label: 'Robe: 3 patches'});
assert.equal(queries.length, 1, 'remote batch: one query');
assert.deepEqual(rolls.map(x => x.total), [10, 20, 30], 'answers go back to each roll in order');
reset();
game.user = ana; cat.manualRollsUsers = ['ana'];
rolls = await T.nixRolls(['5', '1d6'], {actor: pc});
assert.equal(batches[0].n, 1, 'rolls without dice stay out of the window');
assert.equal(rolls[0].total, 5);

// ---------------------------------------------------------------- toMessage + API registration
reset();
catActive = false;
await T.nixRoll('1d6', {actor: pc, flavor: 'Parrying Stance', toMessage: true});
assert.equal(messages.length, 1); assert.equal(messages[0].flavor, 'Parrying Stance'); assert.equal(messages[0].speaker.alias, 'Akira');
const api = {};
T.registerRollTool(api);
assert.equal(typeof api.nixRoll, 'function'); assert.equal(typeof api.nixRolls, 'function');
assert.equal(globalThis.nixRoll, T.nixRoll, 'global for embedded macros');

// ---------------------------------------------------------------- bare-roll scan
assert.equal(bareRolls("const r = await new Roll('1d6').evaluate();").length, 1);
assert.equal(bareRolls("const r = (await new Roll(n + 'd10').evaluate()).total;").length, 1);
assert.equal(bareRolls("await new Roll(formula, actor.getRollData()).evaluate()").length, 1);
assert.equal(bareRolls("await new Roll(String(dc - roll.total)).evaluate()").length, 0, 'fixed number');
assert.equal(bareRolls("await new Roll('5').evaluate()").length, 0);
assert.equal(bareRolls("await new Roll(7).evaluate()").length, 0);
assert.equal(bareRolls("(await new Roll(formula).evaluate({maximize: true})).total").length, 0, 'maximize check');
assert.equal(bareRolls("const r = new Roll('1d20 + 1d8'); rolls.push(r);").length, 0, 'not chained');
assert.equal(bareRolls("await nixRoll('1d6', {actor})").length, 0);
assert.equal(bareRolls("x;\nawait new Roll('1d' + (a > 1 ? 8 : 6)).evaluate();")[0].line, 2);
// Nothing bare left in the shared runtime (scripts/ runs on v14 too).
const root = fileURLToPath(new URL('../scripts/', import.meta.url));
const strip = c => String(c).replace(/(^|[^:\w'"`])\/\/[^\n]*/g, '$1');
const walk = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.mjs') ? [path.join(d, e.name)] : []);
const found = walk(root).flatMap(f => bareRolls(strip(fs.readFileSync(f, 'utf8'))).map(b => path.basename(f) + ':' + b.line + ' new Roll(' + b.formula + ')'));
assert.deepEqual(found, [], 'bare rolls in scripts/: ' + found.join('; '));

console.log('roll-tool.test: all passed');
