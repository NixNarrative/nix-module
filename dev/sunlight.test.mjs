// 1.7.7: Sunlight Sensitivity vs sunlight spells (scripts/sunlight.mjs): which spells make sunlight, the in-sunlight
// check, what the feature text covers, and the check effect's Midi flag.
// usage: node dev/sunlight.test.mjs
import assert from 'node:assert/strict';
globalThis.foundry = {utils: {deepClone: o => structuredClone(o), setProperty: () => {}, getProperty: () => undefined, expandObject: o => o}};
globalThis.CONST = {ACTIVE_EFFECT_MODES: {CUSTOM: 0, MULTIPLY: 1, ADD: 2, DOWNGRADE: 3, UPGRADE: 4, OVERRIDE: 5}};
globalThis.game = {user: {isGM: false, id: 'p1'}, users: {activeGM: null}, actors: {contents: []}};
globalThis.Hooks = {on: () => 1};
const S = await import('../scripts/sunlight.mjs');

// ---- which spells make sunlight
const spell = (name, desc, units = 'hour') => ({type: 'spell', name, system: {description: {value: desc}, duration: {units, value: 1}}});
assert.deepEqual(S.sunlightSpell(spell('Daylight', '')), {radius: 60, anchor: 'point', name: 'Daylight'});
assert.equal(S.sunlightSpell(spell('Dawn', '')).radius, 30);
assert.equal(S.sunlightSpell(spell('Sunbeam', '')).anchor, 'caster', 'Sunbeam: the mote of sunlight is on the caster');
assert.equal(S.sunlightSpell(spell('Sunburst', '')).instant, true, 'Sunburst lingers nowhere');
assert.equal(S.sunlightSpell(spell('Daylight (Shadow Fan)', '')).radius, 60, 'renamed copy still counts');
const homebrew = S.sunlightSpell(spell('Solar Lantern', '<p>A 20-foot radius of bright light. This light is sunlight.</p>', 'minute'));
assert.equal(homebrew.radius, 20); assert.equal(homebrew.instant, false);
assert.equal(S.sunlightSpell(spell('Flash', '<p>Brilliant sunlight flashes.</p>', 'inst')).instant, true);
assert.equal(S.sunlightSpell(spell('Light', '<p>Bright light in a 20-foot radius.</p>')), null);
assert.equal(S.sunlightSpell(spell('Ward', '<p>Creatures with Sunlight Sensitivity hate it.</p>')), null, 'mentioning the feature is not making sunlight');
assert.equal(S.sunlightSpell({type: 'feat', name: 'Daylight', system: {}}), null);

// ---- in sunlight (feet per pixel 0.05: 100 px = 5 ft)
const fpp = 0.05;
const daylight = {x: 1000, y: 1000, radiusFt: 60};          // 60 ft = 1200 px
assert.equal(S.inSunlight({x: 1000 + 1100, y: 1000}, [daylight], fpp), true, '55 ft from the centre: lit');
assert.equal(S.inSunlight({x: 1000 + 1200, y: 1000}, [daylight], fpp), true, 'exactly 60 ft: lit');
assert.equal(S.inSunlight({x: 1000 + 1300, y: 1000}, [daylight], fpp), false, '65 ft: not lit');
assert.equal(S.inSunlight({x: 0, y: 0}, [], fpp), false, 'no sunlight anywhere');
assert.equal(S.inSunlight({x: 5, y: 5}, [{test: p => p.x < 10}], fpp), true, 'a Region / template shape test');
assert.equal(S.inSunlight({x: 50, y: 5}, [daylight, {test: p => p.x < 10}], fpp), false);

// ---- feature text
const mk = text => ({items: [{name: 'Sunlight Sensitivity', uuid: 'I.ss', system: {description: {value: text}}}]});
let s = S.sensitivityOf(mk('<p>While in sunlight, the drow has disadvantage on attack rolls, as well as on Wisdom (Perception) checks that rely on sight.</p>'));
assert.equal(s.targetToo, false); assert.equal(s.allChecks, false);
s = S.sensitivityOf(mk('<p>While in sunlight, the drow has Disadvantage on ability checks and attack rolls.</p>'));
assert.equal(s.allChecks, true, '2024 text: every ability check');
s = S.sensitivityOf(mk('<p>Disadvantage on attack rolls while it, or the target of its attack, is in sunlight.</p>'));
assert.equal(s.targetToo, true, 'feature text names the target');
assert.equal(S.sensitivityOf({items: [{name: 'Pack Tactics', system: {}}]}), null);
assert.equal(S.checkEffect(S.sensitivityOf(mk('ability checks')), 'Daylight').changes[0].key, 'flags.midi-qol.disadvantage.check.all');
assert.equal(S.checkEffect(S.sensitivityOf(mk('Perception')), 'Daylight').changes[0].key, 'flags.midi-qol.disadvantage.skill.prc');


// 1.8.0: a token's position comes from its document (the move's end), not the animated placeable.
{
    const prev = globalThis.canvas;
    globalThis.canvas = {...(prev ?? {}), dimensions: {...(prev?.dimensions ?? {}), size: 100, distance: 5}, grid: {size: 100}};
    const walking = {center: {x: 50, y: 50}, document: {x: 1000, y: 2000, width: 1, height: 1}};
    assert.deepEqual(S.centerOf(walking), {x: 1050, y: 2050}, 'document position, not the animation');
    assert.deepEqual(S.centerOf({document: {x: 0, y: 0, width: 3, height: 3}}), {x: 150, y: 150}, 'Huge token centre');
    assert.deepEqual(S.centerOf({center: {x: 7, y: 8}}), {x: 7, y: 8}, 'no document: placeable centre');
    const src = [{x: 1050, y: 2050, radiusFt: 60}];
    assert.ok(S.tokenInSunlight(walking, src), 'a creature that walked in is in the light at once');
    globalThis.canvas = prev;
}

// 1.8.0: Region area from its shape data (v14), holes subtract.
{
    const circle = {shapes: [{type: 'circle', x: 1000, y: 1000, radius: 1200}]};
    assert.ok(S.regionContains(circle, {x: 1500, y: 1500}), 'inside the 60-ft circle');
    assert.ok(!S.regionContains(circle, {x: 2500, y: 2500}), 'outside the circle');
    const holed = {shapes: [{type: 'rectangle', x: 0, y: 0, width: 1000, height: 1000}, {type: 'circle', x: 500, y: 500, radius: 100, hole: true}]};
    assert.ok(S.regionContains(holed, {x: 100, y: 100}), 'in the rectangle');
    assert.ok(!S.regionContains(holed, {x: 500, y: 520}), 'in the hole');
    const poly = {shapes: [{type: 'polygon', points: [0, 0, 1000, 0, 1000, 1000, 0, 1000]}]};
    assert.ok(S.regionContains(poly, {x: 400, y: 600}) && !S.regionContains(poly, {x: 1400, y: 600}), 'polygon');
    assert.ok(S.regionContains({shapes: [{type: 'emanation', base: {x: 0, y: 0}, radius: 300}]}, {x: 100, y: 100}), 'emanation');
    assert.ok(S.regionContains({shapes: [{type: 'ellipse', x: 0, y: 0, radiusX: 300, radiusY: 100, rotation: 0}]}, {x: 250, y: 0}), 'ellipse');
    const unknown = {shapes: [{type: 'weird'}], testPoint: () => true};
    assert.ok(S.regionContains(unknown, {x: 0, y: 0}), 'unknown shape: Foundry testPoint fallback');
}
console.log('sunlight.test: all passed');
