// 1.8.0: no second dice window when Midi's save timeout runs out (scripts/roll-dedupe.mjs).
// usage: node dev/roll-dedupe.test.mjs
import assert from 'node:assert/strict';
const D = await import('../scripts/roll-dedupe.mjs');

// A roll whose dice window stays open until answer() is called. windows counts dice windows opened.
function fakeRolls(dedupe) {
    let windows = 0, messages = 0;
    const open = [];
    function rollSavingThrow(config, dialog, message) {
        return dedupe.call(this, 'rollSavingThrow', async (c, d, m) => {
            if (d?.configure !== false) {
                const ok = await new Promise(r => open.push({kind: 'settings', r}));
                if (!ok) return null;   // settings window closed
            }
            dedupe.configured({...c});  // dnd5e copies config; the tag comes along
            windows++;
            const total = await new Promise(r => open.push({kind: 'dice', r}));
            messages++;
            return [{total}];
        }, config, dialog, message);
    }
    return {rollSavingThrow, open, get windows() { return windows; }, get messages() { return messages; }};
}
const tick = () => new Promise(r => setTimeout(r, 0));
const petra = {name: 'Petra'};

// ---- Midi rollAbility, fast-forwarded (the video): timeout re-asks the same objects -> no second window
{
    const dd = D.createDeduper();
    const f = fakeRolls(dd);
    const config = {ability: 'int', midiOptions: {workflowId: 'w'}}, dialog = {configure: false}, message = {create: true};
    let settled = 0, value;
    const settle = r => { settled++; if (settled === 1) value = r; };
    f.rollSavingThrow.call(petra, config, dialog, message).then(settle);
    await tick();
    assert.equal(f.windows, 1);
    // Midi's onTimeout: dialog.configure = false; performRoll() again
    dialog.configure = false;
    f.rollSavingThrow.call(petra, config, dialog, message).then(settle);
    await tick();
    assert.equal(f.windows, 1, 'timeout retry does not open a second dice window');
    f.open.find(o => o.kind === 'dice').r(17);
    await tick(); await tick();
    assert.equal(value[0].total, 17, 'Midi gets the answer typed into the open window');
    assert.equal(f.messages, 1, 'one chat card');
    assert.equal(dd.pending(), 0, 'cleaned up');
}

// ---- settings window still open at the timeout: Midi's normal behaviour (fast-forwarded second roll)
{
    const dd = D.createDeduper();
    const f = fakeRolls(dd);
    const config = {ability: 'wis'}, dialog = {configure: true}, message = {};
    f.rollSavingThrow.call(petra, config, dialog, message);
    await tick();
    dialog.configure = false;
    f.rollSavingThrow.call(petra, config, dialog, message);
    await tick();
    assert.equal(f.windows, 1, 'second roll runs (its dice window opens) while the first sits in settings');
    assert.equal(f.open.filter(o => o.kind === 'settings').length, 1);
}

// ---- settings answered, dice window open, then timeout -> deduped
{
    const dd = D.createDeduper();
    const f = fakeRolls(dd);
    const config = {ability: 'con'}, dialog = {configure: true}, message = {};
    const p1 = f.rollSavingThrow.call(petra, config, dialog, message);
    await tick();
    f.open.find(o => o.kind === 'settings').r(true);
    await tick();
    assert.equal(f.windows, 1);
    dialog.configure = false;
    const p2 = f.rollSavingThrow.call(petra, config, dialog, message);
    assert.equal(p1, p2, 'same promise back');
    await tick();
    assert.equal(f.windows, 1);
}

// ---- different config objects (two real requests) both roll; finished roll can be asked again
{
    const dd = D.createDeduper();
    const f = fakeRolls(dd);
    f.rollSavingThrow.call(petra, {ability: 'dex'}, {configure: false}, {});
    f.rollSavingThrow.call(petra, {ability: 'dex'}, {configure: false}, {});
    await tick();
    assert.equal(f.windows, 2, 'separate requests are not merged');
    const config = {ability: 'str'};
    const p = f.rollSavingThrow.call(petra, config, {configure: false}, {});
    await tick();
    f.open.at(-1).r(5); await p;
    f.rollSavingThrow.call(petra, config, {configure: false}, {});
    await tick();
    assert.equal(f.windows, 4, 'after the first finishes, the same config rolls again');
}

// ---- same config, other actor or other method: not merged
{
    const dd = D.createDeduper();
    let runs = 0;
    const w = () => { runs++; return new Promise(() => {}); };
    const c = {};
    dd.call(petra, 'rollSavingThrow', w, c, {configure: false}, {});
    dd.call({name: 'Bangiras'}, 'rollSavingThrow', w, c, {configure: false}, {});
    dd.call(petra, 'rollSkill', w, c, {configure: false}, {});
    assert.equal(runs, 3);
}

// ---- switched off, errors, odd arguments
{
    let on = false, runs = 0;
    const dd = D.createDeduper({enabled: () => on});
    const w = () => { runs++; return new Promise(() => {}); };
    const c = {};
    dd.call(petra, 'rollSavingThrow', w, c, {configure: false}, {});
    dd.call(petra, 'rollSavingThrow', w, c, {configure: false}, {});
    assert.equal(runs, 2, 'setting off: Midi as before');
    on = true;
    const bad = {};
    await assert.rejects(dd.call(petra, 'rollSavingThrow', async () => { throw new Error('x'); }, bad, {configure: false}, {}));
    assert.equal(dd.pending(), 0, 'a failed roll is cleaned up');
    assert.throws(() => dd.call(petra, 'rollSavingThrow', () => { throw new Error('sync'); }, {}, {}, {}));
    assert.equal(dd.pending(), 0);
    let r = 0;
    await dd.call(petra, 'rollSavingThrow', async () => ++r, undefined, undefined, undefined);
    assert.equal(r, 1, 'no config: just rolls');
    dd.configured(undefined); dd.configured({});
}

// ---- wiring constants
assert.deepEqual(D.METHODS, ['rollSavingThrow', 'rollAbilityCheck', 'rollSkill', 'rollToolCheck', 'rollDeathSave']);
console.log('roll-dedupe: all passed');
