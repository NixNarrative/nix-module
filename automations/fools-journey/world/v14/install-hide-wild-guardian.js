// =====================================================================
//  HIDE OF THE WILD GUARDIAN (create item) (Nix Fix 1.8.1, Foundry v14). Run as GM; safe to re-run.
//  Creates or refreshes the homebrew item in the Items sidebar (found by its Nix Fix flag, so a rename
//  doesn't make a second one). Drag it onto a sheet when ready. Its rules work on any sheet, from the
//  item's own effects plus Nix Fix runtime (scripts/nix-items.mjs):
//   - attunement only by a creature with a Druid or Barbarian class (refused otherwise);
//   - attuned and worn: +1 AC, +1 to saving throws, Advantage on Wisdom saves;
//   - attuned and raging or wild shaped: "Hide of the Wild Guardian: Fearless" switches on by itself
//     (immune to Charmed and Frightened); a Wild Shape form gets the benefits even if the hide didn't merge.
// =====================================================================
const items = game.modules.get('nix-module')?.api?.nixItems;
if (!items) throw new Error('Nix Fix 1.8.1 or later is needed (its item data is missing).');
const {item, created} = await items.ensureSidebarItem(items.hideData());
await ChatMessage.create({whisper: [game.user.id], content: '<b>Hide of the Wild Guardian (v14)</b>: ' + (created ? 'created' : 'refreshed')
    + ' in the Items sidebar as <b>' + foundry.utils.escapeHTML(item.name) + '</b>. Drag it onto a druid or barbarian\'s sheet, equip it and attune it.'});
