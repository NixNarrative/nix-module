// 1.8.0: Acheron's Chain on v14 (Zadimus, Father Octavian): pull distance, size limit, grapple end.
// node dev/acherons-chain.test.mjs
import {chainFits, chainPullFeet, chainGrappleEnds, MACROS} from '../scripts/court/illrigger-features.mjs';
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.error('FAIL', m); } else console.log('ok', m); };
// Pull: up to 10 ft, stopping next to him, whole squares (CPR1: min(distance - 5, 10)).
ok(chainPullFeet(30) === 10, '30 ft away: pulled 10 ft');
ok(chainPullFeet(15) === 10, '15 ft away: pulled 10 ft (ends adjacent)');
ok(chainPullFeet(10) === 5, '10 ft away: pulled 5 ft (adjacent)');
ok(chainPullFeet(5) === 0, 'already adjacent: no pull');
ok(chainPullFeet(12.5) === 5, '12.5 ft (diagonal measure): whole square, 5 ft');
ok(chainPullFeet(NaN) === 0, 'unknown distance: no pull');
// Size: Large or smaller (dnd5e sizeNumeric lg = 3).
const sized = n => ({system: {traits: {sizeNumeric: n}}});
ok(chainFits(sized(2)), 'Medium fits');
ok(chainFits(sized(3)), 'Large fits');
ok(!chainFits(sized(4)), 'Huge does not');
ok(chainFits({system: {traits: {}}}), 'no size data: treated as Medium');
// Grapple ends at the end of HIS turn in a later round.
const f = {by: 'Actor.zad', round: 3};
ok(!chainGrappleEnds(f, {round: 3}, 'Actor.zad'), 'his own turn ends, same round: still grappled');
ok(chainGrappleEnds(f, {round: 4}, 'Actor.zad'), 'his next turn ends: grapple ends');
ok(!chainGrappleEnds(f, {round: 4}, 'Actor.other'), 'someone else\'s turn ends: still grappled');
ok(chainGrappleEnds({by: 'Actor.zad', round: null}, {round: 1}, 'Actor.zad'), 'applied out of combat: his first turn end clears it');
ok(!chainGrappleEnds(undefined, {round: 9}, 'Actor.zad'), 'no flag: untouched');
// Registered for the engine installer.
ok(MACROS.interdictBoonAcheronsChain?.roll?.[0]?.pass === 'activityRollFinished', 'macro registered at activityRollFinished');
if (fail) { console.error(fail + ' failed'); process.exit(1); }
console.log('all passed');
