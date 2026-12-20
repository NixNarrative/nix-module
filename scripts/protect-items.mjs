// =====================================================================
//  NIX FIX: keep CAT's Mass Apply off items carrying Nix Fix code (1.8.1)
//  CAT 0.1.13+ offers a "Mass Apply" of outdated automations (world-load card, Medkit, DDB Importer
//  re-imports). It replaces the whole item from the compendium and drops Nix Fix's macros and flags.
//  CAT skips an item whose flags.cat.ignoreItem is true (automationUtils.isMassApplyBlocked and the
//  Medkit counts); a hand apply of one item in its Medkit still works (and drops the flag: CAT doesn't
//  keep it, re-run the installer or "Protect Nix Fix items from Mass Apply" afterwards).
//  The runner marks every item a v14 installer touched that carries Nix Fix code; the world installer
//  marks every such item in the world.
// =====================================================================
export const SOURCE = 'nix-module';

const nonEmpty = l => Array.isArray(l) && l.length > 0;
const nixRef = refs => Object.values(refs ?? {}).some(l => Array.isArray(l) && l.some(r => r?.source === SOURCE));
const nixFlags = f => Object.keys(f?.[SOURCE] ?? {}).length > 0 || Object.keys(f?.world ?? {}).some(k => k.startsWith('nix'));
// One item, activity or effect: CAT embedded macros, a CAT macro reference to Nix Fix, or Nix Fix flags.
const docHasCode = d => !!d && (nonEmpty(d.flags?.cat?.embeddedMacros) || nixRef(d.flags?.cat?.macros) || nixFlags(d.flags));
const list = c => Array.isArray(c) ? c : (c?.contents ?? (c ? [...c] : []));

// Does this item (or one of its activities / effects) carry Nix Fix code?
export function carriesNixCode(item) {
    if (!item || item.documentName && item.documentName !== 'Item') return false;
    return docHasCode(item) || list(item.system?.activities).some(docHasCode) || list(item.effects).some(docHasCode);
}

// Mark the given items (only those carrying Nix Fix code and not marked yet). Returns the names marked.
export async function protectItems(items) {
    const marked = [];
    for (const item of items) {
        if (!carriesNixCode(item) || item.flags?.cat?.ignoreItem) continue;
        await item.update({'flags.cat.ignoreItem': true});
        marked.push(item.name);
    }
    return marked;
}

// Every actor in the world (sidebar) and every unlinked token's actor on every scene.
export function worldActors() {
    const out = [...list(game.actors)];
    for (const scene of list(game.scenes)) for (const t of list(scene.tokens)) {
        if (!t.actorLink && t.actor) out.push(t.actor);
    }
    return out;
}

// The world installer: [{actor, where, marked: [names], already: n}] for actors with Nix Fix items.
export async function protectWorld() {
    const report = [];
    for (const actor of worldActors()) {
        const nix = list(actor.items).filter(carriesNixCode);
        if (!nix.length) continue;
        const already = nix.filter(i => i.flags?.cat?.ignoreItem).length;
        const marked = await protectItems(nix);
        report.push({actor: actor.name, where: actor.isToken ? 'token on ' + (actor.token?.parent?.name ?? 'a scene') : 'sidebar', marked, already});
    }
    // CAT's world Mass Apply also covers the Items sidebar (WorldMedkit._worldItems).
    const loose = list(game.items).filter(carriesNixCode);
    if (loose.length) {
        const already = loose.filter(i => i.flags?.cat?.ignoreItem).length;
        report.push({actor: 'Items sidebar', where: 'items', marked: await protectItems(loose), already});
    }
    return report;
}

// The runner: the items behind the document uuids an installer changed or created.
export async function protectTouched(uuids) {
    const items = new Map();
    for (const uuid of uuids) {
        let doc = globalThis.fromUuidSync?.(uuid);
        while (doc && doc.documentName !== 'Item') doc = doc.parent;
        if (doc?.documentName === 'Item') items.set(doc.uuid, doc);
    }
    return protectItems([...items.values()]);
}
