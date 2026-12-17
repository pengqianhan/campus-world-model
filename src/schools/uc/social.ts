// Where people meet on the University of Canterbury's map (src/shared/socialPlaces.ts; docs/schools/DESIGN.md,
// section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// The snapshot names no student centre on the Ilam campus.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "ilam",
  spawn: "Engineering and Physical Sciences Library",
  places: [
    // tagged amenity=library
    { name: "Engineering and Physical Sciences Library", kind: "library", at: [272.5, 289], heading: 5.72, source: "way/133034308", hotspot: true },
    // tagged leisure=park
    { name: "C-Block Lawn", kind: "open-space", at: [166, 94.5], heading: 0, source: "way/96555025", hotspot: true },
  ],
  walkStart: { at: [272.5, 289], facing: [255, 316] },
};
export default social;
