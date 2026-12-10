// 1.8.0: a boon offered right after placing / moving seals costs no seal (Flash of Brimstone took 2 seals).
// node dev/boon-seal-cost.test.mjs
import {canUseExcept} from '../scripts/court/illrigger-features.mjs';
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.error('FAIL', m); } else console.log('ok', m); };
const mkItem = (id, value, max) => ({id, system: {uses: {value, max, spent: max - value}}});
const actorWith = items => ({items: {get: id => items.find(i => i.id === id)}});
function boon(seal, boons, extra = []) {
    const items = [seal, boons];
    const actor = actorWith(items);
    const item = {id: 'brim', system: {uses: {}, activities: null}};
    const act = {actor, item, uses: {}, consumption: {targets: [
        {type: 'itemUses', value: '1', target: seal.id}, {type: 'itemUses', value: '1', target: boons.id}, ...extra]}};
    const acts = [act];
    item.system.activities = {size: 1, some: f => acts.some(f)};
    return item;
}
{
    const seal = mkItem('seal', 0, 6), boons = mkItem('boons', 1, 1);
    const b = boon(seal, boons);
    ok(canUseExcept(b, seal), 'no seals left: still offered after placing (seal not counted)');
    ok(!canUseExcept(b, null), 'counting the seal: not usable with 0 seals');
}
{
    const seal = mkItem('seal', 5, 6), boons = mkItem('boons', 0, 1);
    ok(!canUseExcept(boon(seal, boons), seal), 'Interdict Boons used this turn: not offered');
}
{
    const seal = mkItem('seal', 5, 6), boons = mkItem('boons', 1, 1);
    ok(canUseExcept(boon(seal, boons), seal), 'seals and boon use left: offered');
}
if (fail) { console.error(fail + ' failed'); process.exit(1); }
console.log('all passed');
