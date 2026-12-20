// 1.8.0: Sentinel halt on Gambit's opportunity attacks (scripts/sentinel-halt.mjs).
// usage: node dev/sentinel-halt.test.mjs
import assert from 'node:assert/strict';
const chat = [];
globalThis.ChatMessage = {create: async d => chat.push(d), getSpeaker: () => ({})};
const me = {id: 'gm'};
globalThis.game = {user: me, modules: {get: () => ({active: true})}};
const docs = {};
globalThis.fromUuidSync = u => docs[u];
const H = await import('../scripts/sentinel-halt.mjs');

const feat = (name, gps) => ({name, type: 'feat', img: 'x.webp', uuid: 'Item.' + name, flags: gps ? {'gambits-premades': {gpsUuid: gps}} : {}});
// ---- who counts as Sentinel
assert.equal(H.sentinelOf({items: [feat('Sentinel', H.SENTINEL_2024)]})?.name, 'Sentinel', '2024 Sentinel (Quez, Nox)');
assert.equal(H.sentinelOf({items: [feat('Sentinel')]})?.name, 'Sentinel', 'plain feat named Sentinel');
assert.equal(H.sentinelOf({items: [feat('Sentinel Raven')]}), null, "Nethtari's Sentinel Raven is not Sentinel");
assert.equal(H.sentinelOf({items: [feat('Sentinel', H.SENTINEL_LEGACY)]}), null, 'legacy Sentinel is left to Gambit');
assert.equal(H.sentinelOf({items: []}), null);
assert.equal(H.sentinelOf(null), null);

// ---- which queryUser calls are opportunity attacks
const oa = {itemUuid: 'i', actorUuid: 'Actor.q', isWeapon: true, options: {targetUuids: ['Scene.s.Token.v']}};
assert.equal(H.isOpportunityRoll('remoteCompleteItemUse', oa), true);
assert.equal(H.isOpportunityRoll('remoteCompleteItemUse', {...oa, isWeapon: false}), false, 'Brace / other item uses');
assert.equal(H.isOpportunityRoll('process3rdPartyReactionDialog', oa), false);
assert.equal(H.isOpportunityRoll('remoteCompleteItemUse', {...oa, options: {targetUuids: []}}), false);

// ---- start of the move
assert.deepEqual(H.startOf({origin: {x: 100, y: 200, elevation: 0}}), {x: 100, y: 200, elevation: 0});
assert.deepEqual(H.startOf({origin: {x: 100, y: 200}}), {x: 100, y: 200, elevation: undefined});
assert.equal(H.startOf({}), null);
assert.equal(H.startOf(null), null);

// ---- Halted effect: Speed 0 on every movement type, ends at end of turn
const e = H.haltEffect(feat('Sentinel'));
assert.equal(e.name, 'Sentinel: Halted');
assert.equal(e.duration.expiry, 'turnEnd');
assert.deepEqual(e.system.changes.map(c => c.key.split('.').pop()), ['walk', 'fly', 'swim', 'climb', 'burrow']);
assert.ok(e.system.changes.every(c => c.type === 'override' && c.value === '0'));

// ---- path walked so far
assert.deepEqual(H.walkedPath({origin: {x: 0, y: 0}, passed: {waypoints: [{x: 0, y: 0}, {x: 0, y: -100}]}}, {x: 0, y: -200}),
    [{x: 0, y: 0}, {x: 0, y: -100}, {x: 0, y: -200}], 'origin, passed waypoints, now (duplicates dropped)');
assert.deepEqual(H.walkedPath(null, {x: 5, y: 5}), [{x: 5, y: 5}]);

// ---- polygon test
const square = [0, 0, 100, 0, 100, 100, 0, 100];
assert.equal(H.inPolygon(square, 50, 50), true);
assert.equal(H.inPolygon(square, 150, 50), false);

// ---- last spot inside the zone (100 px squares, 5 ft each; Quez's centre at 50,350; 5 ft reach zone = 7.5 ft = 150 px)
const grid = 100;
const snap = p => ({x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid});
const inside = p => Math.hypot(p.x - 50, p.y - 350) <= 150;
const size = {w: 100, h: 100};
// the video: starts right above Quez (0,200), walks straight up 3 squares
assert.deepEqual(H.lastInside([{x: 0, y: 200}, {x: 0, y: -100}], {inside, snap, size}), {x: 0, y: 200}, 'stays next to Quez');
// starts 2 squares away, walks in next to him, then away: stopped on the last square in reach
assert.deepEqual(H.lastInside([{x: 200, y: 400}, {x: 100, y: 400}, {x: 100, y: 100}], {inside, snap, size}), {x: 100, y: 200},
    'diagonal square still in reach, the one above it is not');
