<div align="center">

# Campus World Model

**Unofficial**, student-made 3D maps of university campuses in New Zealand: buildings, floors and
teaching rooms you can fly over, step into and walk round.

**Live site: https://campusworldmodel.com/**

[![Deploy](https://github.com/pengqianhan/campus-world-model/actions/workflows/deploy.yml/badge.svg)](https://github.com/pengqianhan/campus-world-model/actions/workflows/deploy.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)

[Schools](#schools) · [Features](#features) · [Quick start](#quick-start) ·
[Documentation](#documentation) · [What's new](#whats-new) · [Contributing](#contributing)

</div>

> [!NOTE]
> This is an unofficial project. No map here is affiliated with, endorsed by or maintained by the
> university it shows, and none uses a university's logo or brand colours: the name, the palette
> and the favicon are the project's own.

![The University of Auckland's City Campus by day](docs/campus-day.jpg)

| Inside a building: floor G of the Science Centre | The same campus at night |
| --- | --- |
| ![A lecture theatre selected on a cut-away floor](docs/room.jpg) | ![The campus at night with lit windows](docs/campus-night.jpg) |

| Behind the walker on Symonds Street | Albert Park at night, through the walker's eyes |
| --- | --- |
| ![The walker from behind on a street with lane lines, kerbs, trees and buildings drawn by rule](docs/walker-street.jpg) | ![A park at night with trees, stars and the city's lit windows beyond](docs/walker-night.jpg) |

The project began as **UoA World Model**, a map of the University of Auckland built to answer two
questions a student actually has:

1. *Which building and floor is my room in?* Type a room code such as `303-G23`, a building name or
   number, and the camera flies to it. Click any building to step inside and browse its floors and
   rooms.
2. *Is a class timetabled in this room right now?* The feature is built and tested, but the site
   shows **no class times yet**: the University's timetable cannot be read without signing in, and
   nothing is made up to fill the gap (see
   [Adding the class timetable](docs/development.md#adding-the-class-timetable)).

## Schools

Each map is unofficial: it is not affiliated with, endorsed by or maintained by the university
named beside it.

| Map | University | Campuses | Shows |
| --- | --- | --- | --- |
| [UoA World Model](https://campusworldmodel.com/uoa/) | University of Auckland | City, Grafton, Newmarket, Tai Tokerau, Tai Tonga, Leigh, Waiheke, Ardmore | Buildings, floors and rooms |
| [AUT World Model](https://campusworldmodel.com/aut/) | Auckland University of Technology | City, North, South | Buildings |
| [VUW World Model](https://campusworldmodel.com/vuw/) | Te Herenga Waka—Victoria University of Wellington | Kelburn, Pipitea, Te Aro | Buildings |
| [Otago World Model](https://campusworldmodel.com/otago/) | University of Otago | Dunedin, Christchurch | Buildings |
| [UC World Model](https://campusworldmodel.com/uc/) | University of Canterbury | Ilam, Dovedale, the Arts Centre | Buildings |
| [Massey World Model](https://campusworldmodel.com/massey/) | Massey University | Manawatū, Auckland, Wellington | Buildings |
| [Waikato World Model](https://campusworldmodel.com/waikato/) | University of Waikato | Hamilton | Buildings |
| [Lincoln World Model](https://campusworldmodel.com/lincoln/) | Lincoln University | Lincoln | Buildings, chosen by OpenStreetMap's tags |
| [NJU World Model](https://campusworldmodel.com/nju/) | Nanjing University (南京大学), China | Xianlin, Gulou, Pukou | Buildings, chosen by the campus grounds OpenStreetMap maps |

The University of Auckland's map is also at https://pengqianhan.github.io/campus-world-model/.
Every school's sources, licences and limits are in [About](https://campusworldmodel.com/#about),
and what each school publishes and what is closed is recorded in [docs/schools/](docs/schools/).

## Features

- **A rotatable miniature of every campus.** For the University of Auckland, 194 buildings stacked
  floor by floor from the public campus map, on a base of OpenStreetMap streets, parks, trees and
  surrounding buildings, over the real ground.
- **A cut-away view of every building.** Pick a floor and see its lecture theatres, teaching rooms,
  labs, studios and study spaces set in the rest of the floor plan.
- **Search** over 786 learning spaces, 4,573 further rooms and 194 buildings.
  Māori names match with or without macrons.
- **Now and Preview.** Auckland time or any day and time, with the sun where it stands, the current weather from Open-Meteo and trees that turn with the seasons.
- **A walker.** A small made-up person to walk, scoot or fly round the campus, seen from above,
  from behind or through its eyes. Coding agents can steer it from the command line or over MCP.
- **Landmarks drawn from code.** Some buildings are drawn in detail in three.js from code alone,
  sized by LiDAR, in place of the blocks drawn by rule.
- **Every view is a link.** Building, floor, room, time and language are all in the URL.
- **A phone layout,** and all interface text in one locale file, ready for more languages.
- **Real or absent.** Every published record traces to a public source, precision is labelled on
  screen, and where no source exists the site shows nothing and says so.

## Quick start

Requires Node 22.18 or newer.

```bash
git clone https://github.com/pengqianhan/campus-world-model.git
cd campus-world-model
npm ci
npm run dev        # http://localhost:5273/campus-world-model/
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build into `dist/` |
| `npm run e2e` | Playwright tests against the built site |
| `npm run hooks` | Once in each clone: Git then refuses a push that holds private data, such as a path with your user name |
| `SCHOOL=<id> npm run build` | Build another school's map, such as `SCHOOL=aut`, into `dist-<id>/` |

The site is static: three.js, Preact and Vite, with a data pipeline in TypeScript. Every merge
into `main` is tested and published. Testing, deployment, the layout of the code and how to add a
language are in [docs/development.md](docs/development.md).

## Walk the campus

In the browser, "Take a walk" (or `?walk=1` in the address) puts the walker on the map: W A S D to
walk, Shift to run, a scooter and a drone beside it. An agent that runs shell commands steers the
same walker:

```bash
npm run walker -- look                # buildings round it: distance, direction, what is ahead
npm run walker -- walk 109-305        # a room: into its building, up to its floor, to the room
npm run walker -- see --view eyes     # a picture through its eyes
npm run walker -- help                # every command
```

The same commands are MCP tools (`claude mcp add campus-walker -- node scripts/walker/mcp.ts`). The
controller runs on your computer only. More in [docs/walker.md](docs/walker.md).

**Who sees you.** Looking at a map shows you to nobody, except that your friends see that you are here while you are signed in. Street Walk joins that campus's live room: the people and
Agents in it see your name, your look and where you are, until you go back to the map. Those within 25 m hear a
post you make there, and nobody else does. All
of it passes through the room's server as plain text. The server keeps it in its memory only, with the network address
of each join, which it uses to limit floods. The saved copies of your look and posts are in your own browser.
A booth you place on a campus is public in the same way, also while you look at that campus's map.

**Private messages** need a login with Google or GitHub, and show where the site's server has it set up. Your device
encrypts them; the server cannot read them, and sees who writes to whom and when. "What is kept, and who sees it", beside
the login, says the rest, and [docs/venue-protocol-v2.md](docs/venue-protocol-v2.md) has the rules.

## Landmarks drawn from code

The map draws every building by rule from its outline. A **landmark** is one real building drawn in
detail instead, in three.js from code alone: no photograph, texture image or 3D model is used. The
LINZ 2024 LiDAR gives its sizes, photographs are references each render is compared with and are
never published, and each building's card says what is estimated.

| | |
| --- | --- |
| ![The Clock Tower from Princes St, drawn from code](docs/landmarks/clocktower-front.jpg) | ![Old Government House from its lawn, the garden front, drawn from code](docs/landmarks/old-government-house-front.jpg) |

The landmarks are listed in [docs/landmarks.md](docs/landmarks.md). Each has a folder of its own
under [landmarks/](landmarks/README.md), whose README describes it, with its pictures and its scores
against the LiDAR and the photographs.

## What's new

The three latest days are below; everything, with its pull request, is in the
[changelog](CHANGELOG.md).

<details>
<summary><strong>Latest changes</strong></summary>

- **2026-12-24:** Campus Social gets friends and private messages, encrypted on your device, with a Google or GitHub login; the tab shows once the site's server has the logins set up.
- **2026-12-24:** What you say on a walk reaches only who is within 25 m at that moment, and the Feed says how many can hear you. The live room speaks version 2 of its protocol.
- **2026-12-23:** Opening a map no longer puts you in its live room: Street Walk does, with a notice of who sees you, and going back to the map takes you out.
- **2026-12-23:** A map opens with 2 MB less to download: a figure's model is fetched only when a figure wears it.
- **2026-12-22:** In Campus Social, a message to one person reaches only that person; one that does not arrive says so, and the club booth's answers are marked as automatic.

</details>

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/development.md](docs/development.md) | Running, testing and deploying; the layout of the code; updating the data snapshot; adding the class timetable; adding a language |
| [docs/walker.md](docs/walker.md) | The walker in the browser, from the command line and over MCP |
| [docs/landmarks.md](docs/landmarks.md) | What a landmark is, and the list of them; each one is described in its own folder under `landmarks/` |
| [docs/data-sources.md](docs/data-sources.md) | Every source, what it is used for and its terms, school by school |
| [docs/limitations.md](docs/limitations.md) | What the maps cannot say, and where a drawing is estimated |
| [docs/schools/](docs/schools/) | How schools share one site, and what each school publishes |
| [docs/standards.md](docs/standards.md) | The checks a change passes before it merges |
| [CHANGELOG.md](CHANGELOG.md) | Every change to the site, dated |
| [AGENTS.md](AGENTS.md) | The rules every change keeps, for people and for coding agents |

## Data sources and licences

| Source | Used for | Terms |
| --- | --- | --- |
| [University of Auckland campus maps](https://maps.auckland.ac.nz/) | Buildings, floors and rooms | © University of Auckland. Only derived facts are published |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Surroundings of every campus; the buildings of every other school | © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| [LINZ 8 m Digital Elevation Model](https://data.linz.govt.nz/layer/51768-nz-8m-digital-elevation-model-2012/) | The height of the ground | [CC BY 3.0 NZ](https://creativecommons.org/licenses/by/3.0/nz/) |
| SRTM and GMTED2010 of the U.S. Geological Survey, via the [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | The height of the ground at Nanjing University | Public domain |
| [Auckland LiDAR point cloud (2024)](https://doi.org/10.5069/G9HH6H8T) and LINZ aerial photographs | The sizes of landmarks and measured buildings | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Open-Meteo](https://open-meteo.com/) | Current weather, fetched by the visitor's browser | [CC BY 4.0](https://open-meteo.com/en/licence) |
| [Fictional student by Campus World Model contributors](art/avatar/README.md) | Character mesh, texture, wardrobe and Blender master | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| ["Animated Human" by Quaternius](https://opengameart.org/content/animated-human-low-poly) | The walker's skeleton and locomotion clips | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

The full table, with each school's part, the photographs used as references only and what is left
out, is in [docs/data-sources.md](docs/data-sources.md).

The **code** is under the MIT licence (see [LICENSE](LICENSE)). That licence does not cover the
data above; [NOTICE](NOTICE) says so too.

If you represent a university shown here and would like something changed or removed, please open
an issue.

## Known limitations

- **No class times** until a timetable snapshot is added, and a timetabled class is not the same
  as an occupied room.
- **Building heights are estimated and windows are drawn by rule,** except for the landmarks and
  the buildings measured from LiDAR.
- **Only learning spaces are named and can be selected.** Floors where people live and childcare
  centres stay blank.
- **Every school but the University of Auckland shows buildings only,** from OpenStreetMap.
- **The walker knows no doors, gates or fences.**
- **No semester dates, class times or course lists** on any map: they come only from a source the
  site fetches and reads by code, and no school has one.

The full list is in [docs/limitations.md](docs/limitations.md).

## Porting to another university

Most of the code carries over to another campus; the data pipeline and a handful of
Auckland-specific places do not. `.claude/skills/campus-world-model/` is a
[Claude Code](https://claude.com/claude-code) skill that takes an agent through a port: recon of
the new school's public data, rebuilding the pipeline, shipping the site and verifying it live.
Fork or clone this repository, open it in Claude Code and run
`/campus-world-model <university, campus>`. Beside it, `.claude/skills/street-look/` takes the
walker's street-level look to a world model that lacks it, or tunes it for another city:
`/street-look bring` or `/street-look tune`.

## Contributing

Reports and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). The rules every change keeps
and the checks it passes are written for people and for coding agents alike, in
[AGENTS.md](AGENTS.md) and [docs/standards.md](docs/standards.md).

## Inspiration

This project was inspired by the
[Tsinghua World Model](https://tsinghua-world-model.pages.dev/?campus=1&classMode=live), an
independent student project that lets you walk through Tsinghua University's campus and find
courses and classrooms in it. The idea of a campus you can step into comes from there. The code,
models and data here were made separately; nothing is copied from that site.

## Star history

<a href="https://www.star-history.com/#pengqianhan/campus-world-model&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=pengqianhan/campus-world-model&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=pengqianhan/campus-world-model&type=Date" />
    <img alt="A chart of this repository's GitHub stars over time" src="https://api.star-history.com/svg?repos=pengqianhan/campus-world-model&type=Date" />
  </picture>
</a>
