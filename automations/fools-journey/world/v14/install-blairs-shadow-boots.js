// =====================================================================
//  BLAIR'S SHADOW BOOTS (create item) (Nix Fix 1.8.1, Foundry v14). Run as GM; safe to re-run.
//  Creates or refreshes the homebrew item in the Items sidebar (found by its Nix Fix flag, so a rename
//  doesn't make a second one). Uncommon, no attunement. Drag it onto a sheet when ready.
//  Automation: Advantage on Dexterity (Stealth) checks while equipped (one transferred effect). The silent
//  steps stay narrative. Part of Westly's PIB's Outfit (Westly fixes makes the outfit once he has all three).
// =====================================================================
const items = game.modules.get('nix-module')?.api?.nixItems;
if (!items) throw new Error('Nix Fix 1.8.1 or later is needed (its item data is missing).');
const {item, created} = await items.ensureSidebarItem(items.bootsData());
await ChatMessage.create({whisper: [game.user.id], content: '<b>Blair\'s Shadow Boots (v14)</b>: ' + (created ? 'created' : 'refreshed')
    + ' in the Items sidebar as <b>' + foundry.utils.escapeHTML(item.name) + '</b>. Equipped: Advantage on Stealth checks.'});
