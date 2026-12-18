# Nanjing University (南京大学, NJU): public campus data

Recon for a possible port, done on 2026-12-11, 22:35–22:46 UTC (2026-12-12 in New Zealand), by the
method in [RECON.md](../../.claude/skills/campus-world-model/RECON.md). It records what NJU
publishes without a sign-in, and on what terms. No fetch script and no data file comes with it; the
files read are kept by the contributor and are not committed anywhere. Since the recon, a port in a
repository of its own was built from it ("A port outside this repository", below). On 2026-12-17
the maintainer decided in #194 that the school comes onto this site at `/nju/`, in the Buildings
form, **without the timetable for now** ("Decided", below). The rest of this report is the recon as
it was done, with three numbers corrected on 2026-12-18 and marked where they stand.

Path name if the school is added: `/nju/` (web domain `nju.edu.cn`). Time zone: Asia/Shanghai.
Interface language of the sources: Chinese.

## A port outside this repository (2026-12-16)

A contributor (whrcn) ported the project to NJU in a repository of their own, starting from this
repository at `6b1d651`: <https://github.com/whrcn/demo_school_map>, shown at
<https://whrcn.github.io/demo_school_map/nju/>. It is not part of this site. What it found, for
the decision in #194:

- **Form: Buildings.** OpenStreetMap snapshots of Xianlin, Gulou and Pukou, 16 terrain tiles and
  the calendar. The timetable and the programmes are not read in.
- **Whose a building is.** Of the 691 buildings in the three snapshots one carries `operator`
  (杜厦图书馆, `relation/14737621`, `operator=南京大学`) and none a `ref`, so the port's rule is: a
  building is the University's when its centre lies inside the campus grounds OpenStreetMap maps
  (`amenity=university`) and it has a name. Of 336 candidates, 174 are taken (Xianlin 86, Gulou 78,
  Pukou 10); 162 stay in the surroundings: 79 homes or guest houses, 79 with no name, 3 that start
  above the ground, 1 with an outline in two rings. Heights: 2 from a `height` tag, 42 from levels,
  130 at a default.
- **Shared code it changed.** The rule's `campuses` gained a `grounds` field, read by
  `scripts/lib/osm-buildings.ts`, and the Overpass query fetches the grounds. The other changes to
  shared code are not listed here; a pull request that brings the school in would list them.
- **40 buildings drawn in detail** (`landmarks/`, 24 at Xianlin, 16 at Gulou). They are **not
  measured**: Nanjing has no open LiDAR, so each plan is OpenStreetMap's outline and each height is
  estimated from photographs (Wikimedia Commons and Street View, compared with, not traced or
  published), and each building's card says what is estimated or unseen. This does not meet
  "Measure, don't guess" as the landmark skill states it. They also added 15 colours to
  `landmarks/kit/materials.js`.

## Verdicts

| Layer | Verdict | What decided it |
| --- | --- | --- |
| 1. Footprints | usable (Gulou, Xianlin, Pukou); not published for Suzhou | Two Overpass requests. OpenStreetMap has a campus outline for each of four campuses and 336 buildings inside three of them: Gulou 133 (118 named), Xianlin 160 (116 named, 70 with `building:levels`), Pukou 43 (10 named). The Suzhou outline holds no building. ODbL |
| 2. Indoor | not found on the routes tried | The campus map the home page links to is a krpano panorama tour ("VR云游览"), with no building or room data in its requests. No room directory and no floor plans found. The service hall (`ehall`) answers every path, `robots.txt` included, with a redirect to the login |
| 3. Timetable | usable, with conditions (below). **Not used for now**: the maintainer's decision of 2026-12-17; the site shows no classes for NJU | The undergraduate office publishes the whole undergraduate timetable of each semester as PDFs on an open page: 64 files for 2026-27 semester 1. Two were read: both have a text layer with course code, title, day, periods, weeks and room code (`仙Ⅱ-306`, `逸A-117`, `新教-204`) |
| 4. Calendar | usable | One PDF, "南京大学2026-2027学年校历" (2 pages, images only, read by eye): both semesters, teaching weeks, exam weeks, holidays, and the official table of the 11 periods |
| 5. Subjects and courses | usable | The 2025 programmes of all 35 schools and 8 first-year classes, 43 PDFs on one page. The one read (Computer Science, 66 pages) has tables of course code, title, credits and term: 163 distinct codes. The timetable PDFs name their courses too |
| 6. Ground heights | usable, coarse | AWS Terrain Tiles over Gulou and Xianlin are built from `srtm/N32E118.tif` only: SRTM, about 30 m, a surface model. The Gulou tile's lowest value is −20 m, which is not real ground |

