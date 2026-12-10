// 1.8.0: target marker preview in CAT target pickers (scripts/target-preview.mjs): which tokens get targeted while a
// row is picked, and what is left when the window closes (OK keeps the picked row, Cancel restores).
// usage: node dev/target-preview.test.mjs
import assert from 'node:assert/strict';
globalThis.Hooks = {on: () => 1, once: () => 1};
const P = await import('../scripts/target-preview.mjs');
const set = (...ids) => new Set(ids);
const apply = (now, d) => { const s = new Set(now); d.release.forEach(id => s.delete(id)); d.acquire.forEach(id => s.add(id)); return s; };

// ---- the tag macros put in the window text
assert.match(P.TAG, /data-nix-target-preview/);
assert.match(P.TAG, /hidden/, 'the tag shows nothing');

// ---- Twinned: the first target (A) is not a row; rows B, C, D untargeted
{
    const rows = ['B', 'C', 'D'];
    let t = set('A');
    const initial = set(...rows.filter(id => t.has(id)));
    t = apply(t, P.targetDiff(rows, t, P.previewWanted('B')));     // first row starts checked
    assert.deepEqual([...t].sort(), ['A', 'B']);
    t = apply(t, P.targetDiff(rows, t, P.previewWanted('D')));     // click another row: the marker moves
    assert.deepEqual([...t].sort(), ['A', 'D'], 'B released, D targeted, A kept');
    const cancel = apply(t, P.targetDiff(rows, t, P.closeWanted(initial, 'D', false)));
    assert.deepEqual([...cancel], ['A'], 'Cancel clears the preview, the first target stays');
    const ok = apply(t, P.targetDiff(rows, t, P.closeWanted(initial, 'D', true)));
    assert.deepEqual([...ok].sort(), ['A', 'D'], 'OK keeps the picked row targeted');
}

// ---- Heightened / Shadowfell Shard: every row is already a target of the spell
{
    const rows = ['V1', 'V2'];
    let t = set('V1', 'V2', 'X');                                    // X: some other target, not a row
    const initial = set(...rows.filter(id => t.has(id)));
    t = apply(t, P.targetDiff(rows, t, P.previewWanted('V1')));
    assert.deepEqual([...t].sort(), ['V1', 'X'], 'only the picked row stays targeted among the rows');
    t = apply(t, P.targetDiff(rows, t, P.previewWanted('V2')));
    assert.deepEqual([...t].sort(), ['V2', 'X']);
    for (const confirmed of [true, false]) {
        const end = apply(t, P.targetDiff(rows, t, P.closeWanted(initial, 'V2', confirmed)));
        assert.deepEqual([...end].sort(), ['V1', 'V2', 'X'], 'closing restores the spell\'s targets (' + (confirmed ? 'OK' : 'Cancel') + ')');
    }
}

// ---- no change asked: nothing sent
assert.deepEqual(P.targetDiff(['B'], set('B'), P.previewWanted('B')), {acquire: [], release: []});
assert.deepEqual(P.previewWanted(null), new Set(), 'no row checked: no row targeted');

console.log('target-preview: all passed');
