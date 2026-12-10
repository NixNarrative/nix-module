// =====================================================================
//  NIX FIX: target preview in CAT's target pickers (1.8.0, v14)
//  CAT 0.1.9's dialogUtils.selectTargetDialog lists tokens as radio rows (name "targets", value = token id;
//  scripts/utilities/dialogUtils.mjs), with no sign on the map of which token a row is. A macro that wants a
//  preview puts TAG in the window's text. While that window is open, the picked row's token is the user's only
//  target among the rows (normal Foundry targeting, so a target marker module shows it); targets that aren't
//  rows stay as they are. When the window closes the rows go back to how they were targeted before it opened,
//  except a row confirmed with OK stays targeted.
//  CAT shows the window on another user's client (a query) when the macro passes userId, so this lives in the
//  module, on every client, not in the macros. Runs on v13 too, where nothing sends TAG.
// =====================================================================

export const TAG = '<span data-nix-target-preview hidden></span>';
const ROW = 'input[type="radio"][name="targets"]';
const state = new WeakMap();

/**
 * Which tokens to target and untarget so that, among the rows, exactly `wanted` are targeted.
 * @param {string[]} rows token ids listed in the window
 * @param {Set<string>} targeted token ids the user targets now
 * @param {Set<string>} wanted token ids (rows) that should be targeted
 */
export function targetDiff(rows, targeted, wanted) {
    const acquire = [], release = [];
    for (const id of rows) {
        if (wanted.has(id) && !targeted.has(id)) acquire.push(id);
        else if (!wanted.has(id) && targeted.has(id)) release.push(id);
    }
    return {acquire, release};
}

/** Rows targeted while `picked` is the chosen row. */
export const previewWanted = picked => new Set(picked ? [picked] : []);

/** Rows targeted after the window closes: as before it opened, plus the confirmed row. */
export const closeWanted = (initial, picked, confirmed) => new Set([...initial, ...(confirmed && picked ? [picked] : [])]);

const userTargets = () => new Set([...(game.user?.targets ?? [])].map(t => t.id));

function setTargets({acquire, release}) {
    const layer = canvas?.tokens;
    if (!layer) return;
    const run = (ids, mode) => {
        if (!ids.length) return;
        if (typeof layer.setTargets === 'function') return layer.setTargets(ids, {mode});
        for (const id of ids) layer.get(id)?.setTarget(mode === 'acquire', {releaseOthers: false, groupSelection: true});
    };
    run(release, 'release');
    run(acquire, 'acquire');
}

function preview(s, picked) {
    s.picked = picked;
    setTargets(targetDiff(s.rows, userTargets(), previewWanted(picked)));
}

function finish(s) {
    if (s.done) return;
    s.done = true;
    setTargets(targetDiff(s.rows, userTargets(), closeWanted(s.initial, s.picked, s.confirmed)));
}

function onRender(app, element) {
    const root = app?.element ?? element;
    if (!(root instanceof HTMLElement) || !root.querySelector('[data-nix-target-preview]')) return;
    let s = state.get(app);
    if (!s) {
        const rows = [...root.querySelectorAll(ROW)].map(i => i.value).filter(id => canvas?.tokens?.get(id));
        if (!rows.length) return;
        const now = userTargets();
        s = {rows, initial: new Set(rows.filter(id => now.has(id))), picked: null, confirmed: false, done: false};
        state.set(app, s);
        // The form element stays across CAT's re-renders (a radio change re-renders the parts inside it).
        root.addEventListener('change', ev => { if (ev.target?.matches?.(ROW)) preview(s, ev.target.value); });
        root.addEventListener('click', ev => {
            const b = ev.target?.closest?.('button[data-action="confirm"]');
            if (b) s.confirmed = b.name === 'true';
        }, true);
        if (typeof app.addEventListener === 'function') app.addEventListener('close', () => finish(s), {once: true});
        else Hooks.once('closeApplicationV2', a => { if (a === app) finish(s); });
    }
    if (s.done) return;
    // The first row starts checked: preview it at once, so the marker always shows what OK would pick.
    const checked = root.querySelector(ROW + ':checked')?.value ?? null;
    if (checked !== s.picked) preview(s, checked);
}

export function registerTargetPreview() {
    Hooks.on('renderApplicationV2', onRender);
    return {TAG};
}
