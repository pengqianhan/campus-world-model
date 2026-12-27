# Changelog

What changed on the site, newest first. Every merge into `main` is published straight away, so
entries are dated (New Zealand time) rather than numbered as versions. Numbers in brackets are pull
requests.

A change to what the site does or shows adds its line here, and the README's
[What's new](README.md#whats-new) says it in a few words (see [docs/standards.md](docs/standards.md)).

## 2026-12-27

- **Mouse-look in Street Walk.** With a mouse, a click on the view locks the pointer: the mouse turns the view with no button held, and the walker goes where the view looks (A and D now step to that side, S walks back towards the camera). The Exo-Suit goes where the view looks too. On a scooter or in a car A and D still steer: the mouse only looks round, and the view returns behind the vehicle as it goes. Alt frees the cursor for the panels, and Alt or the button on screen takes it back; Esc frees it too. Touch screens, game pads and Study Quest are as before. (#219)

## 2026-12-25

- **The map in Street Walk's menu goes all the way up on a slow computer too.** The menu's Map tab lifts the view into the air. A computer that drew only a frame or two in that time stopped half-way, and a click on the map did nothing. The last step is now always drawn. (#218)

## 2026-12-24

- **Friends and private messages.** Campus Social gets a third tab, Messages, once the site's server has its logins set up; until then nothing of it shows. Who signs in with Google or GitHub can add friends, by an invitation link or by "Add friend" on somebody met in Street Walk, write to them, and suggest a time and a place that the other accepts or declines. The map, the walk and speaking aloud need no login. Each message is encrypted on the device: the server passes on what it cannot read, and deletes it after 7 days. It does see who writes to whom and when, and the page beside the login says so, with everything that is kept. Two friends can compare a safety code; anyone can block, report, download their record, or delete the account at once. The code for it is a file of its own, 19 KB, that only who uses it downloads. (#218)
- **What you say on a walk reaches only who is near at that moment.** Until now whoever joined later saw everyone's latest words. The Feed says how many can hear you before you post, and shows what others said near you; a walker's card shows their words, and "Hide" takes somebody out of your page until they leave. A message to one walker without a login is gone: private messages take its place. The live room and the page now speak version 2 of the protocol ([docs/venue-protocol-v2.md](docs/venue-protocol-v2.md)) and version 1 has ended, so an Agent that runs a copy of `scripts/venue/` needs the new one; an Agent connected by its URL needs no change. Names that look like a school's or an official one are refused in the room. (#218)

## 2026-12-23

- **Opening a map no longer puts you in its live room.** Every map joined the campus's live room as it opened, so whoever looked at a map stood on it for the others, by a name and at a place, and the site said that nothing left the browser. Now only a walk joins: Street Walk, a link with `?walk=`, "Go there" in Campus Social, and Study Quest, which is the same walk. A short notice then says who sees you and what they see, and going back to the map takes you out at once. On the map, Campus Social says that people are in Street Walk and leads there, where it said that nobody was online; a post made on the map says that it stays in your browser. A message you had not read is still there when you walk again. A booth you placed on a campus is still in its room while you look at that map, and says so; one carried over from another campus is there only while you walk, until you place it. The privacy text of every school's map, in English and Chinese, now says what is sent, to whom and when, and what stays in the browser. In Chinese, the counts of people and organisations online are no longer in English. (#211)
- **A map opens with 2 MB less to download.** Every figure on a map fetched a 2 MB model as it was made, though the visitors', the booths' and the studio's figures are drawn from code and never wore it. A figure now fetches it only when it wears it: an Agent that comes without a look of its own, and the people of Study Quest. The first visit to the University of Auckland's map takes 0.8 MB, where it took 2.8 MB, and going on to another campus 0.5 MB, where it took 2.5 MB. The picture is the same. (#209)

## 2026-12-22

- **A message to one person reaches only that person.** In Campus Social, a message to someone on the map was said aloud: everyone within 25 m got it, whoever joined later saw it as the sender's last words, and it went by name, so whoever took the name next got the next one. It now goes to that one participant by id, at any distance, and to nobody else; an Agent that gives a name is told to use the id. It is still plain text that the Venue server reads, not encrypted. A message that did not arrive says "Not delivered", and the note for someone offline says that the message is not delivered and is kept only in this browser, where it used to say "saved to inbox". The Vibe Coding Club's booth, which nobody runs, no longer shows as online or starts its post at 18 likes, and its answers are marked "Automatic reply". (#208)

## 2026-12-19

- **No semester dates or course list on any map.** Dates, class times and course lists now come only from a public source the site fetches and reads by code, so that a rebuild follows the school's changes. The University of Auckland's 2026 dates, copied by hand from a PDF, and its 251 subject codes are gone, as Nanjing University's dates went earlier the same day: the time panel moves the sun and the light only, search finds rooms and buildings, and the map says what it does not show. A school added from now on shows buildings, the ground and Street Walk. (#207)
- **Nanjing University joins, the first campus outside New Zealand.** NJU World Model (/nju/) draws Nanjing University's buildings on its Xianlin, Gulou and Pukou campuses from OpenStreetMap: 169 named buildings whose middle lies inside the grounds OpenStreetMap maps for each campus, with homes, guest houses, childcare and parcel points left in the surroundings with no name, on SRTM ground. It keeps China's time and the northern seasons. It shows no semester dates and no timetable: their only sources are PDFs the site could not keep up to date. "All schools" now groups the campuses by country, with China under New Zealand, and search keeps Chinese characters. The recon is docs/schools/nju.md. (#197, #203, #206)
- **Street Walk is faster.** The keys jog the walker at 4.8 m/s and Shift sprints it at 7.6 m/s (1.4 and 3.5 before); a click on the ground walks it there at the jog. The scooter reaches 43 km/h (25 before), a car or bus 130 km/h (54), the Exo-Suit 79 km/h (47) and the drone 94 km/h (58), and each speeds up, brakes and climbs harder to match. A fast ride asks about the ground every 0.6 m, so that it does not step over a wall, and the view from behind keeps up with it. A walk an agent asks for without a speed goes at 4.8 m/s (4 before). Study Quest (`?game=1`) keeps its own paces on foot and on the scooter (#205).

## 2026-12-18

- **Street Walk shows you how to ride, where you have been, and a menu.** Walk up to a parked ride and its first keys show over the F pill; aboard, a card lists them all, with Ascend (Space or E) and Descend (Q or C) picked out for the drone and the Exo-Suit, and on a touch screen those two get held ▲ ▼ buttons. A minimap in the bottom-left corner shows the buildings round the walker, north up, the rides parked about, and the way it has come since the walk started, kept in the browser tab only. Esc opens a menu across the top, with Map (the walk's own world seen from the air, north up, with the walker in the middle and its route lying on the ground; drag to move, the wheel or + and − to zoom, a click sends the walker there; the camera glides up and back down, with nothing to load either way), Settings (view, panels, language, time, the source on GitHub; in Street Walk the top bar's gear gives way to it, and on a phone the gear opens it) and Controls (every ride's keys), Q and E from tab to tab; Esc again resumes, and Back to 3D Map leaves the walk, which Esc used to do at once. Clicking Street Walk covers the view with a progress bar until its sky, streets and buildings are drawn, so the walk opens on the finished picture; Esc or Go now lifts it sooner (#204).

## 2026-12-17

- **Every campus has its own places to meet.** On each of the eight maps, Street Walk and a new figure start at that campus's own library, or its student centre where OpenStreetMap names no library, and not at a spot measured on the University of Auckland's map. Each campus has up to three hotspots (a library, a student centre, an open lawn) that Agents can walk to by name; the University of Auckland's are as before. What a visitor places or posts stays on the campus it was placed on. A school joins the site only when it has its buildings in 3D, Street Walk and places of its own (docs/schools/DESIGN.md, section 12), and the "Another university" form says so.
- **Choose a campus like a map.** "All schools" opens a full-screen list of campuses, dark like the map's panels: each campus a card with a picture of its own map, its city and what the map shows, and a "Class times" tag where its timetable is loaded (none is today). The root and the page for an unknown address wear the same look. On a first visit a bubble under Street Walk says what it is for; it goes at the first click or tap and does not come back on any campus.

## 2026-12-16

- **Straight to a campus.** campusworldmodel.com opens the campus you last visited, or the University of Auckland's on a first visit, instead of asking you to choose; "All schools" on a map shows every New Zealand campus as a card. About is its own short page, /about/: the notice, the credits and one table of each campus's own data and what its map cannot show, with the reasons folded away. The collection of campus worlds made by others, their pages and the globe are gone.
- **Vibe Coding Club links to its website.** The club's booth, card and posts now open vibecoding-app-store.pages.dev instead of its GitHub repository.
- **Social campus and Appearance Studio.** The map gains a social sidebar, a 3D plaza with booths, an identity capsule and a settings popover; Venue agents connect through one MCP setup and auto-connect when live. The Appearance Studio offers nine original round-headed students drawn from code (Hanfu Girl, Scholar Boy, Hoodie Girl, Varsity Boy, Graduate Girl, Track Boy, Overalls Girl, Raincoat Boy, Lab Coat Boy), and your own VRM or rigged GLB, with hats, glasses, headphones or antenna, backpacks, three beards (moustache, goatee, full beard) and three light accent colours. The Vibe Coding Club's booth gets its own drawn figure, the Vibe Coder: an open charcoal hoodie over a </> tee, headphones round the neck, a stickered laptop and square glasses, under an orange awning. No character models ship with the site any more: the Tripo Campus Walker and the bundled CC0 VRMs leave the repository, and retired looks become Hanfu Girl. The campus moves up beside the site name, in one capsule at the top left, on the map and on a walk; its panel opens below it. On the map, Street Walk is outlined in orange and pulses gently, and on a phone it is an orange button of its own. The Social button shows unread messages as a red badge, as each person or org in the Plaza does, until the conversation is opened, and the Plaza opens with how many are online and how many orgs are about. The Vibe Coding Club booth stands only on the University of Auckland's map, whose Quad it belongs to. Every character is made up and stands for no real person.

## 2026-12-10

- Merge **Take a walk** and **Game** into a single **Play** entry: clicking **Play** (or opening `?walk=1` / `?game=1`) drops straight into open-campus play without a title screen, removes the separate drone/ride bar in favour of in-world vehicles and the flying Exo-Suit, keeps building entry/floor controls and the Venue dock clear of game HUD panels, toggles only behind/eyes views on `V`, exits straight back to the 3D campus map, fixes invisible air-walls during Exo-Suit flight over 2D walk-grid gaps, and removes unnatural sideways body tilt when turning on foot (#193).

## 2026-11-30

- Walk and Study Quest share a fictional student with a local wardrobe. Game characters use the same clothing choices. (#189)

## 2026-11-27

### Changed

- **Study Quest becomes an open-campus sandbox game** (`?walk=1&view=follow&game=1`, or the **Play** button on a walk). The game stays off until started and loads in its own bundle, so the campus map and plain walks load none of it. Walkers share the campus with student pedestrians (`awayFromHomes`), four made-up story jobs and three timed side hustles from a `[T]` Campus Phone, a Slice Co. pizza van, physical street props, street-boxing melee without fantasy slash effects, five Campus Security wanted stars, a circular Harbour-Night minimap radar with road GPS routing, eleven procedural vehicle types (lofted cars, vans, utes, buses and e-scooters), and a summonable Mark-IV flying Exo-Suit (`Space`/`E` to climb and hover, `Q`/`C` to land, `Shift` to fly over building roofs). Every person, vehicle, suit and job in the game is made up and stands for no real class, course or person (#188).

## Held back

- **Course catalogue.** Search for all 6,982 courses of the 2026 Curriculum Catalogue by code or
  title, with the terms and campuses each is offered in (#24). Built, and kept out of `main` until
  the Classes API key arrives, so that what the timetable and the catalogue each supply can be
  settled with both in hand.

## 2026-11-22

### Added

- **A collection of 3D campus worlds from around the world.** https://campusworldmodel.com/ lists, by country,
  this site's eight New Zealand maps beside 16 independent 3D worlds of other universities' campuses, in Brazil,
  Canada, China, Germany, India, Japan, Lebanon and the United Kingdom. Each of those has a page of its own at
  `/worlds/<id>/` with what it is, its school in English and in the school's own language, a screenshot taken by
  this site where it can be played without signing in (or why there is none), and links to play it and to its
  source code. The idea of the collection comes from Awesome Slop Cities; the code, data and look are this
  site's own (#181).
- **A globe beside the list.** On a wide screen the list stands on the left and a globe on the right, with a pin
  for each campus: the site's own in its orange, the others in blue. Drag to turn it and scroll or pinch to zoom;
  a pin names its campus and a click opens it, and where pins stand together a click offers the choice. A row
  of the list under the pointer turns the globe to its campus. A tour visits each campus in the order it joined, and a line marks
  where one project says another inspired it: the Tsinghua World Model, which inspired this site. Its land is
  Natural Earth's (public domain), each campus is placed with OpenStreetMap, and three.js loads only where the
  browser can draw it; without WebGL the list is the page (#182, #184).
- **A form to suggest a campus world**, "A campus world", linked from a note under the list (#185).

### Changed

- **The home page is light**: white cards, a pale sea and sand-coloured land, and a darker orange for its
  orange text so that it can be read on white. Its questions left the page; `llms.txt` keeps them (#182).

## 2026-11-20

### Added

- **Two more campus worlds on the home page.** Under the Tsinghua World Model's card on
  https://campusworldmodel.com/, a card for each of two other independent projects that let you walk through a
  campus, each with its school, what it is and a link to its source code: ZJU-LAPUTA, a 3D web adventure game on
  Zhejiang University's Zijingang campus, and the Westlake Campus Game, a 3D model of Westlake University's Yungu
  campus that several players can walk through together.

## 2026-11-14

### Added

- **A list of buildings for every school, and a page for each building with learning spaces.** Each school's
  map has a static page of its buildings at `/<school>/buildings/`, campus by campus, each building with its
  floors and learning spaces counted and a link that opens it on the 3D map. Each building with learning
  spaces has a page of its own, such as https://campusworldmodel.com/uoa/buildings/303/: its floors in order,
  each with its learning spaces by code, name and type, and each code a link that opens the room on the 3D map.
  A floor the map leaves blank says why, in the map's own words. The pages run no script, so search engines and
  AI assistants can read them; the sitemap and `llms.txt` list them. They name only the learning spaces the map
  names. Today 69 buildings of the University of Auckland have a page; the other schools' maps show buildings
  only, so their list links each building to the map (#177).

- **Search engines and AI assistants can read the site.** Each page names its one address on
  https://campusworldmodel.com/ (the copies on pages.dev and GitHub Pages name the same one) and a picture
  for link previews, taken from the live map (`docs/og/`). Each school's page carries structured data
  (schema.org) that describes its map as a free web application about the school, and a summary of the map
  in its HTML: what it shows, how many buildings, which campuses and the date of the campus snapshot. The
  summary is for screen readers and for any reader that does not run script; it is hidden on screen, where
  the map shows the same things. The home page answers six common questions, also as structured data. The
  site's root has `sitemap.xml`, `robots.txt` (every page may be read, for search results and as input to AI
  answers, but not to train AI models) and `llms.txt`, the site in Markdown for AI assistants. The page for an
  unknown address asks not to be indexed (#176).

- **A game in the walk: Study Quest, an action game about study.** The walk's top bar has a Game button; on a phone it
  stands under the speed. The walker grows by learning: books, notes and quests give knowledge, study ranks run from
  Fresher to Scholar, and each rank raises its Focus, Insight and Stamina and opens a skill named for a study habit
  (Highlighter Strike, Sidestep, Flashcard Throw, Cram Sprint, Eureka!). Made-up villains for study troubles come after
  it, each with a name card, a line, an idle, a warning before it strikes and a death: the DDL (an alarm-clock brute
  that charges), Procrastination, Distraction, Plagiarism and Exam Anxiety. The story's last quest is a boss fight in an
  arena with the Final Exam, in three phases. Blows land with a pause, a shake, sparks, numbers and a combo count; a
  quest tracker, a compass tape with quest diamonds, the boss's bar, a pause menu, a study record and a graded debrief
  frame it, with sounds made in the browser and a reduced-motion setting.
  In a fight the camera behind the walker swings onto the line from the foe through the walker and stands back until both
  are whole in the picture; the Final Exam's arena is on the most open ground near its building, and trees between the
  camera and the fight are left out of the picture while it lasts. On a phone the boss's bar is a thin line under the
  credits, the vitals one short row while the boss is out, and the big words a short line at the top, so the middle of
  the screen is the fight's.
  The walker holds a highlighter in the game and fights with its whole upper body: a forehand, a backhand and an
  overhead slam with both hands, each wound up, landing as the blow lands and followed through with a short trail; the
  arm drawn back and snapped forward for a flashcard, which leaves the hand as it is let go; arms swept back for the
  Cram Sprint, tucked for the sidestep, thrust up for Eureka!; a flinch when hit, and the arms dropping when burnt out.
  Each villain moves with a mood of its own at rest, bobs and leans into its walk, and attacks in three beats: it
  gathers itself glowing red at its edges, strikes fast, and is left open a moment, dazed; a blow makes it recoil away
  from the walker with a glint at its edges, a finisher staggers it, and a beaten one pops and breaks up into pages,
  clock gears or ink. The Final Exam's change of phase is a two-second roar in which the camera comes in and nothing
  hurts the walker, and its attacks are shown by warnings on the ground that fill up before they land. Light blows,
  finishers and critical blows each pause the fight, shake the view and throw their number differently, with sparks
  and dust where they land; the Eureka is a crisp ring of light, the highlighter is bigger with a pink trail, and the
  camera goes over the walker's shoulder while it strikes.
  Its music and sounds are made in the browser from no sound files: a title theme, a walking tune that drums and bass
  join when a villain comes near, a ticking clock against the DDL, the Final Exam's theme quicker in each phase,
  stingers for a rank, a victory and a defeat, a heartbeat at low Focus, footsteps in time with the walk and a sound
  of its own for each blow, pick-up, villain's warning, attack and break-up, with Music and Effects volumes in the
  pause menu, which muffles the music. On a wide screen the boss's change of phase is a line in the lower black band
  clear of the boss, a villain's warning glows red at its outline only, and paper debris is white with lines of ink.
  The first minute teaches by play, not by words: the first book glows a few steps ahead, then a lone, weak
  Procrastination that cannot burn the walker out comes, and the first time each action is needed (moving, a strike,
  a dodge in its slow yawn, a flashcard at a foe out of reach, each new skill as it opens) one small prompt shows its
  key, or on a phone beside its button, which pulses; once done it never shows again in that browser. Burnt out, the
  walker can retry at once from the start of the quest it was on, or from the arena's edge with the Final Exam whole,
  keeping what it learned; the debrief's grade is explained in one line each for time, defeats, best combo and
  knowledge, and Play again starts at once. The pace was tuned with a headless playtest bot: an average player meets
  the Final Exam after about eight minutes with a rank about every two, the first DDL comes before the first rank,
  study groups come in waves, and the Final Exam guards except just after it attacks. The boss's bass and drums
  carry overtones a phone's speaker can play, the stick and the game's buttons do not show through its menus, and
  a game started in a corner (as at Victoria University of Wellington's starting spot) steps out to open ground so the
  camera behind the walker is not pressed against a wall.
  The Final Exam is a figure of its own: a brass-and-wood hourglass whose sand runs down with its health,
  shoulders of bound books, a ruff and a cape of printed exam sheets, a scroll head whose one red eye goes from bored to
  stern to furious, a crown of pencils, red-pen arms that bend at the elbow and drip ink, and grade tiles bobbing round
  it; each phase cracks its glass, runs its sand faster and tears its papers more. In a fight the camera keeps clear of
  its body, steps off the line of a charge before it comes, thins the boss's near parts for the moment it would hide the
  walker, and turns to open ground or keeps the walker in the clear band where a wall or a foe high on a roof leaves no
  room for both. The roar is a shockwave, a glow on the boss and a pulse at the picture's edges; the
  ways of getting about leave the lower band at once when the phase line takes it; the hit combo lapses after 2.5
  seconds without a blow that lands, and a blow the boss's guard turns counts a third; and the arena keeps off the roads.
  Walking with the game on costs no frames on an Intel graphics card (60 fps, as with it off): its foes and effects take
  what changes from uniforms and a small texture, not from vertex buffers written in every frame, and its prompts pulse
  without repainting the page. The walker slides round the Final Exam and the DDL rather than into them, and a charge
  knocks it aside; after a charge the camera has already come round to the boss; fights stay on the ground the walker
  can reach, never on a roof; the Final Exam's back has a rolled seam, a ribbon and a wax seal, its cape hangs in folds,
  and its cracks are straight; the first DDL is gentler than the one that returns; and the big words wait out a pause,
  the menus keep Tab inside them, and the compass speaks the page's language. No book, quest's place, arena or villain
  lies on or within 25 m of a building where people live or children are cared for.
  In the game the walker moves as in an action game. The keys, the phone's stick and a game pad point the way to go on
  the screen, read against the camera, and the stick's tilt sets the pace from a walk to a run. Locked on, and always
  against the Final Exam, the walker faces its foe, holds its highlighter up on guard, and side-steps, backpedals or
  steps between: holding left goes round the boss on a circle, and the legs step for themselves with the planted foot
  left where it was put down; however fast it moves next to the boss, the camera never comes into the boss or onto
  the walker. Not locked on, it turns at a limited rate, leans into turns, speeds up and slows over a moment, and plants and pivots for a sharp
  reversal. Each blow steps into a short lunge, aimed the way the stick points at the nearest foe that way, the feet set
  meanwhile; the blows still land 0.09 s after the press, and 0.17 s for the overhead slam. The dodge goes the way the
  stick points, or back with none: a roll forward, a hop back, a side-step to either side. A blow taken throws the
  walker back from the way it came, in a stagger over a quarter of a second rather than a jump.
  The walker jumps: Space on the keyboard, A on a game pad, and a button of its own by the strike on a phone. A jump
  rises about 0.6 m and falls faster than it rose. Standing, it is a hop off both feet after a short crouch, the legs
  tucked at the top and the landing taken in the knees; moving, it leaves the ground on the press, off the foot that is
  down: a step-up at a walk, and at a run a running leap, the other knee driven up and forward, the trail leg reaching
  back, the arms swinging against the legs and the body leaning on, landing on the lead foot at its own step and running
  straight on with only a dip of the hips. Its stride goes on through the air without a break, the pace keeps up, and
  only a long fall lands hard (at a run, a quick roll on). Locked on, a jump to the side is a side leap and backing off
  a small hop back. A landing puffs up dust; a press just before it can jump is kept, and one just after going over an
  edge still counts. A jump at a run goes a third as fast again in the air, easing back after landing, and a chain of
  jumps never goes faster. In a fight a jump clears the slams and the
  rings the DDL and the Final Exam send over the ground, but nothing else, and a strike pressed in the air comes down
  as a slash as the walker lands; locked on, it keeps facing its foe. In the game Shift tapped dodges and Shift held
  runs (B on a pad), and the dodge's prompt, the pause menu's controls and the pad's buttons say so; the first
  shockwave over the ground after the dodge is learnt teaches the jump, once.
  It plays with the keys and mouse, a game pad, or the phone's stick and four buttons, on foot or on the scooter (where
  the villains go twice as fast), out of doors, on every school's map. It is off until it is started, every part of it
  is made up and says so (the Game button's hint, the title card, the menus, the debrief and About), and the buildings'
  names and the walker's own wait while it is on, on every screen. The best grade, the game's settings and the first
  minute's prompts already seen stay in the browser; nothing is sent anywhere. Its code, its look and its villains
  load the first time it is started, so the map itself loads as before for a visitor who does not play (#178).

## 2026-11-13

### Changed

- **The home page's heading carries its links.** On https://campusworldmodel.com/ and on the page an unknown
  address gets, About and the link to the source code on GitHub stand at the right of the heading's line as plain
  links in the page's ink, About first; the two dark buttons that stood alone above the heading are gone. On a
  narrow screen the links sit above the heading (#173).

## 2026-11-12

### Added

- **Structures Hall drawn in detail.** Near the camera the map draws Structures Hall (906), on the Newmarket campus,
  from code in place of the measured massing that stood for it: two long blocks side by side under roofs of one slope,
  three square stacks on the line between them, and a south face of three glazed storeys with light bands between
  them, under a light fascia and between dark frames, over a ground storey set back behind piers and two Vs of braces.
  Its sizes come from the LINZ 2024 LiDAR; it was compared with a photograph of its south face, and its card says what
  is estimated: the south face's glazing and ground storey and the stacks' bands, with the photograph as a reference,
  and the faces no photograph shows, drawn plain. Its measured massing's data file has gone. On the map it has the
  map's colours; from a walker's height on a computer with a graphics card, its own panels, glass and roofs (#170).
- **Building 903 drawn in detail.** Near the camera the map draws Building 903, on the Newmarket campus, from code
  in place of the measured massing that stood for it: a long block whose two upper storeys are a box clad in pale
  corrugated metal, with windows singly and in bands, over two glazed storeys set back under it on piers, a canopy
  over the entrance at its south-east corner, and a low roof of two slopes with plant on it. Its sizes come from the
  LINZ 2024 LiDAR; it was compared with a photograph from the road to its south-east, and its card says what is
  estimated: the faces the photograph sees, with it as a reference, the windows, the plinth, the piers and the
  canopies, and the faces no photograph shows, drawn as the ones it does. Its measured massing's data file has gone.
  On the map it has the map's colours; from a walker's height on a computer with a graphics card, its own cladding,
  glass and roofs (#169).
- **Security drawn in detail.** Near the camera the map draws Security (409), on the City campus, from code in place
  of the measured massing that stood for it: a low block whose upper storey is a band of pale concrete, its south
  corner cut by a chamfer, over a glazed ground storey set back under it on columns, with a deck and a flight of steps
  before the corner, and on its flat roof a box and a lower block. Its sizes come from the LINZ 2024 LiDAR; it was
  compared with a photograph from the court to its south, and its card says what is estimated: the faces the
  photograph sees, with it as a reference, the deck, its railing and the steps, and the faces no photograph shows,
  drawn as the ones it does. Its measured massing's data file has gone. On the map it has the map's colours; from a
  walker's height on a computer with a graphics card, its own concrete, glass, railing and roofs (#168).
- **58 Symonds Street drawn in detail.** Near the camera the map draws 58 Symonds Street (435), on the City campus,
  from code in place of the measured massing that stood for it: a tower of eight storeys of windows over a dark ground
  storey, a deep pale grey band at every floor with a row of louvres hung under it, a column at each corner and piers
  between, an upper roof set in from its edge, and on its street side a core whose roof falls to the street. Its sizes
  come from the LINZ 2024 LiDAR; it was compared with a photograph from the ground to its north, and its card says
  what is estimated: the faces the photograph sees, with it as a reference, the dark ground storey, and the faces no
  photograph shows, drawn on the same grid. Its measured massing's data file has gone. On the map it has the map's
  colours; from a walker's height on a computer with a graphics card, its own bands, glass, louvres and roofs
  (#167).

## 2026-11-11

### Added

- **Four more measured massings.** Engineering Block 1 and Engineering Block 2 (401, 402) on the City campus,
  Carlton Pines (632) on the Grafton campus and Building 908 (908) on the Newmarket campus are drawn from the
  LINZ 2024 LiDAR in place of their blocks: their roofs and their heights; their walls and windows by rule, as
  every measured massing's are, and their cards say so. The generator's check now leaves out of its share of
  cells within 0.5 m the cells on a step in height, where a cell across the step takes one level's height in
  the LiDAR and the other's in the model; it does so only for a building that fails without it, so no other
  building changes (#166).
- **Fine Arts Studio Block 433 drawn in detail.** Near the camera the map draws Fine Arts Studio Block 433, on the City
  campus, from code in place of the measured massing that stood for it: a long block of four storeys under a shallow
  vault whose ends bow out, a lower block rounded in plan at its east-north-east end; on its face to the lane a wall of
  glazing with red, yellow and blue panels over a dark red ground storey, and at its west-south-west end yellow
  weatherboards, a grey bay, two balconies with bowed fronts and an outside stair. Its sizes come from the LINZ 2024
  LiDAR; it was compared with a photograph from the road at that end, and its card says what is estimated: the faces
  the photograph sees, with it as a reference, the vault's slab and gutters, the end wall's place, and the faces no
  photograph shows. Its measured massing's data file has gone. On the map it has the map's colours; from a walker's
  height on a computer with a graphics card, its own walls, glass, steel and roofs (#163).
- **Fine Arts Studio Block 431 drawn in detail.** Near the camera the map draws Fine Arts Studio Block 431, on the City
  campus, from code in place of the measured massing that stood for it: a long block of three storeys under a roof of
  two pitches with a step between them, a lower annex on its north side, a glass stair tower by the entrance at its east
  end; on its south face over the lane rows of windows between columns, a ground storey of roller doors and a low box
  before it. Its sizes come from the LINZ 2024 LiDAR; it was compared with a photograph from the lane's car park, and
  its card says what is estimated: the south face's columns, windows and roller doors, with the photograph as a
  reference, the end walls' place under the eave, the roof's slab and the fascia, and the faces no photograph shows; a
  second photograph, of its east entrance, shows its stair tower and canopy to be glass. On the site the map's ground
  along its south face stands over the real lane, so its ground storey stands partly under it. Its measured massing's
  data file has gone. On the map it has the map's colours; from a walker's height on a computer with a graphics card,
  its own walls, glass, doors and roofs (#162).
- **67 Symonds Street drawn in detail.** Near the camera the map draws 67 Symonds Street (619), on the City campus,
  from code in place of the measured massing that stood in for it: a white office tower of about eight storeys with a
  block turned 45 degrees and plant over its roof, on a podium that runs down the slope to the gully on its north and
  west; on its south face three columns of windows and a curved bay of dark glass bands, on its east face louvred
  panels and windows; a glass porch over its entrance. Its sizes come from the LINZ 2024 LiDAR; it was compared with a
  photograph from the street, and its card says what is estimated: the windows, the bay's bands and the louvres, with
  the photograph as a reference, the parapet's thickness, the porch's roof drawn as a slab, the porch's plan and the
  podium's walls drawn to the campus map's outline, and the faces no photograph shows. Its measured massing's data file
  has gone. On the map it has the map's colours; from a walker's height on a computer with a graphics card, its own
  walls, glass and roofs (#161).
- **A way back to every school's map, on every school's map.** "All schools", at the foot of the screen on the left
  beside the campus's button and "Take a walk" (on a line above them on a screen narrower than 1280 px), and at the
  end of the campus panel's row of campuses, is a link to the page at https://campusworldmodel.com/ that lists every
  school's map (on the site and its previews, the root the map is served from) (#164).
- **Building 114 drawn in detail.** Near the camera the map draws Building 114, on the City campus, from code in
  place of the measured massing that stood for it: a long block of two storeys under a flat roof with a deep eave all
  round and a raised strip down the middle of its roof; on its south-west face a band of windows under the eave over
  white cladding, a floor band, a ground storey of windows between dark posts, and a glass stair tower with red doors
  up four brick steps, and a second along the face. Its sizes come from the LINZ 2024 LiDAR; it was compared with a
  photograph from the car park,
  and its card says what is estimated: the south-west face's windows, floor band and posts, the stair tower's frames,
  doors and steps and the eave's underside, with the photograph as a reference, the second stair tower's glass and
  the canopy beside it, and the faces no photograph shows.
  Its measured massing's data file has gone. On the map it has the map's colours; from a walker's height on a
  computer with a graphics card, its own walls, glass, doors, steps and roofs (#160).
- **The walk as a game, on every school's map.** "Take a walk" gives the whole screen to the view from behind the
  walker, with small panels in its corners: the site's name and Stop at the top left; a walk to a place and a button
  that hides the panels at the top right; where the walker is, on a sign, at the bottom left; its speed (and, flying,
  its height) with the views Behind, Eyes and Map at the bottom right; and at the foot how it gets about: Walk, Scooter
  or Fly. The keys 1, 2 and 3 choose one, V changes the view, H hides the panels, and Esc goes back to the map and then
  ends the walk. On the City Campus the walk starts on the lawn across the road west of the Clock Tower, facing it, the
  view behind the walker low enough to take in the whole tower. On a made-up electric scooter, drawn in code, it rides
  the same ways as a walk at up to 25 km/h, speeding up, braking, rolling on when let go and leaning into turns. To fly,
  a made-up drone with four rotors takes off in its place: Space or E climbs and Q or C comes down, no higher than 120 m
  above the ground and never into a roof, as high as the map draws the roofs; a click flies it over the roofs to a
  building or a point, and Walk lands it, the walker stepping out on open ground under it. On a phone the stick steers
  all three, with Up and Down under the right thumb for the drone. Agents get a `ride` command and a `walker_ride` tool
  (#159).
- **17 Eden Crescent drawn as a measured massing.** On the City campus the map draws 17 Eden Crescent (803)
  from the LINZ 2024 LiDAR in place of its block: its roofs and their heights, and now the eaves of its main
  roof over the outline, which the generator measures since this change on every layer of a building that
  fails its check without them. Its walls and windows are drawn by rule, as every measured massing's are; its
  card says so. No other building changes (#157).

### Changed

- **All schools in the campus panel only.** The link back to the page of every school's map is no longer at the
  foot of the screen beside "Take a walk"; it stays at the end of the campus panel's row of campuses, and the
  campus's button and the walk's stand at the foot of the screen as they did before it (#165).

## 2026-11-10

### Added

- **The Tsinghua World Model as a card on the home page.** Under the schools on https://campusworldmodel.com/, a
  card like theirs links to the Tsinghua World Model and says what it inspired. About, below it, is hidden until
  its link in the bar, or a school's map, asks for it, and has a Close link (#158).
- **2-6 Park Ave drawn in detail.** Near the camera the map draws 2-6 Park Ave (529), on the Grafton campus, from code
  in place of its block: a long block of four storeys under a thin flat roof with a dark eave; at each upper storey a
  balcony along every face on a pale slab with a light rail; on its east face, on Park Avenue, the glazing behind them
  and a ground storey of pale grey brick; on its roof grey plant and a raised part with a red roof; a one-storey annex
  on its west and a low part south-west of it. Its sizes come from the LINZ 2024 LiDAR; it was compared with a
  photograph from Park Avenue, and its card says what is estimated: the balconies' slabs' depth and their rails' bars
  and posts, the glazing behind them on the east face and its ground storey's brick and windows, with the photograph
  as a reference; how far the walls stand behind the eaves and the balconies; the low part south-west of it where
  trees hide its roof; and the faces no photograph shows. On the map it has the map's colours; from a walker's height
  on a computer with a graphics card, its own walls, rails, glass and roofs (#155).
- **Building 505 of the M&HS Building drawn in detail.** Near the camera the map draws building 505 of the M&HS
  Building, on the Grafton campus, from code in place of its block: a long block of four storeys in white concrete
  panels over a ground floor set back under its upper storeys, behind round columns on the north; on its north face
  twelve bays of silver fins and louvres over set-back glazing between a white wall at each end, glass at its
  north-east corner and a dark band round its cut south-east corner; over the parapet a higher middle of the roof, and
  at its west end an atrium under a glass roof. Its sizes come from the LINZ 2024 LiDAR; it was compared with a
  photograph from the main road, and its card says what is estimated: the north face's storeys, how far its glazing
  stands behind its fins and louvres, the fins' top and the louvres' spacing, where its end bay and the white wall at
  its north-east corner stop, the ground floor's set-back and its columns there, the end bay's windows and their
  frames, the east face's glass and its foot, and the glazed front and the link under their grey bands, with the
  photograph as a reference; how far the ground floor stands back on its other sides; the atrium's glass roof, drawn
  as one slope; and the faces no photograph shows. On the map it has the map's colours; from a walker's height on a
  computer with a graphics card, its own panels, fins, glass and roofs (#154).
- **The George Mason Biology Building drawn in detail.** Near the camera the map draws the George Mason Biology
  Building (106), on the City campus beside the Thomas Building, from code in place of its block: a long block of
  three storeys in cream render, its walls up to a parapet and a grey attic set back behind it under a low hipped
  roof, its middle wider with two wings to the south-west and raised parts over the roof, and at its south-east end,
  on the street, three bays of red-framed windows between pilasters. Its sizes come from the LINZ 2024 LiDAR; it was
  compared with a photograph from the street, and its card says what is estimated: the windows of the south-east end,
  their sizes and places, and its pilasters' width, with the photograph as a reference; and the faces no photograph
  shows. On the map it has the map's colours; from a walker's height on a computer with a graphics card, its own
  glass, render, frames and roofs (#153).

### Changed

- **About on the page at the site's root.** https://campusworldmodel.com/ holds About under its list of schools: the
  project, a link to the Tsinghua World Model that inspired it, the source code, and a section for each school's map
  with its unofficial notice, what it shows, its sources with their snapshot dates and licences, its landmarks, its
  coverage, its limits and its privacy. A bar at its top links to the source code on GitHub, with its mark, and to
  About; the page for an unknown address has the same bar. A school's map has no About button, no "Other worlds" link
  and no flight to the Tsinghua World Model any more; it keeps its GitHub button, and its credit line at the bottom and
  its "Why?" links open its section of About. The copy on GitHub Pages links to the one at campusworldmodel.com
  (#156).

## 2026-11-09

### Added

- **Building 907 drawn in detail.** Near the camera the map draws Building 907, on the Newmarket campus, from code in
  place of its block: a hall under a shallow barrel vault in white metal cladding, a band of glazing at the foot of
  its end toward the street, and beside it an annex of two storeys in orange render, its windows in dark frames and its
  roof falling away from the hall. Its sizes come from the LINZ 2024 LiDAR; it was compared with a photograph from the
  street to its west-south-west, and its card says what is estimated: some sizes, with the photograph as a reference
  (the places and heights of the glazing and of the annex's windows and doors), and the faces no photograph shows.
  On the map it has the map's colours; from a walker's height on a computer with a graphics card, its own cladding,
  render and glass (#148).
- **The Sir Owen G Glenn Building drawn in detail.** Near the camera the map draws the Sir Owen G Glenn Building
  (260) from code in place of its block: a curved wing of glass, white spandrels and bands of louvres with a crown
  of louvres along its top, a Y of three arms round a raised plaza with a sloping canopy in its curve and a top
  storey along its west side, a lower west wing, a lower building on the plaza's north-east side, and the deck of
  floors under the plaza. Its sizes come from the LINZ 2024 LiDAR; it was compared with a photograph from the
  plaza, and its card says what is estimated: some heights, with the photograph as a reference, the crown's width,
  the top of one strip the LiDAR does not see, and the faces no photograph shows. On the map it has the map's
  colours; from a walker's height on a computer with a graphics card, its own glass, louvres and cladding (#144).
- **49 Symonds Street drawn in detail.** Near the camera the map draws 49 Symonds Street (620), on Symonds Street,
  from code in place of its block: an office tower of about thirteen storeys whose corners step back, its bays under
  a gable in the middle of its faces in pale panels, each with a tall window arched at its top, its steps in blue
  glass, a white band along its top and a mansard on its roof; a podium in dark stone at its foot with a pointed
  gable over its entrance, and lower buildings behind it. Its sizes come from the LINZ 2024 LiDAR; it was compared
  with a photograph from Symonds Street, and its card says what is estimated: some heights and sizes, with the
  photograph as a reference, the parapet's width, the gables' depth and the canopy's thickness, and the faces no
  photograph shows. On the map it has the map's colours; from a walker's height on a computer with a graphics card,
  its own glass, panels and stone (#145).
- **Okareta drawn in detail.** Near the camera the map draws Okareta (215), beside Symonds Street, from code in
  place of its block: a villa of two storeys of the 1880s, rendered and painted a warm yellow ochre under hipped
  roofs of grey iron, with a verandah across the left of its front, a canted bay of two storeys on the right and
  windows arched at their heads in moulded surrounds. Its sizes come from the LINZ 2024 LiDAR; it was compared with
  a photograph from the footpath before it, and its card says what is estimated: some heights and sizes, with the
  photograph as a reference, the cornice's depth, the eaves' overhang and the porches' posts, and the faces no
  photograph shows. On the map it has the map's colours; from a walker's height on a computer with a graphics card,
  its own render, iron and glass (#146).
- **Building 501 of the M&HS Building drawn in detail.** Near the camera the map draws building 501 of the M&HS
  Building, on the Grafton campus, from code in place of its block: a long block in board-marked concrete with a
  tower at its east end under a dark crown of standing-seam metal, a strip of windows up the tower's face, a glazed
  box at its foot and a glazed link beside it. Its sizes come from the LINZ 2024 LiDAR; it was compared with a
  photograph from the plaza to its east, and its card says what is estimated: some heights, with the photograph as
  a reference (the crown's eave and band, the shaft's set-back under it, the glazed link's top and floors, the strip
  of windows, the glazed box's beam), the glazed link's glass roof, which the LiDAR does not see, and the faces no
  photograph shows. On the map it has the map's colours; from a walker's height
  on a computer with a graphics card, its own concrete, metal and glass (#147).
- **Te Pūtahi Tangata drawn in detail.** Near the camera the map draws Te Pūtahi Tangata (201), on the City campus
  between the Humanities Building and the Music School, from code in place of its block: a hall on the street whose
  front is glass from the pavement to a folded roof, a canopy over its entrance, a taller block in pale metal at its
  north-east end, and behind them, down the slope, a long block with raised strips and parts. Its sizes come from
  the LINZ 2024 LiDAR; it was compared with a photograph from the street, and its card says what is estimated: the
  depth of the folded roof's plates at the front and of the canopy, with the photograph as a reference; the depth of
  two plates, along the hall's side and over a passage by the long block; the strips across the long block's middle,
  drawn solid; and the faces no photograph shows. On the map it has the map's colours; from a walker's height on a
  computer with a graphics card, its own glass, metal and roofs (#152).
- **Building 507 of the M&HS Building drawn in detail.** Near the camera the map draws building 507 of the M&HS
  Building, on the Grafton campus, from code in place of its block: along the street a block whose upper storeys, clad
  in near-black fins, stand over a glazed base; north of it three glazed bays each set back further, a canopy over the
  entrance at their foot; behind them a block under flat roofs at the same height, with raised parts and a lower part.
  Its sizes come from the LINZ 2024 LiDAR; it was compared with a photograph from across the street at dusk, and its
  card says what is estimated: some heights, with the photograph as a reference (the underside of the finned storeys,
  the foot of the canopy's fascia), and the faces no photograph shows. On the map it has the map's colours; from a
  walker's height on a computer with a graphics card, its own metal, glass and cladding (#151).
- **Building 502 of the M&HS Building drawn in detail.** Near the camera the map draws building 502 of the M&HS
  Building, on the Grafton campus beside 501, from code in place of its block: a main block of seven storeys in pale
  concrete, its north face a row of fins over grey bays, its east end pale panels beside a near-black glazed strip,
  under a dark metal skirt and a low hipped roof with a plant room at each end, and a lower part at its west end. Its
  sizes come from the LINZ 2024 LiDAR; it was compared with a photograph from the street to its north-east, and its
  card says what is estimated: some heights and places, with the photograph as a reference (the foot of the roof's
  skirt, the edge of the glazed strip), and the faces no photograph shows. It shares one ground with building 501
  beside it, which now stands 0.92 m lower against the map's ground at its door. On the map it has the map's colours;
  from a walker's height on a computer with a graphics card, its own concrete, metal and glass (#149).

### Changed

- **"Take a walk" beside the campus's name.** The walk starts from a button of its own in the bottom-left corner,
  beside the button with the campus's name and as tall, on every school's map, where it was a line inside the
  campus panel; the panel keeps the term, the campuses and the other worlds. On a screen wider than 720 px the
  attribution in the other corner gives way, to its ellipsis, before it would run under them (#150).

## 2026-11-08

### Added

- **Auckland Bioengineering House drawn in detail.** Near the camera the map draws Auckland Bioengineering House
  (439), on Symonds Street, from code in place of its block: a tower clad all round in glass, its plan a rectangle
  with its corners cut, two stone fins on its north face rising above its top and a plant room on its roof, with a
  lower building round its north and east sides. Its sizes come from the LINZ 2024 LiDAR; it was compared with a
  photograph from Symonds Street, and its card says what is estimated: the second stone fin's place (with the
  photograph as a reference), the tower's parapet, and the faces no photograph shows. On the map it has the map's
  colours; from a walker's height on a computer with a graphics card, its own glass, stone and cladding (#143).
- **Architecture - West drawn in detail.** Near the camera the map draws Architecture - West (421W), north-west of
  Architecture - East, from code in place of its block: a slab in pale concrete with a pale louvred parapet and a band
  of windows on each floor of its north-east faces above its glazed storey of doors, under a grey hipped roof; a tower
  in dark cladding on its ridge, its top falling to the north-west; and two lower blocks at its north-west end. Its
  sizes come from the LINZ 2024 LiDAR; it was compared with a photograph from a paved level to its north, and its card
  says what is estimated: some heights, the storeys, the parapets and the windows, the glazed storey of its doors, and
  the faces no photograph shows. On the map it has the map's colours; from a walker's height on a computer with a
  graphics card, its own concrete, glass and cladding (#141).

## 2026-11-07

### Added

- **Architecture - East drawn in detail.** Near the camera the map draws Architecture - East (421E), beside the Grafton
  Gully, from code in place of its block: a main block in pale concrete with a pale louvred parapet and a band of
  windows on each floor of its face to the raised terrace, and along its top floor, under a grey hipped roof, a face in
  dark cladding with a row of dormers; a lower wing beside it with a band of windows on each floor; and two towers in
  the same dark cladding, their tops sloping up. Its sizes come from the LINZ 2024 LiDAR; it was compared with a
  photograph from a paved deck above its raised terrace, and its card says what is estimated: some heights, the storeys,
  the parapets and the windows, the dark face and its dormers, and the faces no photograph shows. On the map it has the
  map's colours; from a walker's height on a computer with a graphics card, its own concrete, glass and cladding (#140).
- **Building 303S of the Science Centre drawn in detail.** Near the camera the map draws building 303S of the
  Science Centre on Symonds Street from code in place of its block: a block of eight storeys behind a curtain wall
  of mirror-like blue glass, pale fins on its face's south-east stretch with a zigzag of pale braces between the
  last fin and the pier at the corner, a pale spandrel band at each storey on its south-east end, and on its roof,
  set back from the face, a top storey in pale grey panels. Its sizes come from the LINZ 2024 LiDAR, the roofs'
  colour from the 2023 aerial; it was compared with a photograph from the street to its south-east, and its card
  says what is estimated: some heights, the fins, the braces and the bands, the glazing at the street, and the
  colour of the walls no photograph shows. On the map it has the map's colours; from a walker's height on a
  computer with a graphics card, its own glass and cladding. Its back, which the photograph does not show, is
  drawn plainly (#137).
- **Building 303 of the Science Centre drawn in detail.** Near the camera the map draws building 303 of
  the Science Centre from code in place of its block: a range of four storeys along its street, faced in three
  bands of mauve-grey precast panels, with a canopy along the entrance over the glazed ground storey; behind it a
  slab of ten storeys with a raised part, a screened deck, a round tank and plant on its roof; behind the slab a
  block of ridged roofs with six round stacks to 42 m, and a wing with two troughs across its roof. Its sizes come
  from the LINZ 2024 LiDAR, the roofs' colours from the 2023 aerial; it was compared with a photograph of its face
  to the street, and its card says what is estimated: some heights, the gaps between the bands, the canopy's
  depth, the glazing at the street, and the colour of the walls no photograph shows and of the wing's roof. A relief on the face is an
  artwork and is not drawn after. Its other faces are drawn plainly (#136).

### Changed

- **Landmarks give way to their blocks while a building is open.** Beside an open building every building
  drawn in detail is drawn by its block, which sinks to a footprint on its footing, as every other building's;
  a landmark squashed about its own height could sink its footprint under the drawn ground on a slope (#139).

### Fixed

- **Building 303 of the Science Centre meets 303S.** Its range along the street and its slab run on to the back of
  building 303S beside it, as the LiDAR has them, closing a slot 0.5 to 1.5 m wide that stood open between the two
  models from the street to the slab's back (#138).

## 2026-11-06

### Added

- **The Humanities Building drawn in detail.** Near the camera the map draws the Humanities Building
  (206), beside the CLL Building, from code in place of its block: an L of two wings under red clay-tiled
  roofs, a higher middle along each wing with a lower roof round its outer sides, a raised roof on eight
  sides over the corner where the wings meet, and a low block at the street wing's south-east end. On the
  street wing's face to the courtyard, four bands of buff brick between ribbons of windows, most of their
  panes behind film in stripes of red, orange and yellow, a glazed slot for the stair in dark red frames,
  and the entrance at its foot. Its sizes come from the LINZ 2024 LiDAR; the upper edge of its top brick
  band, the sill of its lowest windows and the sides of its entrance are estimated in a photograph,
  through a camera fitted to points measured on it against the LiDAR, and its card says so, with how far
  its windows stand back, how wide their panes are and which of them have the film, the roofs in the angle
  of its L, drawn flat, and the colour of the walls and roofs no photograph shows. On the map it has the
  map's colours; from a walker's height on a computer with a graphics card, its own brick, film and glass.
  Its other faces, which the photograph does not show, are drawn in plain brick (#134).
- **Building 302 of the Science Centre drawn in detail.** Near the camera the map draws building 302 of
  the Science Centre on Symonds Street from code in place of its block: a tower whose south-west face is in
  bands of pale metal between ribbons of glass under a band of tall slats, and whose south-east face is
  clad in brown with a row of deep brown fins, over a lower block wrapped in near-black screens of folded
  blades round a glazed corner. Its roofs fall to a band of three sawtooth ramps across their middle, with
  plant in four boxes and lower roofs at the tower's two ends. Its sizes come from the LINZ 2024 LiDAR, the
  ribbons' sills and heads from its returns on the face; the edges of the glazed corner are estimated in a
  photograph, through a camera fitted to points measured on it against the LiDAR, and its card says so, with
  how far the glass stands behind the metal, the sizes and spacing of the slats, fins and blades, the glazing
  at the street, and the colour of the walls no photograph shows. On the map it has the map's colours; from a
  walker's height on a computer with a graphics card, its own metal, glass and screens. Its faces to the
  north-east and north-west, which the photograph does not show, are drawn plainly (#135).

## 2026-11-05

### Added

- **The Kate Edger Information Commons drawn in detail.** Near the camera the map draws the Kate Edger
  Information Commons (315) on Alfred Street from code in place of its block: two long ranges of pale grey
  cladding with a glass-roofed atrium between them, open to the sunken court at its north-east end; on the
  south-east range's end to the street, pale silver metal screens over green-tinted glazing, and grey mesh
  panels over the atrium's open end; and over the court the north-west range's glazed end, open beneath it,
  with a roof light along it and a glass canopy under its tip. Its sizes come from the LINZ 2024 LiDAR, with
  the parapets round its north-west range and the screened plant on its south-east range's roof. The heights
  of its screens, glazing, mesh panels and shopfront toward Alfred Street, and of the lower edge of its end
  over the court, are estimated in a photograph, through a camera fitted to points measured on it against the
  LiDAR, and its card says so, with its roofs, drawn flat, the rest of the underside of its end over the court, the atrium's glazed roof and floor, and the colour of the walls and
  roofs no photograph shows. On the map it has the map's colours; from a walker's height on a computer with
  a graphics card, its own cladding, metal screens and glass. Its faces to the north-west and south-east,
  its south-west end and its roofs, which the photograph does not show, are drawn plainly. Its entrances
  are down in the sunken court, which the map's ground does not have: it stands at Alfred Street's
  footpath, and the map's ground covers the court's storey (#133).

## 2026-11-03

### Changed

- **Buildings drawn in detail side by side stand on one ground.** Where two buildings drawn from code
  touch, they now stand at the heights the LiDAR gives them against each other, on a ground they share,
  instead of each on the map's own ground at its door, which is a metre or more off the LiDAR's and by a
  different amount at each door: 9 Eden Crescent stands 0.45 m higher than before and 15 Eden Crescent
  0.45 m lower, the Thomas Building 0.31 m lower and its Extension 0.31 m higher, and the Thomas
  Building's parapet runs on under its Extension's glass link again. Where the map's ground is too far
  off the LiDAR's at one of the two doors, as at the Clock Tower's, the two stand as before, and so does
  every other building (#132).

### Fixed

- **No more flicker where two faces of a landmark met.** In twelve of the landmarks drawn in detail, faces
  of two materials lay in one plane over the same patch: a wall's face in its roof slab's side, a pane's
  edge in its frame's, a plinth's top in its moulding's, the backs of glass and frames on one plane. The
  screen cannot tell which of two such faces is in front, so they flickered as the camera moved, on the map
  and from a walker's height. Now the hidden face of each pair stops short, stands inside its neighbour, or
  stands a centimetre back, and what shows stands where it stood, to the centimetre. One thing shown is gone:
  across Maclaurin Chapel's flat roof, where the near end's roof met the walk-ways', a white edge and its
  dark line rose through the two roofs, which are at one height, and showed from above as a dark band 12 cm
  wide; the edge now stops under the roof, white, with no dark line, and closes the space under it as
  before. A test checks every landmark on the site for faces closer than the map can tell apart (#131).

## 2026-11-02

### Added

- **The Music School drawn in detail.** Near the camera the map draws the Music School (250) on Symonds
  Street from code in place of its block: a fan-shaped auditorium under a grey roof of facets round one
  high point, its ochre wall with a window of four tall lights in two rows and white downpipes, and
  ranges of rendered walls round an open courtyard; along its face to the car park a long pale wall
  carries a curved canopy of white corrugated metal and steps up toward its north corner. Its heights and
  roofs come from the LINZ 2024 LiDAR; the parapet's upper steps, the canopy's lower edge and the window
  are measured in a Street View photograph through a camera set from the photograph's own edges. How
  thick its canopy and roofs are and how deep its auditorium's fascia is, the size of the window's frames
  and head and how far they stand out, the downpipes' radius, where its auditorium's walls stand on its courtyard and
  south edges, where the parapet's lower steps begin and how
  high its steps stand between the LiDAR's levels, and the colour of the walls no photograph shows are
  estimated, and its card says so. On the map it has the map's colours; from a walker's height on a
  computer with a graphics card, its own paint, ochre render, metal roofs and glass. Its faces to the road
  and to the south and west, the courtyard and its roofs, which no photograph shows, are drawn plainly. A
  click still opens its floors (#130).
- **The Thomas Building drawn in detail.** Near the camera the map draws the Thomas Building (110) on
  Symonds Street from code in place of its block, beside the Thomas Building Extension: four ranges of
  board-marked concrete round a courtyard, and along its face to the road four storeys of red-framed
  window bands set back behind deep concrete bands, between square piers; toward its north-east end its
  ground storey steps down, with a white door and a white-framed louvre, and the bands run round the
  east corner onto its end. Its heights come from the LINZ 2024 LiDAR; its window rows, frames, piers,
  corner and ground storey are measured in two Street View photographs through cameras set from the
  photographs' own edges. How far its frames stand out and how thick their members are, where the
  mullions stand in the bays no photograph sees square, its second row's upper transom, which panes have
  blinds, how high the plinth under its face to the road is, its face's plain end at the south-west, how
  far behind its piers the ground storey's windows, doors and posts stand toward the north-east end, that
  storey round the east corner, and how thick its roofs are are estimated, and its card says so. Where
  the Thomas Building Extension's glazed link meets it, its north-east parapet is left out, so that the
  link's roof covers that stretch on the map.
  On the map it has the map's colours, its red window frames with the walls and its blinds with the
  panes; from a walker's height on a computer with a graphics card, its own warm grey concrete, red
  frames and glass. Its back, its south-west end, the courtyard and its roofs, which no photograph shows,
  are drawn plainly. A click still opens its floors (#129).
- **The Kenneth Myers Centre drawn in detail.** Near the camera the map draws the Kenneth Myers Centre
  (820) on Shortland Street from code in place of its block: a brick building whose pilasters rise past
  its parapet into pinnacles, a cream coping over a corbel table of small arches and tall blind arches
  along its street face, a porch with an arched cream doorway up steps from the street and three arched
  windows over it, and the radio mast on its roof. Its roofs, its east part and its porch are sized by
  the LINZ 2024 LiDAR, and what its street face carries is measured in a Street View photograph of it.
  Over its west part the LiDAR holds scaffolding and a temporary roof, so that part is drawn from the
  LINZ aerial photograph of 2023 and the Street View photograph instead. The campus map's outline for
  820 does not follow the building: it lies 0.3 to 0.9 m north of its street face, its back is turned
  across the building's, and it adds a tail over the lane to its west and a nub over the roofs to its
  east. The model stands where the LiDAR and the aerial show the building, in place of the block. Its card says what measures it: the LiDAR, and for its west part the aerial
  photograph and the Street View photograph; About credits the aerial photograph. The height of its west side's parapet and of its west part's dentil course, how far its pilasters, arcades,
  coping and door surround stand out, its parapets' thickness, the widths of the piers between its blind
  arches, of its merlons and of the porch's windows and colonnettes, where its blind arches come down, and
  its radio mast's members are estimated, and its card says so.
  On the map it has the map's colours; from a walker's height on a computer with a graphics card, its
  own brick, render and paint. Its sides, its back and its roofs, which no photograph shows, are drawn
  plainly. A click still opens its floors (#126).
- **Lincoln World Model, at /lincoln/.** Another school on the site: Lincoln University's Lincoln
  campus, in 3D on the LINZ ground among the streets and buildings round it. Only the buildings
  OpenStreetMap tags as the University's are shown as the University's: a building that names
  Lincoln University as its operator, or is tagged `building=university`, and has a name. That
  makes 8 of the campus's 163 buildings, among them Ivey Hall, the Forbes Building and the
  Recreation Centre; every other building on the campus stands among the surroundings, with no
  name. So do Memorial Hall, which OpenStreetMap maps as disused, and the building it names
  AgResearch, another body's name. Each building is one block at its OpenStreetMap height (3 from
  their number of levels), else at a default, and the building card says how its height was found.
  Halls of residence and childcare centres stay unnamed among the surroundings. Its rooms, class
  times, semester dates and course list are not shown: Lincoln's main website, which holds its
  campus maps, key dates and course pages, is closed to this project by its `robots.txt`, and the
  site says so. The accent and the map's colours are the project's own; none is taken from Lincoln
  (#125).
- **Eight more measured massings: roofs of several faces and low pitches.** Near the camera, 130
  Pembridge House, 216 Mona, 322 AUSA House, 405 Engineering Block 5, 423 Conference Centre and
  431 Fine Arts Studio Block 431 on the City campus, and Buildings 902 and 903 on the Newmarket
  campus, are drawn from the LINZ 2024 LiDAR in place of their blocks, as the other measured
  massings are. The program that measures them now draws a roof of several ridges (hips side by
  side, a cross of gables, a sawtooth) as its faces, and a roof that falls less than 5° with its
  low pitch, where its roof drawn flat or with one ridge fails the check against the LiDAR from
  above. Pembridge House and Engineering Block 5 are buildings planned as landmarks; each stands in
  until its landmark comes. On a computer without a graphics card, the map over Engineering Block 5
  draws about a quarter slower than before; a lighter model of it is to follow. Every measured
  massing already on the site is unchanged. The other 31 buildings that fail the check keep their
  blocks, each with its reason (`landmarks/measured/exclusions.json`) (#127).

### Changed

- **Measured massings draw only the walls that show.** A wall of a measured massing that stands
  against another part of the same building is now drawn only for the height that shows above it,
  and not at all where it is hidden. Engineering Block 5, a tower of 60 parts, has half as much wall
  to draw, and on a computer without a graphics card the map over it draws about 4% faster. The walls
  as they were still cast the shadows, from a copy that only the shadow map draws (#128).

## 2026-11-01

### Fixed

- **The Fisher Building's card says what is estimated.** Its card said every size of the model was
  measured by LiDAR, while how deep its balconies and its canopy are, how much of each storey the
  balconies' louvres fill, and how thick its ramp's deck and side and its parapet are were estimated
  from the photographs: nothing measures them. The card now says they are estimated, as the Clock
  Tower East Wing's and 15 Eden Crescent's do (#123).

## 2026-10-28

### Added

- **The Thomas Building Extension drawn in detail.** Near the camera the map draws the Thomas Building
  Extension (110N) on Symonds Street from code in place of its block: a curved building, three storeys
  of glass curtain wall round its curve over a white rendered base with service doors and small
  windows, a dark beam between them, beside a flat face of board-marked concrete, and a glazed link to
  the Thomas Building; its pale metal roof rises from its edge to a raised middle with plant on it. Its
  roofs' heights are measured from the LINZ 2024 LiDAR, and the curtain wall's storeys and the base's
  doors and windows from two Street View photographs of it; how far the beam under the glass and the
  glass's fins stand out is estimated, and its card says so. On the map it has the map's colours; from a
  walker's height on a computer with a graphics card, its own glass, render, concrete and metal. The
  faces no photograph shows, round its north and on its north-west, are drawn plainly. A click still
  opens its floors (#122).
- **The Fisher Building drawn in detail.** Near the camera the map draws the Fisher Building (804)
  from code in place of its block: a tan brick tower on Waterloo Quadrant, its higher half a shaft
  over its south-west side, a cream band at each floor, a slot of windows framed in
  white up the shaft's corner, balconies with dark louvres down its west side, a red tile canopy
  over its entrance and the ramp to it from the street. Its roofs, the canopy, the ramp's deck and the
  floor bands are measured from the LINZ 2024 LiDAR, the lowest two bands carrying the spacing on
  (estimated); the ramp's side along the street, the slot and the balconies are measured in two Street
  View photographs of it, and the balconies' depth is estimated. On the
  map it has the map's colours; from a walker's height on a computer with a graphics card, its own tan
  brick, render, glass and red clay tiles. Its faces turned north, east and south-east, which no
  photograph shows, are drawn plainly. A click still opens its floors (#121).
- **15 Eden Crescent drawn in detail.** Near the camera the map draws 15 Eden Crescent (802), next to
  9 Eden Crescent, from code in place of its block: a long white two-storey building on Eden
  Crescent, its windows set deep in square openings with red frames, in two rows over a base of
  brownish-grey tiles, a band of windows under the canopy at its top and, near its north-west end, two
  doors with steps and a louvre; its roof slopes up from the street and from the back to a top storey
  under a curved roof. Its heights are measured from the LINZ 2024 LiDAR, but for two parts of its
  roofs, over a well at its south-east end and by the street at its north-west end, which are
  estimated, and the street face's openings and doors from a Street View photograph of it. On the map
  it has the map's colours; from a walker's height on a computer with a graphics card, its own white
  paint, glass, timber and red frames. Its back and ends, which no photograph shows, are drawn
  plainly. A click still opens its floors (#116).
- **Waikato World Model, at /waikato/.** Another school on the site: the University of Waikato's
  Hamilton campus, in 3D on the LINZ ground among the streets and buildings round it. Its 53
  buildings come from OpenStreetMap, which tags only one of them as the University's; so which of
  them are the University's, and the names of the 17 that OpenStreetMap leaves unnamed (their block
  codes, such as TRU and MS8), come from the University's own Hamilton campus map, version Q1 2025,
  which the site's maintainer downloaded and gave the project. Each building is one block at its
  OpenStreetMap height (1 from its number of levels), else at a default, and the building card says
  where its name and height come from; About lists the map with the other sources. Halls of
  residence and childcare centres stay unnamed among the surroundings, and the buildings the map
  gives to others, such as NIWA and Landcare Research, stand among them too. Its rooms, class times,
  trimester dates and paper list are not shown: Waikato's main website, which holds them, is closed
  to this project by its `robots.txt`, and the site says so. The Tauranga campus is not shown:
  OpenStreetMap ties no building there to Waikato, and the campus map is Hamilton's alone. The
  accent and the map's colours are the project's own; none is taken from Waikato (#119).
- **Massey World Model, at /massey/.** Another school on the site: Te Kunenga ki Pūrehuroa Massey
  University, in 3D on the LINZ ground among the streets and buildings round it. The Manawatū
  campus at Turitea, Palmerston North, has 39 buildings; "Other campuses" in the campus list takes
  the map to the Auckland campus at Albany and the Wellington campus at Mount Cook, 8 buildings
  each. The 55 buildings come from OpenStreetMap, picked by their `operator`,
  `building=university` and `amenity=university` tags, or a name or an address that says Massey,
  each one block at
  its OpenStreetMap height (14 from their number of levels), else at a default, and labelled by
  name (the Sir Neil Waters Lecture Theatres by their code, SNW). Halls of residence and childcare
  centres stay unnamed among the surroundings; buildings with no name, and one whose own tags ask
  whether it is a police college, are left out, each with its reason. Many of Massey's own buildings
  that OpenStreetMap tags as plain buildings, and the research institutes beside the Manawatū
  campus, stand among the surroundings. Its rooms, class times, dates and course list are not
  shown, and About says why for each (#114).
- **UC World Model, at /uc/.** Another school on the site: the University of Canterbury (Te
  Whare Wānanga o Waitaha) in Christchurch, in 3D on the LINZ ground among the houses and streets
  round it. The Ilam campus has 45 buildings; "Other campuses" in the campus list takes the map to
  the Dovedale campus (11 buildings) and to the Arts Centre city location, where only Music &
  Classics is tagged as UC's. The 57 buildings come from OpenStreetMap, picked by their `operator`
  and `building=university` tags and their names, each one block at its OpenStreetMap height (52
  from their number of levels), else at a default, and labelled by name. Buildings still under
  construction, an underground one and those with no name are left out, each with its reason. The
  Nelson campus is not shown: OpenStreetMap tags no building there as UC's. Rooms, class times,
  semester dates and the course list are not shown, and the status strip, the time panel, the card
  and About say why in UC's own case. Halls of residence and childcare centres stay unnamed.
  Unofficial, with the project's own colours; nothing is taken from UC (#110).
- **Four more measured massings.** Near the camera, Building 240, 103 Alfred Nathan House, 305
  Science Centre and 619 67 Symonds Street are drawn from the LINZ 2024 LiDAR in place of their
  blocks, as the five plain buildings already are: their layers and roofs measured, their walls,
  storeys and windows drawn by rule. Building 240's two hip roofs are measured now, as the program
  stands roofs that meet in a valley on a plinth at their eaves. The other three are buildings that
  the landmark queue means to draw in detail one day; each stands in until its landmark comes. The
  other buildings of the queue in the LiDAR keep their blocks, every place where people live among
  them (Carlaw Park's blocks too, which OpenStreetMap tags as student housing), each with its reason
  (`landmarks/measured/exclusions.json`) (#108).
- **Measured massings on the Grafton and Newmarket campuses.** Near the camera, 93 Grafton Road (532)
  on the Grafton campus, and the Ray Meyer Building (901), Building 904, Structures Hall (906) and
  Building 909 on the Newmarket campus, are drawn from the LINZ 2024 LiDAR in place of their blocks,
  as the City campus's measured massings are: their layers and roofs measured, their walls, storeys
  and windows drawn by rule. Four more tiles of the same LiDAR were fetched for them. The other 34
  buildings of the two campuses keep their blocks, each with its reason: Grafton Hall, Building 523
  and Te Ako o Te Tui Early Childhood Centre as places where people live and a childcare centre;
  18 Carrick Place, which stands in another area of the map; the rest because the LiDAR shows too
  little roof inside their outlines (open ground, car parks, trees, a building under the ground) or
  because a model fails the check against the LiDAR from above (#120).

### Changed

- **Each school's name in te reo Māori on the site's root page.** Under its English name, each
  school on the list now has its name in te reo Māori, as the school gives it on its own site: Waipapa
  Taumata Rau (the University of Auckland), Te Wānanga Aronui o Tāmaki Makau Rau (AUT), Te Herenga
  Waka (VUW), Ōtākou Whakaihu Waka (Otago), Te Whare Wānanga o Waitaha (UC) and Te Kunenga ki
  Pūrehuroa (Massey), marked as te reo Māori for screen readers. VUW's, Otago's, UC's and Massey's
  lines, which gave their two names as one, now give them as the others do (#109).

### Fixed

- **The way under the Clock Tower East Wing's link is open.** The East Wing's landmark drew its link
  toward the Clock Tower as solid stone down to the ground, where the campus map has no ground floor
  under most of it and OpenStreetMap has a footway through a passage. The walk map leaves that ground
  open, so a walker could walk into the stone, and the view from behind them filled with its plain
  face; the default start's first heading leads there. The link now stands from 3.6 m up, the
  campus map's storey height (nothing measures its underside), and goes down to the ground only over
  the space the campus map has under its east third, as the map's blocks drew them; a walker passes
  under it in view. Seen from a distance, the map is unchanged; near 119 only the link and the
  ground under it change (#117).
- **The cards of the Clock Tower East Wing and 15 Eden Crescent say what is estimated.** Their
  cards said every size of the model was measured by LiDAR, while the underside of the East Wing's
  link toward the Clock Tower stands at the campus map's storey height, and two parts of 15 Eden
  Crescent's roofs are drawn on from the rest: nothing measures them. Each card now says what is
  estimated, as About does (#118).

## 2026-10-27

### Added

- **Otago World Model, at /otago/.** Another school on the site: the University of Otago | Ōtākou
  Whakaihu Waka, in 3D on the LINZ ground among the streets and buildings round it. The Dunedin
  campus has 94 buildings; "Other campuses" in the campus list takes the map to the Christchurch
  campus round Christchurch Hospital, where three buildings are tagged as Otago's. The 97 buildings
  come from OpenStreetMap, picked by their `operator` and `building=university` tags and their
  names, each one block at its OpenStreetMap height (21 from their number of levels), else at a
  default, and labelled by name. Otago Polytechnic's buildings, the students' association's, the
  School of Medicine on Christchurch Hospital's grounds (no tag the site reads says whose it is)
  and those with no name are left out, each with its reason. The Wellington and Invercargill
  campuses are not shown: OpenStreetMap names no university building at either and gives none
  Otago as its operator. Rooms, class times, semester dates and the paper list are not shown, and
  the status strip, the time panel, the card and About say why in Otago's own case. Residential
  colleges and childcare centres stay unnamed. Unofficial, with the project's own colours; nothing
  is taken from Otago (#111).
- **VUW's Pipitea and Te Aro campuses.** /vuw/ adds two campuses to Kelburn, each chosen from
  "Other campuses" in the campus list and standing in its own patch of Wellington from
  OpenStreetMap, on the LINZ ground. Pipitea has three buildings: Old Government Buildings,
  Rutherford House and the Law School Lecture Theatres. Te Aro has one, 139 Vivian Street, which
  OpenStreetMap names the Faculty of Architecture & Design; its unnamed neighbour on Wigan Street,
  and Te Auaha and NEC House, which OpenStreetMap does not tag as VUW's, stand among the
  surroundings. Halls of residence and flats stay unnamed, even where OpenStreetMap names VUW as
  their operator. Rutherford House stands at a default height: its card says the height is
  estimated, and About says why (#106).
- **VUW World Model, at /vuw/.** A third school on the site: the Kelburn Campus of Te Herenga
  Waka—Victoria University of Wellington, in 3D on the LINZ ground among Kelburn's houses and
  streets. Its 52 buildings come from OpenStreetMap, picked by their `operator` and
  `building=university` tags and their names, each one block at its OpenStreetMap height (43 from
  their number of levels), else at a default, and labelled by name: OpenStreetMap gives none of
  them a code. A building's card gives its name and height, says how the height was found, and
  links to its OpenStreetMap element. Rooms, class times, trimester dates and the course list are
  not shown, and the status strip, the time panel, the card and About say why in VUW's own case.
  Halls of residence and the childcare centre stay unnamed. Unofficial, with the project's own
  colours; nothing is taken from VUW (#101).
- **AUT's North and South campuses, at /aut/.** "Other campuses" in the campus list now takes the
  map to AUT's North Campus on Akoranga Drive, Northcote (15 buildings) and its South Campus on
  Great South Road, Manukau (8 buildings), each in its own patch of OpenStreetMap surroundings on
  the LINZ ground, as the University of Auckland's campuses away from the city are. Their buildings are
  picked by AUT's building code (a campus letter and a building letter) in their `ref` or as their
  whole name, and labelled by it; every South Campus building, and AY and AZ on the North Campus,
  has the code only as its name. North's AE Building is not shown as one of AUT's buildings:
  OpenStreetMap draws it as 15 separate outlines, which stand among the surroundings. AUT now
  shows 41 buildings, and About says which campuses are modelled (#103).
- **The Clock Tower East Wing drawn in detail.** Near the camera the map draws the Clock Tower East
  Wing (119) from code in place of its block: two storeys of rock-faced cream stone, two gabled
  pavilions toward the lawn and the car park, a plain stair tower rising between them,
  segmental-headed windows upstairs and narrow ones below, all white-framed, and a red tile roof,
  every height measured from the LINZ 2024 LiDAR. On the map it has the map's colours; from a
  walker's height on a computer with a graphics card, its own stone, glass and red clay tiles. Its
  back, its ends and the low link toward the Clock Tower, which no photograph shows, are drawn
  plainly. A click still opens its floors (#102).
- **9 Eden Crescent drawn in detail.** Near the camera the map draws 9 Eden Crescent (801) from code
  in place of its block: a white four-storey building whose street end on Eden Crescent shows a
  white top storey raked at one corner over three bays between two white piers, bands of windows,
  a vehicle way, a glazed entrance and a glazed corner under a canopy; along one side the top storey
  stands back behind a terrace, and plant stands on the flat roof. Every height is measured from the
  LINZ 2024 LiDAR, and the street end's openings from two Street View photographs of it. On the map
  it has the map's colours; from a walker's height on a computer with a graphics card, its own white
  paint, glass and aluminium. Its long sides and far end, which no photograph shows, are drawn
  plainly. A click still opens its floors (#107).

### Changed

- **The site's root lists the schools.** https://campusworldmodel.com/ is now a page of its own,
  in the project's colours: for each school on the site, its name, its city, how much of it the
  site shows, the date of its campus snapshot and a link to its map. It says that the project is
  unofficial and not affiliated with any of these universities, and it runs no script and no
  WebGL. Before, the root sent every visitor to /uoa/. An address that is not on the site now gets
  "No page at this address", with the same list, and status 404 (#99).

### Fixed

- **Bridges between buildings no longer stand on the street.** The surroundings drew every
  OpenStreetMap building from the ground up, so a bridge between two buildings was a solid block
  across the street under it, 4.3 to 17.5 m high. A building now starts at the height its tags
  give (`min_height`, else `building:min_level` storeys of 3.3 m), as a part of a building already
  did. Near the University of Auckland, 6 bridges and 3 other buildings now stand on that base with
  the ground open under them; AUT's map has one more, the University's Overbridge. 5 bridges whose
  tags give no base stay in the data, marked as bridges, and are not drawn or walked round, AUT's
  skybridge among them: a gap, not a guess. In the map's first view the Customhouse tower now
  starts 13.2 m up and AUT's skybridge is gone; near Grafton two bridges at the hospital are gone.
  Every other building keeps its look (#100).
- **VUW's status strip and time panel say trimester.** Where no dates are shown, the status strip
  and the time panel said "No semester dates are shown", and the strip listed "semester dates"
  among what is not shown, at every school: the words were shared, and a school could not replace
  them. VUW teaches in trimesters, and its About already said so. A school's words can now replace
  these two texts: at /vuw/ they say "No trimester dates are shown" and "trimester dates". The
  University of Auckland's and AUT's words do not change (#104).
- **Search on Tai Tokerau and Ardmore** no longer lists buildings under "Buildings with the most
  learning spaces": neither campus has any, so the list is empty again, as it was before #97 (#98).

## 2026-10-26

### Added

- **AUT World Model, at /aut/.** A second school on the site: the City Campus of Auckland
  University of Technology, in 3D on the LINZ ground among the city's buildings. Its 18 buildings
  come from OpenStreetMap, picked by their `operator` and `ref` tags, each one block at its
  OpenStreetMap height, else at a default, and labelled by its code and name. A building's card
  gives its code, name and height, says how the height was found, and links to its OpenStreetMap
  element. Floors, rooms, class times, semester dates and the course list are not shown: AUT
  publishes them, and the site shows them only with AUT's permission (its floor plans need a
  written agreement with MazeMap). The status strip, the time panel, the card and About say so in
  AUT's own words. Unofficial, with the project's own colours; nothing is taken from AUT (#97).

- **Old Choral Hall's range on Symonds Street drawn in detail.** Near Old Choral Hall (building
  104) the map now draws its south-west range from code, to sizes measured from the LiDAR survey:
  ten bays of red brick with cream dressings between two pavilions with giant columns in antis,
  rusticated pilasters and arched pediments, and the corner pavilion's face on Grafton Road. Every
  source shows the rest of the building during building works, so the rest keeps the map's
  estimated block: two storeys, flat-topped, plain walls. On the map it all has the map's colours.
  From a walker's height the range is drawn in brick and cream render, with glass and grey roofs, on
  a computer with a graphics card, and in the map's colours on phones and on computers without one.
  Its block still answers a click and opens on its floors. About now names brick and painted render
  among the landmarks' materials, and says that a building under works is drawn in detail only
  where the photographs show it as it stands (#88).

- **The General Library drawn in detail.** Near the General Library (building 109) the map now
  draws it from code, to sizes measured from the LiDAR survey: the tower slab with its ribbon
  windows floor by floor, the core and stair tower, the podium with its screens of white fins under
  a crown of folded hoods, the brick plinth on Alfred Street, the grey piers of the south-east end,
  and the glass canopy. On the map it has the map's colours. From a walker's height it is drawn in
  white concrete, brick, grey and glass on a computer with a graphics card, and in the map's colours
  on phones and on computers without one. It was checked against the LiDAR from above and against
  twelve Street View panoramas, which see its front, its two ends and its back wing's north-east
  side; the faces they do not show are drawn plain or after the faces they do show, and the south-east end is simpler than in the photographs. Its
  block still answers a click and opens on its floors. About now names brick and concrete among the
  landmarks' materials, and says that what no photograph shows is drawn plainly or after the parts that are shown (#80).

- **Maclaurin Chapel drawn in detail.** Near the camera the map draws Maclaurin Chapel (107) from
  code in place of its block: the white hexagonal chapel with its great corner window, its low green
  roof and slender spire, the bay beside it and the hall behind it, every height measured from the
  LINZ 2024 LiDAR. On the map it has the map's colours; from a walker's height on a computer with a
  graphics card, its own white walls, glass and light green metal roof. The small room beyond the
  bay, which a tree hides in the LiDAR and in every photograph, is drawn plainly, and so are the
  faces that the Street View photographs from Princes Street do not show. A click still opens its
  floors (#92).

### Fixed

- **Rooms on blank floors could be found in the search.** Floors where people live and childcare
  centres are left blank, but 95 codes of unnamed rooms on them were still in the search and put a
  pin on the blank floor: 59 on floors where people live, in 12 buildings, and 36 in the four childcare
  centres. The data build now leaves them out of the search, and a code typed for such a floor is
  placed in its building only, with no pin and no floor, and the search and the room card say why
  (#84).

## 2026-10-23

### Added

- **Measured massings.** Near the camera, five plain buildings of the City Campus are drawn from
  the LINZ 2024 LiDAR in place of their blocks: 113, 114 Building 114, 409 Security, 433 Fine Arts
  Studio Block 433 and 435 58 Symonds Street.
  A program measures their layers and roofs (flat, or sloping planes); their walls, storeys and
  windows are drawn by rule in their blocks' own colours, and a click still opens their floors.
  The building card and About name them. The other 43 small buildings in the LiDAR keep their
  blocks, among them every place where people live and every childcare centre, each with its
  reason (`landmarks/measured/exclusions.json`) (#79).

- **Old Government House drawn in detail.** Near Old Government House (building 102) the map now
  draws it from code, to sizes measured from the LiDAR survey: its two storeys and the ranges
  behind, the low hipped roofs on bracketed eaves, the chimneys, the bay, the balconies and the
  porch. On the map it has the map's colours. From a walker's height it is drawn in painted
  weatherboards with ochre trim, glass and pale roofs on a computer with a graphics card, and in the
  map's colours on phones and on computers without one. Trees hide it from all but two Street View
  panoramas, which see the upper storey of its south-east end, so its shape was checked against the
  LiDAR from above. Its block still answers a click and opens on its floors, and
  the two floors where people live stay blank. About now says the landmarks are drawn in their own
  materials (#75).

## 2026-10-22

### Changed

- **The Clock Tower on older Firefox.** Firefox 93 to 113 now show the blocks of buildings 105 and
  105S in place of the Clock Tower drawn in detail: the code that draws it now runs as a module
  worker, which Firefox has since version 114; the page itself already needs Chrome 94, Safari 16.4
  and Firefox 93 (#68).

### Fixed

- **A childcare centre's floor was drawn.** The ground floor of building 841, Nicholls Lane ECE
  (an early childhood education centre), showed 22 shapes of its spaces, unnamed. Childcare centres
  are left blank, and the data build now knows them by "ECE" as well as by "Early Childhood" and
  "Kōhanga Reo": its floor is blank, and its bar says it is a childcare centre (#69).

## 2026-10-21

### Added

- **The Clock Tower drawn in detail.** Near the Clock Tower the map now draws the building as it
  is, from code: the tower with its clock and pinnacles, the gabled pavilions, the windows and the
  long ranges either side, to sizes measured from a LiDAR survey. On the map it has the map's
  colours, and it lights up under the pointer and after dark as every other building does. From a
  walker's height it is drawn in stone, glass and slate on a computer with a graphics card, and in
  the map's colours on phones and on computers without one. It stands in place of the blocks of
  buildings 105 and 105S (its south range), which still answer a click and open on their floors.
  Further away nothing changes, and nothing of it is loaded. About and the building bar say which
  buildings are drawn in detail, and that the heights of the others are estimated from their
  floors (#66).

## 2026-10-19

### Fixed

- **On a slow screen a still walker view was drawn again and again.** Where a frame of the walker
  view took a second or more to draw, as with a software renderer, the view was drawn about once a
  second while nothing in it moved, and the computer was kept busy for nothing. It is now drawn
  once, as on a fast screen (#62).

## 2026-10-18

### Added

- **The walker's views at street level.** Seen from behind a walker or through its eyes, the
  campus is now drawn to look as near the real thing as the map allows, all by rule from what the
  sources already give: a sky lit from the real sun, with stars and a moon by night, haze, an
  exposure that follows the sun and the weather, ambient occlusion and a gentle bloom; every
  building, the University's and the city's, with storeys, windows in a recess, glass that reflects
  the sky, walls of plaster, brick, concrete, stone, glass or weatherboard chosen by where it
  stands, and a slowly changing pattern of lit rooms after dark; the ground as asphalt with lane
  lines, kerbs, paved footpaths, steps, rails, lawn and bare earth, and water with a reflection, all
  wet and glossy in rain; and trees with bark, leaves and a sway in the breeze. No doors, crossings,
  signs or lamps: none are mapped. The map view is unchanged. A software renderer
  or a phone gets the same sky and light without the effects. About says what is drawn by rule (#50).

### Fixed

- **On a slow screen the view stayed where a finger had turned it.** Walked on with the stick or
  the keys, the view comes back round behind the walker, as in a game. Where a frame of the walker
  view took a second or more to draw, as with a software renderer, it did not come round at all. It
  now comes round by the clock, however long a frame takes (#61).

### Documents

- The street-look skill, for giving the walker views their street look in another school's world
  model, or tuning or checking it here: what each layer draws and from what, the contract that
  keeps the map unchanged, and the checks (#57).

## 2026-10-17

### Added

- **A walker on the map.** "Take a walk" puts a small made-up person near the Clock Tower, to walk
  with the keyboard or the arrows on a phone. Its body, which walks, runs and stands at ease, is
  Quaternius's "Animated Human", given to the public domain (CC0). Its walks keep round the
  buildings, water and tree trunks and to OpenStreetMap's paths and streets, and end beside a
  building's nearest wall, as doors are not mapped. It goes into a building at street level, takes
  the nearest stairs or lift, and walks to a room keeping to corridors where it can, the building
  view following it. It can wander on its own from building to building. It is seen from above, from
  behind or through its eyes, says things in a bubble that other walkers near it hear, and opens an
  umbrella when Open-Meteo reports rain. Every walker looks the same: a student in a long-sleeved
  top and trainers, with a backpack on both shoulders, with nothing meant to mark a sex or a gender.
  Behind it, the camera stops in front of a wall, and where a building or a tree hides it, its shape
  shows through. Claude Code and other agents steer it with `npm run walker`, an MCP server or the
  `campus-walker` skill, all on the user's own computer (#40).

### Changed

- **The map has the screen.** The panel in the bottom-left corner (the term, the campuses, Take a
  walk and Other worlds) starts shut, as a small button with the campus's name, and opens when it
  is clicked or tapped; choosing a campus, opening a building, taking a walk or Escape shuts it
  again. On a phone or tablet a walk is steered as in a game: a stick in the bottom-left corner
  walks and turns the walker under the left thumb, the other thumb drags the view round, and as it
  walks the view comes back round behind it. The walk starts from behind the walker there; its
  panel is a slim bar under the top bar, with walking to a place and wandering behind a "⋯" button,
  and the ways into and out of a building are buttons in the bottom-right corner, above the
  building's card. Before, on a phone, the panel and its arrows covered half the screen and the
  floor list. A phone held sideways gets the same, and the top bar, the stick and the buttons keep
  clear of a notch (#47).
- **The walk folds away on a phone too.** On a touch screen the walker's bar (where it is, Map,
  Behind and Eyes) starts folded into a small "Walker" button under the top bar, and opens when
  tapped; its ⌃ folds it again. Each walk starts folded, and the panel opens by itself to say what
  went wrong when a way in or out fails (#49).

### Fixed

- **A link to a walk could open without the walker.** Opened in a tab in the background, or
  wherever the page was slow to draw its first frame, a link with `walk=1` showed the map with no
  walker, and the address lost `walk=1` and `view=`. The walk now starts once the map and its data
  are both in, in whichever order they come, and until then the address goes on asking for it (#48).
- **A walker's name stayed on the map after the walk.** Closing the walk, or an agent taking the
  last walker away, left the walker's name, and anything it was saying, where it had stood, over the
  building names round it, until something else redrew the labels. They now go with the last
  walker (#46).
- **About said the site has no analytics.** At campusworldmodel.com, Cloudflare, which serves the
  site, has counted page views and visits with its Web Analytics since the domain was set up. About
  now says so, and what it does not record (#45).

## 2026-10-15

### Added

- **Every campus on the map.** 55 more buildings, at Tai Tokerau, Tai Tonga, Leigh, Waiheke, Ardmore
  and 18 Carrick Place, each standing in OpenStreetMap surroundings of its own: 194 buildings in
  all, up from 139. Pick one from "Other campuses…" and the camera jumps there (#23).
- **The ground's real heights,** from the LINZ 8 m elevation model. The City Campus stands on its
  ridge above Grafton Gully, and buildings, streets, parks and trees stand on the ground. The
  attribution line credits LINZ (#27).
- **The real sun, the current weather and the seasons.** The sun stands where it does at the date
  and time shown. In Now mode the cloud, rain and fog follow Open-Meteo's current weather. The 21
  trees that OpenStreetMap tags as deciduous turn in autumn and stand bare in winter (#22).
- **Floors under the ground, seen through it.** In a building, the floors below the one at street
  level lie under the ground, and the floor list draws the ground as a dashed line between them.
  Open one and the ground turns see-through over it (#32).
- **Signs on the floor plan** for stairs, lifts, toilets, accessible toilets and showers. A room
  found by its code outlines the shape it stands on, and its card shows that shape's type (#21).

### Changed

- **A building opens on the floor at street level,** the one a visitor walks in on, and that floor
  stands on the ground. Before, a building opened on its lowest floor with learning spaces, and the
  whole building was lifted so that its lowest floor stood on the ground (#32).

### Fixed

- **The Southern Underpass stood on Symonds Street.** Building 331 runs under the street, but the
  campus map draws its ground floor as its two stairways joined by a strip about 0.1 m wide, and
  that strip stood across the road as a storey with windows, over a footing as long as the passage.
  A strip of floor no thicker than a wall is no longer drawn as a storey (13 buildings, under 5 m²
  from any one floor), and a footing goes only under what stands on the ground (#31).
- **Opened, the Southern Underpass's ground floor still had its strip,** running down Symonds
  Street as a slab, and no outer walls, not even round its stairways. Building view now leaves
  such strips out too (15 floors in 13 buildings). In all, 40 floors had no outer walls when opened:
  their outline could not be inset, and the thin walls meant to stand in were never drawn. 14 now
  have walls with windows and 26 the thin ones (#33).
- **About had the far campuses' error the wrong way round.** Shapes at Tai Tokerau are drawn about
  1.4% narrower east to west than they are, not 1% wider (#30).

### Documents

- The porting skill and `PROGRESS.md` caught up with the work of 14 and 15 October (#28).
- This changelog, and a "What's new" section at the top of the README, which is also laid out
  afresh with its text unchanged (#29).
- The README's pictures retaken from the live site, on the ground's heights and with every campus,
  and its counts brought up to date: 14,862 other spaces, 98 bare floors and 35 partly drawn
  (#30).
- Every pull request says how it was made: the model, the harness with its version and the
  thinking effort. The form asks for them and CI checks they are given (#34).
- Ready for other contributors and their agents: only the maintainer rebuilds `public/data/`, and
  a fresh clone is told why; `PROGRESS.md` says who "the user" is; the end-to-end tests suit macOS
  and Linux; the research browser keeps to one request a second and the hosts being studied (#37).

## 2026-10-14

### Added

- **Every space on a floor shows its type.** The shapes a floor plan draws without a name take the
  campus map's type, tinted by group: office, other lab, toilet or shower, stairs or lift, service,
  learning space not listed, other area. A legend lists the groups on the open floor, and pointing
  at a shape shows the type in the campus map's own words (#20).
- **Rooms stand as walls on their outlines.** In building view the facade, with its windows, stays
  below the open floor, and the camera frames the floor to fill the screen (#17, #18, which reached
  `main` through #19).
- **Floors the campus map leaves bare are marked.** 96 floors with nothing drawn and 34 with only a
  few spaces are marked in the floor list, and the building bar says so (#16).
- **Other worlds.** A link to the Tsinghua World Model, the project that inspired this one, with a
  2.2-second flight through space on the way. About and the README credit it (#8, #9).
- A GitHub button beside About, linking to the source code (#7).

### Changed

- **Buildings read as buildings:**
  - roofs have a colour of their own (#10);
  - floors that are alike are drawn as one block, 471 blocks down to 303 (#11);
  - a rim runs round every roof in the open, and edges are firmer (#12);
  - walls have storeys and windows, with a darker ground storey (#13);
  - trees have a crown and a trunk, and streets have an edge; the README pictures are new (#14).

### Documents

- The porting skill caught up with the look, the other worlds and what CI taught (#15).

## 2026-10-13

### Added

- **First release.** It has:
  - a 3D City, Grafton and Newmarket campus from the University's public campus map and
    OpenStreetMap;
  - a cut-away view of each building, floor by floor, with its learning spaces;
  - search for room codes, buildings and subject codes;
  - "Now" and "Preview" with the 2026 academic calendar;
  - day and night lighting, with the current temperature from Open-Meteo;
  - About with every source and its licence, and a phone layout;
  - unit and end-to-end tests, and publishing to GitHub Pages.
- **The rest of each floor** is drawn as plain shapes without names: 14,508 shapes on 490 floors
  (#3).
- **Each building is stacked floor by floor** from the campus map's outlines, so podiums, towers,
  setbacks and courtyards show (#4).
- **The city round the campus** is drawn with OpenStreetMap's building parts and roof shapes, with
  the Sky Tower at its full height (#5).
- A second copy of the site at <https://campusworldmodel.com/uoa/>. The repository is renamed
  `campus-world-model`.
- The porting skill, for taking the project to another university.

### Fixed

- Nine floors whose outline on the campus map belongs to another building are now drawn over their
  own building's footprint, and the building bar says so (#2).

### Documents

- `AGENTS.md`, `docs/standards.md`, `CONTRIBUTING.md` and the issue and pull-request forms: the rules
  and checks every change follows. A deploy now waits for the end-to-end tests (#1).
- The porting skill caught up, and the decision that a University building takes its shape from the
  campus map alone is recorded (#6).
