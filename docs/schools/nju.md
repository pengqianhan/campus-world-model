# Nanjing University (南京大学, NJU): public campus data

Recon for a possible port, done on 2026-12-11, 22:35–22:46 UTC (2026-12-12 in New Zealand), by the
method in [RECON.md](../../.claude/skills/campus-world-model/RECON.md). It records what NJU
publishes without a sign-in, and on what terms. No fetch script and no data file comes with it; the
files read are kept by the contributor and are not committed anywhere. Issue #194 asks whether the
school goes on this site. Since the recon, a port in a repository of its own was built from it
("A port outside this repository", below). The rest of this report is the recon as it was done.

Path name if the school is added: `/nju/` (web domain `nju.edu.cn`). Time zone: Asia/Shanghai.
Interface language of the sources: Chinese.

## A port outside this repository (2026-12-16)

A contributor (whrcn) ported the project to NJU in a repository of their own, starting from this
repository at `6b1d651`: <https://github.com/whrcn/demo_school_map>, shown at
<https://whrcn.github.io/demo_school_map/nju/>. It is not part of this site. What it found, for
the decision in #194:

- **Form: Buildings.** OpenStreetMap snapshots of Xianlin, Gulou and Pukou, 16 terrain tiles and
  the calendar. The timetable and the programmes are not read in.
- **Whose a building is.** No building carries `operator` or `ref`, so the port's rule is: a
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
| 3. Timetable | usable, with conditions (below) | The undergraduate office publishes the whole undergraduate timetable of each semester as PDFs on an open page: 64 files for 2026-27 semester 1. Two were read: both have a text layer with course code, title, day, periods, weeks and room code (`仙Ⅱ-306`, `逸A-117`, `新教-204`) |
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

Gulou and Xianlin are 17 km apart, Suzhou is 170 km away: each is an area of its own.

## What the site could do

The form is **Rooms by code**: buildings from OpenStreetMap, rooms from the timetable's location
text, every floor inferred from the room number and labelled so. No room outlines.

The building prefixes of the room codes match named OpenStreetMap buildings: `仙Ⅰ` and `仙Ⅱ` are
公共教学楼一区 and 二区 at Xianlin, `逸A/B/C` is 逸夫楼, `新教` is 新教学楼 and `教` is 教学楼 at
Gulou. In the university-wide file (375 class rows) 94 distinct room codes appear, in these
buildings: 仙Ⅰ 33, 新教 23, 仙Ⅱ 15, 逸B 9, 逸A 5, 逸C 3, and five others once each. The table
from prefix to building has to be made by hand and checked against the map.

## Layer 3 in detail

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

- Whether a school outside New Zealand goes on the site at all (#194), or stays a port in a
  repository of its own listed in `src/worlds/worlds.json` (#195 offers it for that list).
- If it goes on the site: whether the 40 buildings drawn without measurements may come with it, and
  the 15 colours they added to the shared kit.
- The timetable PDFs as a new data source (gate), and the terms question above.
- A PDF reader (gate: dependency).
- Nothing was sent to the University, and nothing should be without the maintainer.

## Request log

About 56 requests sent in all. `requests.jsonl` holds the browser's requests, sent and blocked,
and the later `curl` ones; the first `curl` requests (`robots.txt` of `www` and `jw`, the first
Overpass attempts) are in this table only.

| Host | Sent | What |
| --- | --- | --- |
| `vr.nju.edu.cn` | 27 | `robots.txt` (302, then 404), then the tour's landing page with its scripts, styles and images. One third-party image blocked (`cdn.dcloud.net.cn`) |
| `jw.nju.edu.cn` | 15 | `robots.txt` twice; `main.htm`; calendar list and calendar page; programme list and two programme pages; the timetable page; 4 PDFs: calendar (3.5 MB), Computer Science programme (3.8 MB), Computer Science Xianlin timetable (1.6 MB), university-wide timetable (0.6 MB) |
| `www.nju.edu.cn` | 2 | `robots.txt` (404), home page (200, 316 kB) |
| `overpass-api.de` | 4 | Two 502 "at capacity", then `q1.overpass` (campus outlines, 9 kB) and `q2.overpass` (buildings in the four outlines, tags and centres only, 67 kB) |
| `overpass.private.coffee`, `overpass.kumi.systems` | 1 each | 200 with an HTML error, "open64: 2 No such file or directory … osm3s_osm_base" |
| `s3.amazonaws.com` | 2 | terrain tiles `14/13597/6650` (Gulou) and `14/13605/6647` (Xianlin) |
| `ehall`, `ehallapp`, `xk`, `elite` | 1 each | `robots.txt` only: 302 to login, 404, no connection, no connection |
