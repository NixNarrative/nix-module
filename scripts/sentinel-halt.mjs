// =====================================================================
//  NIX FIX: Sentinel "Halt" on Gambit's opportunity attacks, 1.8.0, Foundry v14 (Gambit's Premades 3).
//
//  Gambit's Premades 3 (3.0.8, opportunityAttack.js) stops the mover and sets its Speed to 0 only for the
//  LEGACY Sentinel item (gpsUuid f7c0b8c6-...). Quez, Nox, Dracula and Sydmore carry the 2024 Sentinel
//  (gpsUuid 35e47204-...), so a hit just let the creature keep walking.
//  Here: when someone with the 2024 Sentinel (or a feat named exactly "Sentinel") HITS with Gambit's
//  opportunity attack, the creature
//    - is stopped on the last spot of its path that was still inside the attacker's reach (Gambit's opportunity
//      attack zone for that attacker), instant, no animation (1.8.0 second pass, Nix 2026-11-30; was "back to
//      where the move started"), and
//    - gets "Sentinel: Halted" (Speed 0 until the end of the current turn).
//  How: Gambit pauses the mover's movement, then asks the attacker's player to roll through
//  game.gps.queryUser('remoteCompleteItemUse', ..., {isWeapon: true}); the answer carries checkHits.
//  That call runs on the client that moved the token (the only one allowed to stop the move), so the wrapper
//  sees the result there, stops the move (a stopped move can't be resumed, so Gambit's resume does nothing)
//  and puts the token on the last spot of its path inside the zone. The zone is the Region Gambit made for the
//  attacker (combatant flag gambits-premades.opportunityAttackRegion); without it, a circle of the attacker's
//  reach. Legacy Sentinel is left to Gambit.
//  API: game.modules.get('nix-module').api.sentinelHalt
// =====================================================================
import {TITLE} from './constants.mjs';

export const SENTINEL_2024 = '35e47204-cb58-405f-8231-2a945aa9a52d';
export const SENTINEL_LEGACY = 'f7c0b8c6-a36a-4f29-8adc-38ada0ac186c';
export const EFFECT_NAME = 'Sentinel: Halted';
const MOVES = ['walk', 'fly', 'swim', 'climb', 'burrow'];

// ---------------------------------------------------------------- pure helpers (tested)
const gpsOf = item => item?.flags?.['gambits-premades']?.gpsUuid;
// The 2024 Sentinel feat this actor has, or null. Legacy Sentinel is Gambit's job; "Sentinel Raven" is not Sentinel.
export function sentinelOf(actor) {
    const items = Array.from(actor?.items ?? []);
    if (items.some(i => gpsOf(i) === SENTINEL_LEGACY)) return null;
    return items.find(i => gpsOf(i) === SENTINEL_2024)
        ?? items.find(i => i.type === 'feat' && /^sentinel$/i.test(String(i.name ?? '').trim())) ?? null;
}
// Is this queryUser call Gambit's opportunity attack roll?
export const isOpportunityRoll = (name, data) => name === 'remoteCompleteItemUse' && !!data?.isWeapon && !!data?.actorUuid
    && Array.isArray(data?.options?.targetUuids) && data.options.targetUuids.length > 0;
