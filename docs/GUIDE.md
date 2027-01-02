# Vaporkit guide

[Back to the front page](../README.md)

## Settings

Click the Vaporkit button at the top of Steam (next to your profile picture), or Millennium → Plugins → Vaporkit → **Open Vaporkit settings**. A full window opens over Steam with a sidebar: an Overview with every feature's on/off switch, a page per feature (with a search box), General, Colours & look, and Data & backups. Esc closes it.

- Turning a feature on starts it right away. Turning one off stops it at once; a few older ones finish at the next start of Steam (the window then offers a restart button).
- If a plugin that a feature replaces (Easy SteamGrid, Size on Disk, Player Count, Steam Librarian, Profile Presets) is still turned on, that feature waits (shown as "Waiting"), so nothing appears twice.
- **General** can also add Millennium's own two buttons (settings, plugins & themes) next to the Vaporkit button. That is off by default.
- **Restart Steam** is in the Steam menu at the top left, just above Exit (a switch in Library Tweaks hides it), and in Vaporkit → General. Both ask first and warn you when a game is running.

## Price History

A box on every game's store page: the current price, the lowest ever, sale stats, player counts and other stores. Prices are the ones of your own country; choose another country, the order of the parts and where the box sits in Settings → Price History.

- The **price chart** and the **sale stats** need a free key of your own: sign in at [isthereanydeal.com](https://isthereanydeal.com), open Settings → API Keys, register an app, and paste the key in Settings → Price History → IsThereAnyDeal API key. Everything else works without it.
- When the price source has no list for your country, its lowest price and history are scaled to what Steam charges you. The line under the box then says "converted".

## Region Price Compare

A part of the price box: what the game and its editions cost in other Steam countries, converted to one currency with daily rates. Choose the countries in its settings page.

## Ratings & HLTB

Metacritic, OpenCritic and Steam reviews, HowLongToBeat times, and a score of your own (press it to change it). On store pages and on the game's Library page; each item can be hidden or moved.

## Account Stats

Opens from Settings → Account Stats, or from your purchase history page: what you spent on Steam per year, most played and never-played games. It is read from your own account pages when you open it, and kept on this PC.

## Achievement Helper

A card on the game's Library page: what is left, the easiest ones next, your rarest, and links to guides. **All games** opens a window with your progress in every game.

## Game Quick Notes

A notes box on the game's Library page, with a few tabs per game and simple formatting. Notes save by themselves while you type.

## Player Count and Size on Disk

Two small numbers next to Steam's own play time: how many people play right now, and the space the game takes. Size on Disk also measures non-Steam games.

## Library Load More

The Activity feed on a game's page stops growing by itself; **Load more** shows the next days, **Show all** everything Steam has loaded. The community pictures below load as usual.

- The button ends level with the right-hand column: loaded days fill the space beside it, and a day that is too long is cut with a fade until you press the button. "Line up with the right column" turns that off.

## Library Cleaner

Shows what takes space and what you never play. Uninstalling asks once in the window, then every game shows "Removing…" until its files are really gone, and the result says what was removed and how much space it freed. A game Steam kept is named too. Uninstalling never deletes the game from your account.

## SteamGrid Artwork

Custom covers, backgrounds, logos and wide covers from [SteamGridDB](https://www.steamgriddb.com). It needs your own free SteamGridDB API key (Settings → SteamGrid Artwork → API key); the key is kept only in `Steam\millennium-steamgrid\key.txt` and is never shared.

- Open a game in the Library and click **Artwork** on its header picture (or double-click the picture). Every picture SteamGridDB has is listed, page by page, with filters.
- The game is matched by its Steam id; if it's wrong, **Wrong game?** searches SteamGridDB by name.
- Every change keeps a copy of what it replaced: **Undo** and **Redo** in the picker, and a full list under Recent changes.
- **Whole collections** fills a Steam collection in one go, and the newest run can be undone as a whole.
- **Icons** too (PNG), written into Steam's own icon file. For Steam games the original is kept and comes back with "Use Steam's" (a non-Steam game goes back to its program's own icon); a Steam update of the game can bring Steam's icon back.
- **Auto artwork** (in the window and the right-click menu) and **All to Steam**, each undoable in one step. Auto artwork can be hidden in both places under SteamGrid Artwork → Setup.
- **From my PC…** uses a PNG or JPEG of your own.
- **Skip in collection runs** leaves that game alone when a whole collection is filled.
- **Backups**: save every custom picture under a name and restore it later (a copy of the current state is saved first, and the restore can be undone).
- **Header picture height** makes the big picture on a game's page taller or shorter.
- Filters in the picker: size, file type, and whether to hide, show or only show adult, joke and flashing pictures. Filters stay set (for every game, and after a restart) until you change them or press **Reset filters**. The API key box shows a green **Connected** once the key works.
- A Steam collection, **SteamGrid art**, holds every game whose artwork was changed, so it can be picked from the Library's shelf menu (it can be turned off; those games then count as Uncategorized again).
- **Compact shelf menu** makes the rows of the Library's shelf menu tighter so more fit without scrolling (off = Steam's own size).

## Game Facts

Recent reviews (last 30 days), the ProtonDB rating, the last update and when you got the game: a card on the game's Library page and a row on its store page. Each fact has its own switch.

## In-game Overlay

Open Steam's overlay in a game (Shift+Tab) and press the Vaporkit button in its toolbar: your notes for that game and the achievements you still need. Nothing runs while you play; it wakes up only when the overlay opens. The overlay of Big Picture is not supported.

## Big Picture

One row on every game's page in Big Picture: backlog status, playtime this month, main story length, recent reviews, ProtonDB and last update. It is only for reading, so moving around with a controller works as before. Each item needs its own feature to be on.

## Backlog, playtime, wishlist and gifts

- **Backlog Tracker → What next**: your games by the time they have left, a "time I have" filter, and a random pick.
- **Playtime Insights**: a "year in review" in the Year view, and what your library is worth next to what you paid.
- **Wishlist Alerts**: what the whole wishlist costs today, at full price and at its lowest prices.
- **Gift History**: your own note on every gift.

## Languages

English and Arabic (General → Language). Only Vaporkit's own text changes; Steam's text, your notes and the names of games stay as they are. To add a language, copy `frontend/suite/lang/ar.ts`, translate the right side, and add it to `LANGS` in `frontend/suite/i18n.ts`; `tools/i18n-check.cjs` lists what is still missing.

## Free to Keep Games

Tells you when a paid game is 100% off on Steam for a limited time and stays yours. Free-to-play games, demos and free weekends are left out.

- A notice shows in the corner of Steam; press **Claim** there (or in Settings → Free to Keep Games) to add the game to your account.
- It looks every 6 hours by default (3, 12 and 24 are there too) with one small request to the Steam store. DLC for games you own can be included.
- **Add it to my account by itself** is off by default: Steam's Subscriber Agreement (section 4) does not allow scripts or bots to act for you, and Valve may restrict or close an account for it.
- The settings and the list are kept in Steam's own storage, per Steam account.

## Library Tweaks

Small changes to Steam, each with its own switch. Anything that hides a part of Steam is off until you turn it on.

- **Library**: hide What's New, open with the last played game or a game you choose, set the width of the game list, show non-Steam games as not installed (always, or only when their program is gone).
- **Game pages**: hide the review question, open the details panel by itself, your own links (SteamDB, PCGamingWiki, any web address) in the right-click menu.
- **Steam window**: Restart Steam in the Steam menu; right-click the download bar to pause or resume everything, or to shut down, sleep or close Steam when all downloads are done (for the downloads you have at that moment; 60 seconds to cancel, never while a Steam game runs).
- **Community Hub**: a save button on every picture (full size, to your Downloads folder, or to `Steam\millennium-library-tweaks` when there is none).
- It replaces the Steam Librarian plugin and copies its settings the first time. Links open web pages and pages inside Steam only: Vaporkit never runs programs or commands.

## Profile Presets

Save the whole look of your Steam profile and switch between looks in one click: game profile, colour theme, background, mini profile, avatar frame, avatar (picture or animated), favourite badge, showcases, and (optionally) your profile name and your summary, each with its own switch. Each card shows the background, the avatar and the artwork of your artwork showcase. Click a preset to see what it would change, next to what your profile has now; nothing is applied until you press **Apply**.

- Open your profile editor: **Profile Presets** is in its menu under Privacy Settings. Your profile page also gets a **Presets** button. Nothing of it runs on anyone else's profile.
- **Apply** shows each part with "Same as now" or "Will change"; tick what to change. Your current look is kept as an automatic backup first, and Steam is checked afterwards.
- Presets of the older Profile Presets plugin can be copied in with **Import** (its files are left as they are). Presets can be exported to a file to share; your SteamID, profile name and summary are left out. Text you wrote inside showcases is part of the look, so it goes along.
- Presets live in `Steam\millennium-profile-presets\<your SteamID>\`; deleted and replaced ones go to its `trash` folder first.

## Your data

Most features keep their data in their own folder under Steam (`Steam\millennium-price-history`, `millennium-quick-notes`, `millennium-backlog-tracker`, `millennium-playtime-insights`, and so on). The settings of Library Load More, Game Facts, In-game Overlay, Big Picture, and everything of Library Tweaks and Free to Keep Games, are in Steam's own storage. Nothing leaves your PC except the lookups listed under "What goes online" below.

- Notes, backlog states and the gift history are stored per PC, not per Steam account: every Steam account used on the same PC sees the same ones. What you spent, your wishlist data, target prices and your own scores are kept apart for each account.
- On a new install every feature is on, and so is a feature that an update adds; turn off what you don't want on the Overview page.
- The on/off choices are kept in `Steam\millennium-sayedlabs-suite\settings.json`.

## Updates

When a new version is out, a notice at the bottom of Steam and the Overview page say so. Press **Update**, then **Restart Steam**. **General > Updates** shows your version and lets you check right away or switch the daily check off.

Vaporkit only ever installs its own newest release from its GitHub page, and only after the file matches the checksum GitHub gives for it. Your settings and data stay as they are. The version you had is kept as `Steam\millennium-sayedlabs-suite\vaporkit-previous.star`: to go back, close Steam and put it in place of the file in `Steam\millennium\plugins`.

## What goes online

No account, no tracking, no server of the plugin's own. A feature that is off contacts nothing. These services are contacted, only for what is named:

| Service | When | What is sent |
|---|---|---|
| Steam (`store.steampowered.com`, `api.steampowered.com`, `steamcommunity.com`) | Prices, region prices, Steam reviews and Metacritic score, wishlist, account stats, gift history, achievements, player counts, playtime cost, library value, profile presets, recent reviews and update notes (Game Facts), free to keep games | App ids and your country; pages of your own account are read with your Steam sign-in, which only ever goes to Steam; your wishlist is asked for with your SteamID |
| Augmented Steam (`api.augmentedsteam.com`) | Price History and Wishlist Alerts without your own IsThereAnyDeal key; Ratings & HLTB (OpenCritic score and HowLongToBeat times come from here); game lengths in Backlog Tracker | App ids and your country |
| IsThereAnyDeal (`api.isthereanydeal.com`) | Price history chart, sale stats, other stores and wishlist checks, only with your own API key | App ids, your country and your key |
| `open.er-api.com` (if it fails: the `@fawazahmed0/currency-api` file on `cdn.jsdelivr.net`) | Daily exchange rates for Region Price Compare, converted prices and wishlist targets | Nothing about you |
| ProtonDB (`www.protondb.com`) | Game Facts, and its item in Big Picture | App ids |
| SteamGridDB (`www.steamgriddb.com` and its picture servers) | SteamGrid Artwork, only with your own API key | App ids or the name you search for, and your key |
| GitHub (`api.github.com`, `github.com` and its download server) | Once a day, to see if a new version of Vaporkit is out (switch: General > Tell me about new versions), and when you press Check now or Update | Nothing about you |

HowLongToBeat, OpenCritic, Metacritic, SteamDB, SteamHunters, YouTube and Google are never contacted by the plugin: they are only links that open when you click them.

Wishlist Alerts needs to know your store country. With the country on "auto" it is read the first time you open the Steam store; until then no check runs.

## Colours for theme makers

Every window of the plugin has the class `sph-ui` and a `data-sph-win` attribute (`price`, `ratings`, `library`, `stats`, `toast`, `suite`, and one per Library feature). All colours are CSS variables that the plugin sets with zero specificity, so a Steam theme can override them with a plain rule:

```css
.sph-ui { --sph-accent: #ff7a00; --sph-bg: #101010; --sph-radius: 0px; }
.sph-ui[data-sph-win="price"] { --sph-panel: #000; }
```

| Variable | Used for |
|---|---|
| `--sph-accent`, `--sph-accent-ink`, `--sph-accent-soft` | Highlight colour (links, buttons, chart line), the text on it, and its soft background |
| `--sph-text`, `--sph-strong`, `--sph-muted`, `--sph-faint` | Normal text, headings and values, labels, small notes |
| `--sph-bg`, `--sph-bg2` | The two background colours |
| `--sph-panel`, `--sph-page`, `--sph-float` | Background of a box, of a full page or window, and of pop-ups |
| `--sph-tile`, `--sph-line`, `--sph-fill`, `--sph-hover` | Tiles inside a box, divider lines, soft fills, hover |
| `--sph-border` | The whole outline (`1px solid …`) |
| `--sph-good`, `--sph-mid`, `--sph-bad`, `--sph-neutral` | Scores and states: good, middle, bad, none |
| `--sph-deal`, `--sph-deal-bg` | Discount badge text and background |
| `--sph-time1`, `--sph-time2`, `--sph-time3` | The three HowLongToBeat time bars |
| `--sph-radius`, `--sph-radius-sm` | Corner roundness of boxes and of small parts |

## Speed

Store pages never call the plugin's Lua side directly, and send one message at a time, so moving between store pages is never held up. Requests that the web allows are made straight from Steam's window instead of through Lua.
