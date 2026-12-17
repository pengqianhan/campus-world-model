// Where people meet on Massey University's map (src/shared/socialPlaces.ts; docs/schools/DESIGN.md,
// section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// The snapshot names no student centre on the Manawatū campus.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "manawatu",
  spawn: "Library",
  places: [
    // tagged amenity=library
    { name: "Library", kind: "library", at: [-255.5, 247.5], heading: 0.27, source: "way/173556203", hotspot: true },
    // tagged leisure=pitch
    { name: "The Oval", kind: "open-space", at: [-93, 407.5], heading: 0, source: "way/489284870", hotspot: true },
  ],
  walkStart: { at: [-255.5, 247.5], facing: [-240, 305] },
};
export default social;