// Where the current move started ({x, y, elevation}), or null.
export function startOf(movement) {
    const o = movement?.origin;
    if (!o || !Number.isFinite(Number(o.x)) || !Number.isFinite(Number(o.y))) return null;
    return {x: Number(o.x), y: Number(o.y), elevation: Number.isFinite(Number(o.elevation)) ? Number(o.elevation) : undefined};
}
// The path walked so far: where the move started, the waypoints passed, and where the token is now (top-left points).
export function walkedPath(movement, now) {
    const pts = [];
    const add = p => {
        if (!p || !Number.isFinite(Number(p.x)) || !Number.isFinite(Number(p.y))) return;
        const q = {x: Number(p.x), y: Number(p.y)};
        const last = pts.at(-1);
        if (!last || last.x !== q.x || last.y !== q.y) pts.push(q);
    };
    add(movement?.origin);
    for (const w of movement?.passed?.waypoints ?? []) add(w);
    add(now);
    return pts;
}
// Point in a flat [x0, y0, x1, y1, ...] polygon (even-odd rule).
export function inPolygon(points, x, y) {
    let inside = false;
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const xi = points[i], yi = points[i + 1], xj = points[j], yj = points[j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}
// The last spot along the path whose token centre is inside the zone. Walks each leg in small steps and snaps
// each step to the grid (snap), so the answer is a real square. null if no spot on the path was inside.
export function lastInside(path, {inside, snap = p => p, size = {w: 0, h: 0}, step = 10} = {}) {
    if (!path?.length || typeof inside !== 'function') return null;
    let best = null;
    const test = p => {
        const q = snap(p);
        if (inside({x: q.x + size.w / 2, y: q.y + size.h / 2})) best = {x: q.x, y: q.y};
    };
    test(path[0]);
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
        for (let k = 1; k <= n; k++) test({x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n});
    }
    return best;
}
export function haltEffect(feat) {
    return {
        name: EFFECT_NAME, img: feat?.img, origin: feat?.uuid, disabled: false, transfer: false,
        duration: {value: 1, units: 'rounds', expiry: 'turnEnd'},
        description: 'Hit by a Sentinel opportunity attack: Speed 0 for the rest of the current turn.',
        system: {changes: MOVES.map(k => ({key: 'system.attributes.movement.' + k, type: 'override', value: '0', priority: 60}))}
    };
}

// ---------------------------------------------------------------- canvas / documents
async function putBack(token, start) {
    if (!start) return false;
    if (token.x === start.x && token.y === start.y) return true;
    // 1.8.1: 'displace' is a teleport (Foundry 14), and CAT 0.1.12+ ends a grapple when either token teleports. A token
    // in a CAT grapple goes back with CAT's forced move instead: the grapple holds while the other creature is in reach.
    const action = globalThis.CONFIG?.Token?.movement?.actions?.catForce && Array.from(token.actor?.effects ?? []).some(e => e.flags?.cat?.grapple) ? 'catForce' : 'displace';
    const waypoint = {x: start.x, y: start.y, action, snapped: true};
    if (start.elevation !== undefined) waypoint.elevation = start.elevation;
    try {
        if (typeof token.move === 'function') return await token.move([waypoint], {method: 'api', autoRotate: false, showRuler: false,
            constrainOptions: {ignoreWalls: true, ignoreCost: true}, nixSentinelHalt: true});
    } catch (err) { console.warn(TITLE + ' | Sentinel: move back failed, using a plain update', err); }
    await token.update({x: start.x, y: start.y, ...(start.elevation !== undefined ? {elevation: start.elevation} : {})}, {animate: false, nixSentinelHalt: true});
    return true;
}

async function halt(actor, feat) {
    if (!actor) return;
    // Replace an earlier Halted (one per creature), so the duration restarts instead of stacking.
    const old = actor.effects.filter(e => e.name === EFFECT_NAME).map(e => e.id);
    const effects = [haltEffect(feat)];
    if (actor.isOwner) {
        if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
        await actor.createEmbeddedDocuments('ActiveEffect', effects);
    } else if (globalThis.MidiQOL?.socket) {
        if (old.length) await MidiQOL.socket().executeAsGM('removeEffects', {actorUuid: actor.uuid, effects: old});
        await MidiQOL.socket().executeAsGM('createEffects', {actorUuid: actor.uuid, effects});
    }
}

