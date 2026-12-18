# Data sources and licences

| Source | Used for | Terms |
| --- | --- | --- |
| [University of Auckland campus maps](https://maps.auckland.ac.nz/) (the public map, served by MapsIndoors) | Buildings, floors, room codes, room types and positions | © University of Auckland. Only derived facts are published here: learning spaces with their names and simplified outlines; other searchable rooms as a code, floor and point; every other space as a simplified outline with the map's type for it and no code or name. Floors with student accommodation, childcare centres and single parking bays are left out, and a room the map marks as not searchable is never named. |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) via the Overpass API | Surrounding buildings, streets, paths, parks, trees | © OpenStreetMap contributors, [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The snapshot in `data/raw/osm/` and the derived `public/data/uoa/context.json` are under the same licence. |
| [University of Auckland Calendar 2026](https://www.auckland.ac.nz/en/about-us/about-the-university/the-university/official-publications/university-calendar/current-calendar.html) | Semester dates, breaks, holidays; list of subject codes | © University of Auckland. Dates and codes are quoted as facts with a link to the source. |
| [LINZ 8 m Digital Elevation Model (2012)](https://data.linz.govt.nz/layer/51768-nz-8m-digital-elevation-model-2012/), via the [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | The height of the ground | New Zealand terrain data © Land Information New Zealand and the New Zealand Government, [CC BY 3.0 NZ](https://creativecommons.org/licenses/by/3.0/nz/). The tiles also hold SRTM and GMTED2010 data (U.S. Geological Survey) and ETOPO1 (U.S. NOAA) at the coast. The tiles in `data/raw/terrain/` and the derived `public/data/uoa/terrain/` are under the same terms. |
| [Auckland Part 1 LiDAR point cloud (2024)](https://doi.org/10.5069/G9HH6H8T), tiles `CL2_BA32_2024_1000_*`, captured by Woolpert for Regional Software Holdings Limited and distributed by OpenTopography and LINZ | The sizes of the Clock Tower (buildings 105 and 105S), Old Government House (102), the General Library (109), the range of Old Choral Hall (104) on Symonds Street, Maclaurin Chapel (107), the Clock Tower East Wing (119), 9 Eden Crescent (801), 15 Eden Crescent (802), the Fisher Building (804), the Thomas Building Extension (110N), the Kenneth Myers Centre (820) but for its west part, the Thomas Building (110), the Music School (250), the Kate Edger Information Commons (315), the Humanities Building (206), building 302 of the Science Centre (302), building 303 of the Science Centre (303), building 303S of the Science Centre (303S), Architecture - West (421W), Architecture - East (421E), Building 907 (907), Auckland Bioengineering House (439), the Sir Owen G Glenn Building (260), 49 Symonds Street (620), Okareta (215), buildings 501, 502, 505 and 507 of the M&HS Building (501, 502, 505, 507), Te Pūtahi Tangata (201), the George Mason Biology Building (106), 2-6 Park Ave (529), Building 114 (114), 67 Symonds Street (619), Fine Arts Studio Block 431 (431), Fine Arts Studio Block 433 (433), 58 Symonds Street (435), Security (409), Building 903 (903) and Structures Hall (906), measured for their models in `landmarks/clocktower/`, `landmarks/old-government-house/`, `landmarks/general-library/`, `landmarks/old-choral-hall/`, `landmarks/maclaurin-chapel/`, `landmarks/clock-tower-east-wing/`, `landmarks/nine-eden-crescent/`, `landmarks/fifteen-eden-crescent/`, `landmarks/fisher-building/`, `landmarks/thomas-building-extension/`, `landmarks/kenneth-myers-centre/`, `landmarks/thomas-building/`, `landmarks/music-school/`, `landmarks/kate-edger-information-commons/`, `landmarks/humanities-building/`, `landmarks/science-centre-302/`, `landmarks/science-centre-303/`, `landmarks/science-centre-303s/`, `landmarks/architecture-west/`, `landmarks/architecture-east/`, `landmarks/building-907/`, `landmarks/auckland-bioengineering-house/`, `landmarks/owen-g-glenn-building/`, `landmarks/49-symonds-street/`, `landmarks/okareta/`, `landmarks/mhs-building-501/`, `landmarks/mhs-building-502/`, `landmarks/mhs-building-505/`, `landmarks/mhs-building-507/`, `landmarks/te-putahi-tangata/`, `landmarks/george-mason-biology/`, `landmarks/2-6-park-ave/`, `landmarks/building-114/`, `landmarks/67-symonds-street/`, `landmarks/fine-arts-studio-block-431/`, `landmarks/fine-arts-studio-block-433/`, `landmarks/58-symonds-street/`, `landmarks/security-409/`, `landmarks/building-903/` and `landmarks/structures-hall/`; the heights and roofs of the measured massings, in `landmarks/measured/buildings/` | Sourced from LINZ and licensed by Regional Software Holdings Limited for re-use under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([LINZ's attribution page](https://www.linz.govt.nz/products-services/data/licensing-and-using-data/attributing-elevation-or-aerial-imagery-data)). Only the measured sizes are published, in the landmark's config and `parts/common.js` and in the measured massings' data files; the tiles stay on the computer that fetched them. |
| Google Street View, through the Map Tiles API | Photographs the models of the Clock Tower, Old Government House, the General Library, Old Choral Hall, Maclaurin Chapel, the Clock Tower East Wing, 9 Eden Crescent, 15 Eden Crescent, the Fisher Building, the Thomas Building Extension, the Kenneth Myers Centre, the Thomas Building and the Music School were compared with while they were drawn, and the heights of the Kenneth Myers Centre's west part were measured in | © Google. Used as references only: never published, traced or sampled, and kept on the computer that fetched them. |
| A photograph of the Kate Edger Information Commons from Alfred Street | The look its model was compared with while it was drawn, and the heights of its screens, glazing, mesh panels and shopfront toward Alfred Street and of the lower edge of its end over the sunken court, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of the Humanities Building from its courtyard | The look its model was compared with while it was drawn, and the upper edge of its top brick band, the sill of its lowest windows and the sides of its entrance on its face to the courtyard, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of building 302 of the Science Centre from the street corner to its south | The look its model was compared with while it was drawn, and the edges of its glazed corner, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of building 303 of the Science Centre from its street | The look its model was compared with while it was drawn, and two heights on its face estimated with it as a reference: the gaps between its bands, and its lowest band's bottom | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of building 303S of the Science Centre from its street to the south-east | The look its model was compared with while it was drawn, and, as a reference, the storeys' height on its south-east end and the places of the fins on its face to the street | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of 49 Symonds Street from Symonds Street to its east | The look its model was compared with while it was drawn, and, as a reference, the heights of the white band along its top, its dark base and its windows and its windows' widths and places, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Okareta from the footpath before it | The look its model was compared with while it was drawn, and, as a reference, the places and heights of its windows, its door, its bay's face and its verandah, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of building 501 of the M&HS Building from the plaza to its east | The look its model was compared with while it was drawn, and, as a reference, the heights of its crown's eave and band, the set-back of its shaft under the crown, the top and floors of the glazed link beside it and its strip of windows, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of building 502 of the M&HS Building from the street to its north-east | The look its model was compared with while it was drawn, and, as a reference, the dark skirt round its roof, whose foot the LiDAR gives, and the edge of its east end's glazed strip, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of building 507 of the M&HS Building from across the street to its east-south-east | The look its model was compared with while it was drawn, and, as a reference, the underside of its street face's finned upper storeys and the foot of its canopy's fascia, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Te Pūtahi Tangata from the street to its north-west | The look its model was compared with while it was drawn, and, as a reference, the depth of its folded roof's plates at the front and of its canopy, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of the George Mason Biology Building from the street to its south-east | The look its model was compared with while it was drawn, and, as a reference, the sizes and places of the windows of its south-east end and its pilasters' width, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of building 505 of the M&HS Building from the main road to its north-east | The look its model was compared with while it was drawn, and, as a reference, its north face's storeys, how far its glazing stands behind its fins and louvres, the fins' top and the louvres' spacing, where its end bay and the white wall at its north-east corner stop, the ground floor's set-back and its columns there, the end bay's windows and their frames, the east face's glass and its foot, and the glazed front and the link under their grey bands, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Building 114 from the car park to its south-west | The look its model was compared with while it was drawn, and, as a reference, its upper window band and mullions, its floor band, its ground storey's windows and posts, its stair tower's frames, doors and steps, and its eave's underside, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of 67 Symonds Street from the street to its south-east | The look its model was compared with while it was drawn, and, as a reference, its windows, its curved bay's dark bands and its louvred panels on its south and east faces, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Fine Arts Studio Block 431 from the car park at the west end of the lane to its south | The look its model was compared with while it was drawn, and, as a reference, its south face's columns, the heights of its rows of windows and the places of its roller doors, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Fine Arts Studio Block 431's east entrance | That its stair tower and the canopy over its entrance are glass; no size is taken from it | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Building 903 from the road to its south-east | The look its model was compared with while it was drawn, and, as a reference, its clad storeys' windows and frames, its glazed storeys' plinth, piers and mullions and their place behind the forward face, the canopies' depth and the depth of the roof under the step, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Structures Hall from an open lot to its south | The look its model was compared with while it was drawn, and, as a reference, its south face's glazing, bands, mullions, fascia and frames, its ground storey's windows, door, entrance, piers and braces and its stacks' bands, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Fine Arts Studio Block 433 from the road at its west-south-west end | The look its model was compared with while it was drawn, and, as a reference, the height of its red ground storey, its glazing's mullions, floor bands and coloured panels, the place of its end wall, its end's grey bay, doors and windows, its balconies' fronts and its outside stair, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of 58 Symonds Street from the ground to its north | The look its model was compared with while it was drawn, and, as a reference, the depth of its slab bands, its window wall's place behind them, its sill panels, mullions and louvres, its corner columns and piers, and its dark ground storey, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Security from the court to its south | The look its model was compared with while it was drawn, and, as a reference, the width of its chamfered corner, its band's underside, its ground storey's glazing and its place behind the band, its columns, its deck, the deck's railing and its steps, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of 2-6 Park Ave from the footpath of Park Avenue | The look its model was compared with while it was drawn, and, as a reference, its balconies' slabs' depth and their rails' bars and posts, the glazing behind them on the east face and its ground storey's brick and windows, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Architecture - West from the paved level to its north | The look its model was compared with while it was drawn, and, as a reference, the storeys' height and the parapets and windows on its north-east faces | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Auckland Bioengineering House from Symonds Street to its north-west | The look its model was compared with while it was drawn, and the place of the second stone fin on its north face, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Architecture - East from a paved deck above its raised terrace | The look its model was compared with while it was drawn, and, as a reference, the storeys' height and the parapets, windows and dormers on its faces to the terrace | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| A photograph of Building 907 from the street to its west-south-west | The look its model was compared with while it was drawn, and, as a reference, the places and heights of the band of glazing on the hall's end and of the annex's windows and doors, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| Auckland Central 0.06 m Urban Aerial Photos (2023), tiles `BA32_2000_*` of LINZ's imagery on AWS | The plan of the Kenneth Myers Centre's west part (820), where the 2024 LiDAR holds temporary works, measured for its model in `landmarks/kenneth-myers-centre/`; for the Kate Edger Information Commons (315), where its end over the sunken court ends and that its roof light is glass; for the Humanities Building (206), that its roofs are red clay tiles but for the two flat roofs in the angle of its L, which are grey; for building 302 of the Science Centre (302), that its roofs are grey; for building 303 of the Science Centre (303), that the roofs of its range along the street and of its slab are near white; for building 303S of the Science Centre (303S), that its roofs are grey; for Building 907 (907), that its roofs are near white; for 49 Symonds Street (620), that the flat top of the mansard on its roof is pale; for Okareta (215), that its roofs are grey; for buildings 501, 502, 505 and 507 of the M&HS Building (501, 502, 505, 507), that their roofs are grey; for Te Pūtahi Tangata (201), that its roofs are grey, with strips of glazing and a planted part on the hall's; for the George Mason Biology Building (106), that its roofs and its attic are grey; for Building 114 (114), that its roofs are light grey; for 67 Symonds Street (619), that its roofs are mid-grey; for Fine Arts Studio Block 431 (431), that its roofs are light grey; for Fine Arts Studio Block 433 (433), that its vault is light grey; for 58 Symonds Street (435), that its roofs are grey but for its core's, which is plum; for Security (409), that its roofs are light grey; for Building 903 (903), that its roofs are light grey; for Structures Hall (906), that its roofs are light grey; for 2-6 Park Ave (529), that its raised part's roof is red | Sourced from LINZ and licensed by Auckland Council for re-use under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([LINZ's attribution page](https://www.linz.govt.nz/products-services/data/licensing-and-using-data/attributing-elevation-or-aerial-imagery-data)). Only the measured sizes are published, in the landmark's `parts/common.js`; the tiles stay on the computer that fetched them. |
| A photograph of the Sir Owen G Glenn Building from the north edge of its plaza | The look its model was compared with while it was drawn, and, as a reference, the heights of the bands of glass, spandrels and louvres on its curved wing, estimated in it through a camera fitted to the LiDAR | Used as a reference only: never published, traced or sampled, and kept on the maintainer's computer. |
| [Open-Meteo](https://open-meteo.com/) | Current weather in Auckland (temperature, cloud, rain, wind), fetched by the visitor's browser | [CC BY 4.0](https://open-meteo.com/en/licence) |
| ["Animated Human" by Quaternius](https://opengameart.org/content/animated-human-low-poly) | The walker's body and its idle, walk and run, in `public/models/walker.glb` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), public domain. Downloaded once, on 2026-10-16. |

**AUT World Model** (`/aut/`) uses four of these sources and nothing of AUT's own. OpenStreetMap
gives the buildings of AUT's City, North and South campuses, picked by their `operator` tag and
AUT's building code, with their names, codes, outlines and, where tagged, heights, and the city
round them; `public/data/aut/campus.json` is derived from the committed snapshots of its three areas (the City
Campus from the same snapshot as the University's), `context.json` from that one, and `context/north.json` and `context/south.json` from the snapshots of
those two campuses, all under the ODbL. The LINZ 8 m elevation model gives the ground (`public/data/aut/terrain/`), under CC BY 3.0
NZ. Open-Meteo gives the weather at the City Campus, and Quaternius's figure is the walker's body.
AUT's rooms, class times, semester dates and course list wait for AUT's permission, and its floor
plans for a written agreement with MazeMap: see [docs/schools/aut.md](schools/aut.md).

**VUW World Model** (`/vuw/`) uses the same four sources and nothing of VUW's own. OpenStreetMap
gives the buildings of the Kelburn, Pipitea and Te Aro campuses, picked by their `operator` and
`building=university` tags, with their names, outlines and, where tagged, heights, and the streets
round them, from the snapshots of its three areas, `data/raw/osm/context-vuw-kelburn.json`,
`context-vuw-pipitea.json` and `context-vuw-te-aro.json`; `public/data/vuw/campus.json`,
`context.json` and `context/` are under the ODbL. The LINZ 8 m elevation model gives the ground
(`public/data/vuw/terrain/`), under CC BY 3.0 NZ. Open-Meteo gives the weather at the Kelburn Campus, and Quaternius's figure is the walker's
body. VUW's room list and course list wait
for the maintainer's reading of VUW's copyright terms, and its class times and key dates sit in
parts of its site that its `robots.txt` disallows: see [docs/schools/vuw.md](schools/vuw.md).

**Otago World Model** (`/otago/`) uses the same four sources and nothing of the University of
Otago's own. OpenStreetMap gives the buildings of the Dunedin and Christchurch campuses, picked by
their `operator` and `building=university` tags, with their names, outlines and, where tagged,
heights, and the streets round them, from the snapshots of its two areas
(`data/raw/osm/context-otago-dunedin.json` and `context-otago-christchurch.json`);
`public/data/otago/campus.json`, `context.json` and `context/` are under the ODbL. The LINZ 8 m
elevation model gives the ground (`public/data/otago/terrain/`), under CC BY 3.0 NZ. Open-Meteo
gives the weather at the Dunedin campus, and Quaternius's figure is the walker's body. Otago's
campus map, room list, key dates and paper pages are on its main website, which refused the
project's first request to it; its class times answer only on its own network: see
[docs/schools/otago.md](schools/otago.md).

**UC World Model** (`/uc/`) uses the same four sources and nothing of the University of
Canterbury's own. OpenStreetMap gives the buildings of the Ilam and Dovedale campuses and of the
Arts Centre city location, picked by their `operator` and `building=university` tags, with their
names, outlines and, where tagged, heights, and the streets round them, from the snapshots of its
three areas (`data/raw/osm/context-uc-ilam.json`, `context-uc-dovedale.json` and
`context-uc-arts-centre.json`); `public/data/uc/campus.json`, `context.json` and `context/` are
under the ODbL. The LINZ 8 m elevation model gives the ground (`public/data/uc/terrain/`), under
CC BY 3.0 NZ. Open-Meteo gives the weather at the Ilam campus,
and Quaternius's figure is the walker's body. UC's copyright page asks for its written permission
before material on its webpages is copied, which holds back its rooms, key dates and course list,
and its timetable planner is on a site whose `robots.txt` disallows every automated visitor: see
[docs/schools/uc.md](schools/uc.md).

**Massey World Model** (`/massey/`) uses the same four sources and nothing of Massey University's
own. OpenStreetMap gives the buildings of the Manawatū, Auckland and Wellington campuses, picked by
their `operator`, `building=university` and `amenity=university` tags, or a name or an address that
says Massey,
with their names, outlines and, where tagged, heights, and the streets round them, from the
snapshots of its three areas (`data/raw/osm/context-massey-manawatu.json`, `context-massey-auckland.json`
and `context-massey-wellington.json`); `public/data/massey/campus.json`, `context.json` and
`context/` are under the ODbL. The LINZ 8 m elevation model gives the ground
(`public/data/massey/terrain/`), under CC BY 3.0 NZ. Open-Meteo gives the weather at the Manawatū
campus, and Quaternius's figure is the walker's body. Massey publishes no room outlines the site
could find, and its class timetable is behind a sign-in; its key dates and course list are open
for non-commercial use but are not read yet: see [docs/schools/massey.md](schools/massey.md).

**Waikato World Model** (`/waikato/`) uses the same four sources and one of the University of
Waikato's own: its Hamilton campus map. OpenStreetMap gives the buildings of the Hamilton campus,
with their names, outlines and, where tagged, heights, and the streets round them, from the snapshot
of its one area (`data/raw/osm/context-waikato-hamilton.json`); `public/data/waikato/campus.json`
and `context.json` are under the ODbL. Which of those buildings are the University's comes from the
University's Hamilton campus map (version Q1 2025), which the site's maintainer downloaded in their
own browser and gave the project on 2026-10-28: a table in `src/schools/waikato/school.ts` ties each
building to the map's block, and the 17 buildings OpenStreetMap leaves unnamed are called by the
map's block codes. The map is the University of Waikato's and is not in the repository; About lists
it with the other sources. The LINZ 8 m elevation model gives the ground
(`public/data/waikato/terrain/`), under CC BY 3.0 NZ. Open-Meteo gives the weather at the Hamilton
campus, and Quaternius's figure is the walker's body. Waikato's main website, which holds its
campus maps, key dates and paper pages, is closed to this project by its `robots.txt`, so no
agent of the project reads it: see [docs/schools/waikato.md](schools/waikato.md).

**Lincoln World Model** (`/lincoln/`) uses the same four sources and nothing of Lincoln University's
own. OpenStreetMap gives the buildings of the Lincoln campus, and only the ones it tags as the
University's, by their `operator` tag (`Lincoln University`) or `building=university`, are shown as
the University's, with their names, outlines and, where tagged, heights; every other building on
the campus, and the streets round it, are drawn as surroundings, from the snapshot of its one area
(`data/raw/osm/context-lincoln.json`); `public/data/lincoln/campus.json` and `context.json` are
under the ODbL. The LINZ 8 m elevation model gives the ground (`public/data/lincoln/terrain/`),
under CC BY 3.0 NZ. Open-Meteo gives the weather at the Lincoln campus, and Quaternius's figure is
the walker's body. Lincoln's main website, which holds its campus maps, key dates and course pages,
is closed to this project by its `robots.txt`, so no agent of the project reads it: see
[docs/schools/lincoln.md](schools/lincoln.md).

**NJU World Model** (`/nju/`) is the first school outside New Zealand. OpenStreetMap gives the
buildings of Nanjing University's Xianlin, Gulou and Pukou campuses, from the snapshots of its three
areas (`data/raw/osm/context-nju-xianlin.json`, `context-nju-gulou.json` and
`context-nju-pukou.json`). OpenStreetMap ties almost none of them to the University by its tags,
so a building is shown as the University's when the middle of its outline lies inside the grounds
OpenStreetMap maps for its campus (`amenity=university`) and it has a name; every other building,
and the streets round them, are drawn as surroundings. `public/data/nju/campus.json`, `context.json`
and `context/` are under the ODbL. The ground comes from the AWS Terrain Tiles, which over Nanjing
hold NASA's Shuttle Radar Topography Mission (SRTM, about 30 m) with GMTED2010 beside it on some
tiles, both courtesy of the U.S. Geological Survey and in the public domain
(`public/data/nju/terrain/`). The semester dates come from one source of the University's own: its
calendar for 2026-2027, a PDF on its undergraduate office's site (`jw.nju.edu.cn`), transcribed by
hand into `data/nju/academic-calendar.json`; the PDF stays outside the repository. Open-Meteo gives
the weather at the Xianlin campus, and Quaternius's figure is the walker's body. The University's
timetable and programmes are published as PDF files too, but the site does not use them for now,
and no source gives floors or rooms: see [docs/schools/nju.md](schools/nju.md).

Snapshot dates are shown in About, on the page at the site's root, and recorded in `public/data/uoa/meta.json`,
`public/data/aut/meta.json`, `public/data/vuw/meta.json`, `public/data/otago/meta.json`,
`public/data/uc/meta.json`, `public/data/massey/meta.json`, `public/data/waikato/meta.json`,
`public/data/lincoln/meta.json` and `public/data/nju/meta.json`.

The **code** is under the MIT licence (see `LICENSE`). That licence does not cover the data above;
`NOTICE` says so too, beside the licence.

If you represent the University and would like something changed or removed, please open an issue.
