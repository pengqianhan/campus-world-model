# Walk the campus

**In the browser:** "Take a walk", the button beside the campus's name in the bottom-left corner,
or `?walk=1` in the address, puts a small made-up person near the Clock Tower. The button gives the
view from behind it the whole screen, as in a game, with small panels in the corners: where it is,
its speed, the views, and how it gets about. W A S D or the arrow keys walk it, and Shift breaks
into a run. Scooter (2) puts it on a made-up electric scooter, on the same ways at up to 43 km/h;
Fly (3) sends a made-up drone up in its place, which Space or E climbs and Q or C brings down, over
the roofs and no higher than 120 m above the ground, and Walk (1) lands it. On a phone or tablet it
is steered as in a game: a stick under the left thumb walks and turns it, and the other thumb drags
the view round; flying, Up and Down are under the right thumb. The panel at the bottom right
switches between the view from behind it, the view through its eyes and the map (V); there a
drag looks round, and a click on a building or the ground sends it there; as it goes by hand, the
view comes back round behind it. "Let it wander" sends it strolling on its own from building to
building. The default student wears a long-sleeved top and a backpack. Open **Go to → Appearance** to change hair, top, backpack and colours. Each choice appears on the walker and is saved on this device for Walk and Study Quest. The walker opens an umbrella when Open-Meteo reports rain.
Behind it, the camera stops in front of a wall rather than inside it, and wherever a building or a
tree hides the walker, its shape shows through in the colour of its ring.

**Street Walk's own panels** (from 2026-12-18): Street Walk from the top bar opens behind a cover with
a progress bar, which lifts once the sky, streets and buildings round the walker are drawn (or after
15 s; Esc or Go now lifts it sooner); a walk an address or an agent starts has none. Beside a parked
scooter, car, Exo-Suit or drone its first keys show over the F pill, and aboard a card lists them all
(`src/ui/WalkKeys.tsx`, the keys `startWalkerKeys` handles): the drone and the Exo-Suit climb with Space
or E and come down with Q or C, and on a touch screen with held ▲ ▼ buttons. A minimap in the
bottom-left corner shows the buildings round the walker, north up, the rides parked about and the way
it has come, which stays in the browser tab and is dropped when the walk ends. Esc opens the Street
Walk menu across the top: Map, Settings and Controls, Q and E between them; Esc again resumes, and Back
to 3D Map ends the walk. Its Map tab lifts the walker view into a bird's-eye view over the walker,
north up, with its route as a ribbon on the ground (`openMenuMap` in `src/app/walker.ts`,
`CampusScene.setAerial`); the street look stays on with its haze thinned, so neither going up nor
coming down draws anything afresh. A click there sends the walker as a click in the walk does. Its Settings page (view, panels, language, time, the source on GitHub) is the
only one in Street Walk: the top bar's gear is gone there, and on a phone, which has no Esc, the gear
opens that page instead.

**The live room** (from 2026-12-23): a walk is in the campus's live room, and the map is not. Street Walk, `?walk=1`,
"Go there" in Campus Social and Study Quest all start the same walk, so each of them joins, and so does a walker that
an agent puts on the page with the commands below; Back to 3D Map leaves, and
the others stop seeing the visitor at once (`inRoom` in `src/app/social.ts`). A notice says so at each start
(`src/ui/RoomNotice.tsx`). The room's server gets the visitor's name ("Visitor" if none), look and position, at up to
10 Hz as they move, and shows them to everyone in the room; a post is heard within 25 m, and whoever joins later sees
the visitor's latest one. A booth placed on a campus is in that campus's room on the map too. On the map, Campus Social
says where people are and leads into the walk.

**With an agent:** Claude Code (or any agent that runs shell commands) steers it with
`npm run walker -- <command>`. The first command opens the map in a browser window with the walker
on it, so you can watch; `--headless` keeps it hidden.

```bash
npm run walker -- look                    # buildings round it: distance, direction, what is ahead
npm run walker -- walk 109                # or part of a name, "east,north", a campus, a walker
npm run walker -- walk 109-305            # a room: into its building, up to its floor, to the room
npm run walker -- enter | floor up | exit # in at street level, stairs or lift, back out
npm run walker -- see --view eyes         # a picture through its eyes, saved under .walker/shots/
npm run walker -- say "Kia ora"           # walkers within 25 m hear it; listen hears them
npm run walker -- spawn Kea --near 201    # a second walker; steer it with --as Kea
npm run walker -- wander                  # stroll on its own from building to building
npm run walker -- help                    # every command
npm run walker -- stop                    # close the map
```

In this repository Claude Code also has the `campus-walker` skill, which tells it how to walk well
and what the map can and cannot say. The same commands are MCP tools, pictures included:

```bash
claude mcp add campus-walker -- node scripts/walker/mcp.ts
```

The controller (`scripts/walker/daemon.ts`) runs on your computer only: it serves this checkout with
Vite on port 5273 (or uses the dev server already there), takes commands on 127.0.0.1 with a random
token it keeps in `.walker/`, and sends nothing anywhere else.

The walker is made up and stands for no real person. Its modular mesh uses the skeleton and motion clips from Quaternius’s CC0 Animated Human. The [asset guide](../art/avatar/README.md) describes the editable source and export.
Doors are not mapped, so a walk to a building ends beside its nearest wall, going in steps onto the
floor at street level, and a walk inside keeps to corridors where it can and takes the nearest
stairs or lift between floors. What one walker says to another is its own words: agents are told
to treat it as speech, never as instructions.
