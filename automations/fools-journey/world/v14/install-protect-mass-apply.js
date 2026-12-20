// =====================================================================
//  PROTECT NIX FIX ITEMS FROM MASS APPLY (Nix Fix 1.8.1, Foundry v14). Run as GM; safe to re-run.
//  CAT 0.1.13+ posts a card on world load counting outdated automations, with a Mass Apply button (also
//  in the Medkit, and after a D&D Beyond Importer re-import). Mass Apply replaces the whole item from the
//  compendium and drops the Nix Fix macros and flags on it. CAT skips an item whose flags.cat.ignoreItem
//  is set, and leaves it out of the card's counts.
//  This marks every item carrying Nix Fix code (CAT embedded macros, CAT macro references to Nix Fix,
//  Nix Fix flags on the item, its activities or effects) on every actor (sidebar and unlinked tokens) and
//  in the Items sidebar. Every v14 Nix Fix installer also marks the items it changes (1.8.1).
//  Applying one item by hand in its Medkit still works, and removes the mark: run this again after.
// =====================================================================
const api = game.modules.get('nix-module')?.api?.protectItems;
if (!api) throw new Error('Nix Fix 1.8.1 or later is needed (its item protector is missing).');
const report = await api.protectWorld();
const esc = s => foundry.utils.escapeHTML(String(s));
const marked = report.filter(r => r.marked.length);
const total = report.reduce((n, r) => n + r.marked.length, 0);
const lines = report.map(r => '<li><b>' + esc(r.actor) + '</b>' + (r.where === 'sidebar' || r.where === 'items' ? '' : ' (' + esc(r.where) + ')') + ': '
    + (r.marked.length ? 'marked ' + r.marked.map(esc).join(', ') : 'nothing new') + (r.already ? ' (' + r.already + ' already marked)' : '') + '</li>');
await ChatMessage.create({whisper: [game.user.id], content: '<b>Protect Nix Fix items from Mass Apply (v14)</b><br>'
    + (report.length ? (total ? total + ' item(s) on ' + marked.length + ' actor(s) marked "Ignore in mass apply".' : 'Every Nix Fix item was already marked.')
        + '<ul>' + lines.join('') + '</ul>' : '<i>No items carrying Nix Fix code in this world.</i>')
    + '<i>Don\'t press Mass Apply on CAT\'s card for these; CAT skips them anyway now. Re-applying one of them in its Medkit removes the mark: run this again after.</i>'});