## Campuses

| Campus | OpenStreetMap outline | Centre | In the timetable |
| --- | --- | --- | --- |
| 仙林 Xianlin (main, 仙林大道163号) | `way/89910837` | 32.1197, 118.9531 | yes |
| 鼓楼 Gulou (汉口路22号) | `way/88779953` | 32.0566, 118.7736 | yes |
| 苏州 Suzhou (太湖大道1520号) | `way/887836372` | 31.3532, 120.3794 | yes (`苏教A103`) |
| 浦口 Pukou (学府路8号) | `way/89782182` | 32.1801, 118.7008 | no |

Gulou and Xianlin are about 18 km apart by the centres above (corrected on 2026-12-18; it said
17), Suzhou is 170 km away: each is an area of its own.

## What the site could do

The sources would carry the form **Rooms by code**: buildings from OpenStreetMap, rooms from the
timetable's location text, every floor inferred from the room number and labelled so. No room
outlines. **The timetable is not used for now**, so the school goes on the site in the
**Buildings** form: buildings, ground and calendar, with no rooms and no classes.

The building prefixes of the room codes match named OpenStreetMap buildings: `仙Ⅰ` and `仙Ⅱ` are
公共教学楼一区 and 二区 at Xianlin, `逸A/B/C` is 逸夫楼, `新教` is 新教学楼 and `教` is 教学楼 at
Gulou. In the university-wide file (375 class rows) 95 distinct room codes of the form
`prefix-number` appear: 仙Ⅰ 33, 新教 22, 仙Ⅱ 15, 逸B 9, 费A 6, 逸A 4, 逸C 3, and 环C, 教 and 费B
once each. (Counted again on 2026-12-18 from the file's saved text; the report said 94 and gave
parts that added up to 93. One code is written `仙I-525` with a Latin I and is counted with 仙Ⅰ.
Three more matches, `Ⅰ-104`, `Ⅰ-306` and `Ⅰ-309`, have lost their first character and are not
counted. Suzhou's codes have no hyphen, as `苏教A103`, and are not counted.) 费A and 费B are not
matched to a building yet. The table from prefix to building has to be made by hand and checked
against the map.

## Layer 3 in detail

Not used for now (the maintainer, 2026-12-17): the PDFs are a new data source, they need a PDF
reader, and the only terms found say "All Rights Reserved". This section stays as the record for
when the question is opened again, which the maintainer put at the semester 2 files, with all 64
files checked for their layout.

Page: `https://jw.nju.edu.cn/cd/51/c26263a838993/page.htm`, "南京大学2026-2027学年第一学期本科生课程表",
dated 2026-07-10, some files updated up to 2026-09-17. It says the files hold course name, type,
weekly hours, credits, time, class size and teacher, for Gulou, Xianlin and Suzhou.

Two layouts, from the two files read:

- **Rows** (the university-wide file, 32 pages, made by iText): number, course code, title and
  section, type, credits, hours, class size, time (`周二 9-11 2-18周`), room, teacher, campus. One
  row per class meeting; 375 rows, 375 time strings.
- **Grid** (Computer Science at Xianlin, 16 pages, made from Word): per year group, a course list
  (title, code, type, credits, teacher), then a week grid with course title, section and room in
  each cell. Harder to parse: a cell's text wraps across lines and the code is only in the list.

Conditions on the verdict:

1. **Not the live state.** The page says times, rooms and teachers may change until two or three
   weeks into the semester, and that the service hall is authoritative. The site would show the
   timetable "as published on <date>".
2. **People.** Teacher names and class sizes are in every file; they are dropped at parse time.
3. **Terms.** The only terms line found is on the home page: "Copyright © Nanjing University All
   Rights Reserved". The undergraduate office's pages say "南京大学本科生院版权所有". No page was
   found that allows or forbids reuse. The site would publish facts (codes, titles, times, rooms),
   not the documents.
4. **Only two of 64 files were read.** How many use the grid layout is not known.
5. **PDF text.** The repo has no PDF reader: a new dependency, or `pdftotext` run by the
   maintainer, is a gate.
6. **Timing.** Semester 1 teaching ends on 2026-12-27. The semester 2 files (teaching from
   2027-02-22) were not on the site on the day of the recon; the 2025-26 semester 2 files exist,
   so they are likely to come.

Other routes, each tried once: `ehall.nju.edu.cn` (302 to `authserver.nju.edu.cn/authserver/login`,
closed), `xk.nju.edu.cn` and `elite.nju.edu.cn` (no connection). GitHub projects found
(`hexclover/nju-kbparse`, `Ianzb/NJUScheduleX_Android`, `Fallforgotten/nju-timetable-desktop`,
`njuwuyuxin/CourseGrabber`) all read the student's own timetable after a login. No official API
found.

## Layer 4: the calendar, transcribed by eye

Source: `https://jw.nju.edu.cn/qxnjxxl/list.htm` → "南京大学2026-2027学年校历.pdf", issued by 南京大学办公室,
April 2026.

| | Semester 1 | Semester 2 |
| --- | --- | --- |
| Whole | 2026-08-24 to 2027-01-10 (20 weeks) | 2027-02-22 to 2027-07-04 (19 weeks) |
| Teaching | 2026-08-24 to 2026-12-27 (18 weeks) | 2027-02-22 to 2027-06-20 (17 weeks) |
| Revision and exams | 2026-12-28 to 2027-01-10 | 2027-06-21 to 2027-07-04 |
| Summer school | | 2027-07-05 to 2027-08-01 |

Periods: 1 08:00–08:50, 2 09:00–09:50, 3 10:10–11:00, 4 11:10–12:00, 5 14:00–14:50,
6 15:00–15:50, 7 16:10–17:00, 8 17:10–18:00, 9 18:30–19:20, 10 19:30–20:20, 11 20:30–21:20.

Public holidays move teaching days ("调休"); the calendar refers to a separate notice for them
(a second PDF on the same page, not read).

## Against DESIGN.md, section 12

What [DESIGN.md](DESIGN.md), section 12, asks of a school, item by item, as things stand on
2026-12-18. "The port" is the repository named above; nothing of it is in this repository yet.
Where an item says "not checked", the pull request that adds the school has to show it.

1. **Real sources: met in the port, to be shown here.** Three sources, each open without a
   sign-in: OpenStreetMap (Overpass, one area for each of Xianlin, Gulou and Pukou), AWS Terrain
   Tiles (16 tiles, SRTM), and the University's calendar PDF from `jw.nju.edu.cn`. The port fetches
   them with `scripts/fetch-osm.ts`, `scripts/fetch-terrain.ts` and
   `scripts/schools/nju/fetch-calendar.ts`. The calendar PDF is a source this repository does not
   have yet. The layers not shown: indoor (not found), timetable and courses (not used for now).
2. **Buildings in 3D: met in the port.** 174 buildings on SRTM ground with the city round them.
   Outlines are OpenStreetMap's. Heights: 2 from a `height` tag, 42 from `building:levels`, 130 at
   a default; the 40 drawn in detail have heights estimated from photographs. Whether each card
   names its height's source in the words this item asks for is not checked.
3. **Street Walk: not checked.** The port was made before `2092cb9` and its Street Walk was not
   tried at Xianlin.
4. **Social places: named below, no file yet.** From the Xianlin snapshot of 2026-12-12
   (`context-nju-xianlin.json` in the port). Each element's centre lies inside the campus grounds
   (`way/89910837`).

   | Kind | Name in OpenStreetMap | Element | Tags that say what it is |
   | --- | --- | --- | --- |
   | library | 杜厦图书馆 | `relation/14737621` | `amenity=library`, `operator=南京大学` |
   | student centre | 敬文学生活动中心 | `way/99814435`, and `way/1584012239` with the same name | `building=yes`; the name is all that says student centre |
   | open space (proposed) | 香雪海 | `way/608727860` | `leisure=park` |

   OpenStreetMap names **no square and no lawn** inside the grounds: no `place=square`, no named
   `highway=pedestrian` area, no named grass. The named open places inside the grounds are 香雪海
   (above), 紫云海 (`way/881594562`, `leisure=garden`) and 科源广场 (`way/448907855` and
   `way/448907856`, `landuse=recreation_ground`; a square by its name only, at the north-west
   edge). 藜照湖 (`way/608727939`) is a lake. 啓園 (`way/963943128`, `leisure=garden`,
   `operator=南京大學`) was proposed here first and cannot be used (corrected on 2026-12-18): it is
   the courtyard of 文学院, the inner ring of that building's outline (`relation/2531767`), closed
   on every side, so no walk reaches it and a point in it does not stand on open ground beside a
   building. 香雪海 is proposed in its place; the choice is the maintainer's. A
   figure would start at 杜厦图书馆. A person who knows the campus told the contributor that
   OpenStreetMap's outline of 敬文学生活动中心 is not the building's real shape; the place would
   stand on open ground beside the outline as mapped. Gulou and Pukou were not searched for
   social places.
5. **Its own words and picture: in part.** The port has an overlay in
   `src/schools/nju/locales/`, written before `2092cb9`. There is no `picker.schools.nju` and no
   `docs/thumbs/nju.jpg`.
6. **Tests: not made.** `e2e/schools/common.spec.ts` was not run for NJU, and there is no
   `e2e/schools/nju/` and no `tests/schools/nju/`.

## What the shared code assumes

`docs/schools/DESIGN.md` and `src/shared/time.ts` assume New Zealand: Pacific/Auckland time,
southern seasons, LINZ ground, English. NJU needs Asia/Shanghai, northern seasons, SRTM credit,
Chinese names in search and labels, odd and even weeks (单/双周) and period numbers in the
timetable. These are changes to shared code, beyond a school descriptor.

## robots.txt and terms

| Host | robots.txt | Terms |
| --- | --- | --- |
| `www.nju.edu.cn` | 404 | "Copyright © Nanjing University All Rights Reserved" in the footer |
| `jw.nju.edu.cn` | 404 (body: a "网站维护中" page) | "南京大学本科生院版权所有" in the footer |
| `vr.nju.edu.cn` | 404 | none found |
| `ehall.nju.edu.cn` | 302 to the login | closed |
| `ehallapp.nju.edu.cn` | 404 | not opened further |
| `map.nju.edu.cn` | no DNS | |
| `xk.nju.edu.cn`, `elite.nju.edu.cn` | no connection | |

## Needs the maintainer

Decided on 2026-12-17, in #194:

- A school outside New Zealand goes on the site: NJU at `/nju/`. The changes to shared code
  (Asia/Shanghai time, northern seasons, SRTM ground and its credit, Chinese names) come with the
  school, each one listed in its pull request.
- The 40 buildings drawn without measurements may come, in a pull request of their own, as long as
  each building's card says which sizes are estimated and from what. The 15 colours are reviewed
  there.
- The timetable is not used for now, and with it the PDF reader.

Still open:

- Which open place at Xianlin is the third social place ("Against DESIGN.md, section 12", item 4):
  香雪海 is proposed.
- The timetable PDFs as a new data source (gate), their terms, and a PDF reader (gate:
  dependency), when the question is opened again.
- Nothing was sent to the University, and nothing should be without the maintainer.

## Request log

About 57 requests sent in all (corrected on 2026-12-18; it said 56). `requests.jsonl` holds the browser's requests, sent and blocked,
and the later `curl` ones; the first `curl` requests (`robots.txt` of `www` and `jw`, the first
Overpass attempts) are in this table only.

| Host | Sent | What |
| --- | --- | --- |
| `vr.nju.edu.cn` | 27 | `robots.txt` (302, then 404), then the tour's landing page with its scripts, styles and images. One third-party image blocked (`cdn.dcloud.net.cn`) |
| `jw.nju.edu.cn` | 16 | Counted again from the log on 2026-12-18 (it said 15, with a list that added up to 13). `robots.txt` 5 times (once by `curl`, 4 times by the browser, which reads it at the start of a run); 7 pages: `main.htm`, the list `24809/list.htm`, the calendar list, the programme list and two programme pages, the timetable page; 4 PDFs: calendar (3.5 MB), Computer Science programme (3.8 MB), Computer Science Xianlin timetable (1.6 MB), university-wide timetable (0.6 MB) |
| `www.nju.edu.cn` | 2 | `robots.txt` (404), home page (200, 316 kB) |
| `overpass-api.de` | 4 | Two 502 "at capacity", then `q1.overpass` (campus outlines, 9 kB) and `q2.overpass` (buildings in the four outlines, tags and centres only, 67 kB) |
| `overpass.private.coffee`, `overpass.kumi.systems` | 1 each | 200 with an HTML error, "open64: 2 No such file or directory … osm3s_osm_base" |
| `s3.amazonaws.com` | 2 | terrain tiles `14/13597/6650` (Gulou) and `14/13605/6647` (Xianlin) |
| `ehall`, `ehallapp`, `xk`, `elite` | 1 each | `robots.txt` only: 302 to login, 404, no connection, no connection |