// The attacker's zone as a test on a canvas point: Gambit's Region shape, else a circle of reach.
function zoneOf(attacker, attackerToken) {
    const combatant = game.combat?.combatants?.find(c => c.actor?.uuid === attacker?.uuid || c.tokenId === attackerToken?.id);
    const regionUuid = combatant?.getFlag?.('gambits-premades', 'opportunityAttackRegion');
    const region = regionUuid ? fromUuidSync(regionUuid) : null;
    const shapes = (region?.shapes ?? []).filter(sh => Array.isArray(sh.points) && sh.points.length >= 6 && !sh.hole);
    if (shapes.length) return p => shapes.some(sh => inPolygon(sh.points, p.x, p.y));
    const t = attackerToken?.object ?? attackerToken;
    const c = t?.center;
    const grid = globalThis.canvas?.scene?.grid ?? globalThis.canvas?.grid;
    if (!c || !grid) return null;
    const reachFt = Number(region?.getFlag?.('gambits-premades', 'opportunityAttackRegionMaxRange')) || 7.5;
    const r = reachFt * grid.size / grid.distance;
    return p => Math.hypot(p.x - c.x, p.y - c.y) <= r;
}
function snapperFor(token) {
    if (typeof token.getSnappedPosition === 'function') return p => { const q = token.getSnappedPosition(p); return {x: q.x, y: q.y}; };
    return p => p;
}
function sizeOf(token) {
    const grid = globalThis.canvas?.scene?.grid ?? globalThis.canvas?.grid;
    const g = grid?.size ?? 100;
    return {w: Number(token.width ?? 1) * g, h: Number(token.height ?? 1) * g};
}

// After a hit: stop the move, put the token on the last spot of its path inside the attacker's reach, Speed 0.
export async function applyHalt(tokenUuid, attacker, feat, {zone, snap, size} = {}) {
    const token = fromUuidSync(tokenUuid);
    if (!token) return false;
    const movement = token.movement;
    const path = walkedPath(movement, {x: token.x, y: token.y});
    const mine = !movement?.user || movement.user.id === game.user.id || movement.user === game.user;
    let spot = null;
    if (mine) {
        try { token.stopMovement?.(); } catch (err) { console.warn(TITLE + ' | Sentinel: stopMovement', err); }
        const attackerToken = attacker?.getActiveTokens?.(false, true)?.[0] ?? null;
        const inside = zone ?? zoneOf(attacker, attackerToken);
        spot = inside ? lastInside(path, {inside, snap: snap ?? snapperFor(token), size: size ?? sizeOf(token)}) : null;
        // No zone, or no spot of the path inside it: fall back to where the move started.
        spot ??= startOf(movement);
        if (spot) {
            const o = startOf(movement);
            if (o?.elevation !== undefined && spot.elevation === undefined) spot.elevation = o.elevation;
            await putBack(token, spot);
        }
    }
    await halt(token.actor, feat);
    await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({actor: attacker}),
        content: '<b>' + feat.name + '</b>: ' + attacker.name + ' hits ' + token.name + ' with an opportunity attack. '
            + token.name + (mine && spot ? ' stops at the edge of ' + attacker.name + "'s reach and" : '') + ' has Speed 0 for the rest of this turn.'
    });
    return true;
}

// ---------------------------------------------------------------- register (v14 only)
export function registerSentinelHalt() {
    const gps = game.gps;
    if (!game.modules.get('gambits-premades')?.active || typeof gps?.queryUser !== 'function') return null;
    if (gps.queryUser.nixSentinelHalt) return {applyHalt, sentinelOf};
    const original = gps.queryUser;
    const wrapped = async function (name, userId, data) {
        const result = await original.call(this, name, userId, data);
        try {
            if (isOpportunityRoll(name, data) && result?.completed && result?.checkHits) {
                const attacker = fromUuidSync(data.actorUuid);
                const feat = sentinelOf(attacker);
                if (feat) await applyHalt(data.options.targetUuids[0], attacker, feat);
            }
        } catch (err) { console.error(TITLE + ' | Sentinel halt', err); }
        return result;
    };
    wrapped.nixSentinelHalt = true;
    gps.queryUser = wrapped;
    return {applyHalt, sentinelOf};
}
