// Where people meet on AUT's map (src/shared/socialPlaces.ts; docs/schools/DESIGN.md,
// section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// The snapshot names no student centre and no open square on the City Campus.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "city",
  spawn: "AUT Library",
  places: [
    // tagged amenity=library
    { name: "AUT Library", kind: "library", at: [36.5, -16.5], heading: 0.04, source: "way/104475947", hotspot: true },
  ],
  walkStart: { at: [36.5, -16.5], facing: [38, 8] },
};
export default social;
