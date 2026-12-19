# Recon

Reference for step 2 of [SKILL.md](SKILL.md): where each layer of the contract can come from, and how
to record what you find.

## Verdicts

Recon ends with one verdict per layer under "Data sources" in `PROGRESS.md`:

- **usable**: public, no login, and the terms allow republishing derived facts. Record the exact
  requests that return the data, how many there are, the licence line About will show, and what the
  host's terms say about reuse, in their words. Terms that allow non-commercial reuse make the
  verdict hold only while the site carries no advertising; write that condition down.
- **needs the user**: the data exists behind a credential, an approval or a permission. Record what
  the person must obtain and from whom.
- **not published**: every route listed below for that layer was tried and none has it.

A layer whose verdict is not "usable" ships absent. Every route tried gets a row: URL, what came back
(status, shape, size), date. Before fetching from a
host, read its `robots.txt` and its terms page, and quote both in the write-up. The research browser
below keeps to `robots.txt`: it asks for it before anything else on a host, keeps the file
(`robots` from `politePage()`) and blocks each path it disallows. It does not see WebSockets. A
fetch script through `snapshot.ts` does not read `robots.txt`: check its paths yourself.
Before fetching in bulk, count the requests it will take.

Looking at a site counts as fetching from it. A headless browser loads a page's scripts, its
analytics and its service worker in a burst: on 2026-10-15 one exploration sent six requests in a
second to the catalogue host and about twenty to third-party analytics before they were blocked.
Queue the browser's requests through the same one-a-second pacing, allow only the hosts you are
studying, block service workers, and log every request. `scripts/research/polite.mjs` does all four
for the research tools here (`sniff.mjs`, `open-once.mjs`); a browser of your own goes through it too.
It works in Chromium only, with one polite page per browser at a time: start the browser with its
`politeLaunch()` and open the page with `politePage()`. What still goes out without the gate is
listed under "Limits" in its header.

## Layers

A port researches three layers: footprints, indoor and ground heights. Since the maintainer's
decision of 2026-12-19, dates, class times and course lists come only from a source the pipeline
fetches and parses by code, and a school added from now on shows none of them, so recon no longer
looks for a timetable, an academic calendar or a course list; reports written before then number
six layers, with those three as 3, 4 and 5 and ground heights as 6.

### Footprints and surroundings

OpenStreetMap through Overpass: `scripts/fetch-osm.ts` with the areas in `scripts/lib/areas.ts`, one
query each. Usable everywhere under ODbL, with attribution in About. The query also brings building
parts, roof shapes and trees, which the pipeline draws for the city around the campus. Note what
the campus buildings carry (`name`, `ref`, `building:levels`, `height`): they are the fallback for
building names and heights when the indoor layer is thin. A campus far from the main one gets an
area of its own: list every campus the indoor layer names and where its buildings stand.

### Indoor: buildings, floors, rooms

1. **The campus map's own requests.** The school's public campus map has to download buildings and
   rooms to draw them, which makes it the richest source. `node scripts/research/sniff.mjs <map URL>
   <out prefix> --allow=<vendor host>` opens the page headless, one request a second, and lists every
   request the gate sees, including those it blocked: a blocked host that carries the data is the one to allow
   on the next run. Look for JSON, GeoJSON or vector
   tiles from an indoor-mapping vendor (MapsIndoors, MazeMap, Concept3D, Mappedin, ArcGIS Indoors,
   Pointr) or from the school's own endpoint. Requests the page makes anonymously are the source.
2. **A room or teaching-space directory**: pages listing rooms with building, floor, capacity, type.
   Codes and floors, without outlines.
3. **Open data**: the school's or the city's open-data portal, a facilities GIS service.
4. **Floor-plan PDFs**: record that they exist. They hold no machine-readable outlines.

Capture the building identifier used in room codes, each floor's outline and name, and for each room
its code, type, polygon or point, and the source's own "public" or "searchable" flag. Capture the
spaces that are not rooms too (corridors, stairs, offices), with their types: they become the
unnamed shapes of each floor plan, each showing its type, and the types tell which floors to leave
blank.

With this layer absent, the school is in the Buildings form of
[docs/schools/DESIGN.md](../../../docs/schools/DESIGN.md), section 2: its buildings come from
OpenStreetMap with no floor list and no rooms, and the building card says why.

### Ground heights

The AWS Open Data Terrain Tiles cover the world with no key: `scripts/fetch-terrain.ts`. Fetch one
tile over the campus and read its `x-amz-meta-x-imagery-sources` header: it names the national
model the tile was built from, and Tilezen's "joerd" attribution document gives that model's
licence and required credit. Check the tile against two known heights, a hilltop and a waterfront,
and look for single-pixel pits where land meets sea. A national LiDAR model may be open too, but
in a format (Cloud Optimised GeoTIFF, LERC) that needs a new dependency: record it as the way up,
not the first step.

## When the person offers their own login

This branch opens only at the person's request, with them present. They sign in in their own
browser; you read the documentation. Run each test request inside the page and bring back status
codes only, so that no secret enters the conversation or the disk. Delete test credentials
afterwards. A token that the data route rejects is closed. Data obtained with a personal credential
is republished only with the owner's permission, which the person asks for.

## Worked example: Auckland, October 2026

| Layer | Verdict | What decided it |
| --- | --- | --- |
| Footprints | usable | One Overpass query per area, seven in all: 9 MB for the centre, 0.1-1.4 MB for each campus away from it |
| Indoor | usable | The campus map is a MapsIndoors app; four anonymous requests return 209 buildings with per-floor outlines and 26,521 rooms with code, floor, type and polygon |
| Ground heights | usable | AWS Terrain Tiles hold the LINZ 8 m DEM (CC BY 3.0 NZ); 29 tiles at zoom 14; the 1 m LiDAR model is open as LERC GeoTIFFs and was left for later |
| Weather | usable | Open-Meteo, fetched by the visitor's browser, no key |

The site shipped with buildings, floors and rooms and no class times, and says so in the room card,
the status strip, Search and About.

The indoor verdict has a condition. The University's copyright page, read on 2026-10-14, allows its
material for not-for-profit educational use, unaltered and acknowledged, and puts commercial use
behind written permission. The site simplifies what it takes, so it stands on being non-commercial,
crediting the University and offering to remove anything on request, and has no written permission.
