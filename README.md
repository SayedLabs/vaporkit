# Vaporkit

**21 Steam tools in one [Millennium](https://steambrew.app) plugin.** Price history, ratings, backlog, artwork, achievements, notes and more, in one window with one look. Turn on only what you use: a feature that is off loads nothing.

![The Overview page of Vaporkit, with a switch for every feature](docs/images/overview.png)

- **One plugin instead of many.** It can stand in for several separate plugins ([list below](#one-plugin-instead-of-several)).
- **Looks like Steam.** The default colours are Steam's own. Six more colour sets, or pick every colour yourself.
- **Private.** No account, no tracking, no server of its own. [What goes online](docs/GUIDE.md#what-goes-online) is listed in full.
- **English and Arabic.**

## Install

You need Steam with [Millennium](https://steambrew.app). Vaporkit is made and tested on Windows.

1. Download `vaporkit.star` from the [latest release](../../releases/latest).
2. Put it in `Steam\millennium\plugins\`.
3. Restart Steam, turn **Vaporkit** on in Millennium's Plugins list, and restart Steam once more.

Open it with the Vaporkit button at the top of Steam, next to your profile picture. Every feature is off at first: turn on the ones you want on the Overview page.

**Updating:** when a new version is out, Vaporkit tells you. Press **Update**, then restart Steam.

Some extras need a free key of your own, which stays on your PC: [IsThereAnyDeal](https://isthereanydeal.com) for the price chart and sale stats, and [SteamGridDB](https://www.steamgriddb.com) for artwork.

## Features

### Store

| Feature | What it does |
|---|---|
| Price History | Current and lowest price, sale stats, a chart, other stores and player counts on store pages |
| Region Price Compare | What the same game costs in other countries, converted to your currency |
| Ratings & HLTB | Metacritic, OpenCritic, Steam reviews and HowLongToBeat times, on store pages and in the Library |
| Account Stats | What you spent on Steam, your playtime split, most played and never-played games |
| Wishlist Alerts | A notice when a wishlist game goes on sale or hits its lowest price |
| Free to Keep Games | Tells you when a paid game is 100% off for a short time, with a Claim button |

![Price history, region compare and ratings on a store page](docs/images/price-history.png)

*Example data.*

### Game pages

| Feature | What it does |
|---|---|
| Achievement Helper | Your rarest achievements, what is left and the easiest next ones, with guide links |
| Game Quick Notes | Private notes for every game |
| Library Load More | The Activity feed stops growing by itself; a button loads the next days |
| Player Count | How many people play right now |
| Size on Disk | How much space the game takes, non-Steam games too |
| Game Facts | Recent reviews, ProtonDB rating, last update and when you got the game |

![A game page with the player count, size on disk and backlog bar](docs/images/game-page.png)

| Achievement Helper | Library Load More |
|---|---|
| ![The easiest achievements left](docs/images/achievement-helper.png) | ![The Load more button under the Activity feed](docs/images/load-more.png) |

### Library

| Feature | What it does |
|---|---|
| SteamGrid Artwork | Change covers, backgrounds, logos and icons with art from SteamGridDB, with undo and backups |
| Backlog Tracker | Give games a status, sort them by the time they have left, or get a random pick |
| Playtime Insights | Playtime by week, month and year, when you play, and cost per hour |
| Library Cleaner | Finds big games you have not played in a long time |
| Library Tweaks | Small changes to Steam: hide What's New, your own right-click links, Restart Steam, shut down after downloads |

![The artwork picker](docs/images/artwork-picker.png)

![Library Tweaks settings](docs/images/library-tweaks.png)

### While you play

| Feature | What it does |
|---|---|
| In-game Overlay | Your notes and the achievements you still need, inside Steam's overlay |
| Big Picture | One row with backlog status, playtime, length, reviews, ProtonDB and last update |

![The Vaporkit row in Big Picture](docs/images/big-picture.png)

### Account

| Feature | What it does |
|---|---|
| Gift History | Games you were given and games you gave, with dates |
| Profile Presets | Save the look of your Steam profile and switch looks in one click |

### Colours

![Colours and look settings](docs/images/colours.png)

The [full guide](docs/GUIDE.md) explains every feature, your data, and the colour variables for theme makers.

## One plugin instead of several

| If you use | Vaporkit has |
|---|---|
| [Easy SteamGrid](https://github.com/luthor112/steam-easygrid) | SteamGrid Artwork |
| [Steam Librarian](https://github.com/luthor112/steam-librarian) | Library Tweaks |
| [Size on Disk](https://github.com/k0d13/steam-size-on-disk) | Size on Disk |
| [Player Count](https://github.com/swindlesmccoop/playercount-badge) | Player Count |
| [HLTB for Steam](https://github.com/jcdoll/hltb-millennium-plugin) | Ratings & HLTB |
| Profile Presets | Profile Presets |

It is not a copy of them, so some details differ. Keep the one you like better: while Easy SteamGrid, Steam Librarian, Size on Disk, Player Count or Profile Presets is on, the matching Vaporkit feature waits, so nothing shows twice. Thanks to the people who made these plugins.

## Problems and ideas

Found a bug, or something that looks wrong? [Open an issue](../../issues/new/choose) and **add a screenshot of the problem**, so I can see it and fix it. Please cover your name, friends and balance in the picture first.

Known limits:

- Notes, backlog and gift history are saved per PC, so every Steam account on the same PC sees the same ones.
- The overlay of Big Picture is not supported.
- Steam updates can break parts of it until a new version is out.

## Made with Claude

I built Vaporkit with the help of [Claude](https://claude.com/claude-code), Anthropic's AI: it wrote most of the code, and I decided what to build and tested it in Steam. I'm saying so openly so you know what you are installing. The full source is here for anyone to read.

## Build it yourself

You need [Node.js](https://nodejs.org).

```
npm install
npm run build
```

The plugin is written to `out/vaporkit.star`.

## License

[MIT](LICENSE). Vaporkit is not made by or connected to Valve, Steam, Millennium, SteamGridDB, IsThereAnyDeal, Augmented Steam, HowLongToBeat or ProtonDB.