// 10 ft reach (Infernal Chain): zone 12.5 ft = 250 px
const inside10 = p => Math.hypot(p.x - 50, p.y - 350) <= 250;
assert.deepEqual(H.lastInside([{x: 0, y: 200}, {x: 0, y: -100}], {inside: inside10, snap, size}), {x: 0, y: 100}, '10 ft away');
assert.equal(H.lastInside([{x: 500, y: 0}, {x: 600, y: 0}], {inside, snap, size}), null, 'never in reach');

// ---- applyHalt: stops, puts it on the last square in reach, adds the effect
const calls = [];
const actor = {name: 'Vampire', uuid: 'Actor.v', isOwner: true, effects: [{id: 'old', name: 'Sentinel: Halted'}],
    deleteEmbeddedDocuments: async (t, ids) => calls.push(['delete', ids]), createEmbeddedDocuments: async (t, d) => calls.push(['create', d[0].name])};
const token = {name: 'Vampire', x: 0, y: -100, actor, movement: {user: me, origin: {x: 0, y: 200, elevation: 0}, passed: {waypoints: []}},
    stopMovement: () => calls.push(['stop']), move: async (w, o) => { calls.push(['move', w[0], o.constrainOptions.ignoreWalls]); return true; }};
docs['Scene.s.Token.v'] = token;
await H.applyHalt('Scene.s.Token.v', {name: 'Quez'}, feat('Sentinel', H.SENTINEL_2024), {zone: inside, snap, size});
assert.deepEqual(calls[0], ['stop']);
assert.deepEqual(calls[1], ['move', {x: 0, y: 200, action: 'displace', snapped: true, elevation: 0}, true]);
assert.deepEqual(calls[2], ['delete', ['old']], 'old Halted replaced, not stacked');
assert.deepEqual(calls[3], ['create', 'Sentinel: Halted']);
assert.match(chat[0].content, /stops at the edge of Quez's reach/);

// 10 ft reach: the square 10 ft away, not the start
calls.length = 0; chat.length = 0; actor.effects = [];
await H.applyHalt('Scene.s.Token.v', {name: 'Quez'}, feat('Sentinel'), {zone: inside10, snap, size});
assert.deepEqual(calls[1], ['move', {x: 0, y: 100, action: 'displace', snapped: true, elevation: 0}, true]);

// no zone found (no combat region, no canvas): back to where the move started
calls.length = 0; chat.length = 0; actor.effects = [];
await H.applyHalt('Scene.s.Token.v', {name: 'Quez'}, feat('Sentinel'));
assert.deepEqual(calls[1], ['move', {x: 0, y: 200, action: 'displace', snapped: true, elevation: 0}, true]);

// 1.8.1: in a CAT grapple (CAT 0.1.12+ ends grapples on a teleport): CAT's forced move, not 'displace'
calls.length = 0; chat.length = 0; actor.effects = [{id: 'g', name: 'Grappling', flags: {cat: {grapple: {tokenId: 'x', reach: 5}}}}];
globalThis.CONFIG = {...(globalThis.CONFIG ?? {}), Token: {movement: {actions: {catForce: {}, displace: {teleport: true}}}}};
await H.applyHalt('Scene.s.Token.v', {name: 'Quez'}, feat('Sentinel'));
assert.deepEqual(calls[1], ['move', {x: 0, y: 200, action: 'catForce', snapped: true, elevation: 0}, true]);

// someone else's move: can't stop it, still Speed 0
calls.length = 0; chat.length = 0;
token.movement = {user: {id: 'player'}, origin: {x: 1, y: 2}};
actor.effects = [];
await H.applyHalt('Scene.s.Token.v', {name: 'Quez'}, feat('Sentinel'));
assert.deepEqual(calls, [['create', 'Sentinel: Halted']]);
assert.doesNotMatch(chat[0].content, /stops at the edge/);

// ---- the queryUser wrapper
let answer = {completed: true, checkHits: true};
game.gps = {queryUser: async () => answer};
docs['Actor.q'] = {name: 'Quez', items: [feat('Sentinel', H.SENTINEL_2024)]};
token.movement = {user: me, origin: {x: 0, y: 200}};
H.registerSentinelHalt();
H.registerSentinelHalt();   // twice: wraps once
assert.equal(game.gps.queryUser.nixSentinelHalt, true);
calls.length = 0;
assert.equal(await game.gps.queryUser('remoteCompleteItemUse', 'u', oa), answer, 'Gambit still gets the roll result');
assert.ok(calls.some(c => c[0] === 'move'), 'hit: put back');
calls.length = 0; answer = {completed: true, checkHits: false};
await game.gps.queryUser('remoteCompleteItemUse', 'u', oa);
assert.equal(calls.length, 0, 'miss: nothing');
answer = {completed: true, checkHits: true}; docs['Actor.q'] = {name: 'Quez', items: []};
await game.gps.queryUser('remoteCompleteItemUse', 'u', oa);
assert.equal(calls.length, 0, 'no Sentinel: nothing');
console.log('sentinel-halt: all passed');
