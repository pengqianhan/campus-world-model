// Where people meet on Victoria University of Wellington's map (src/shared/socialPlaces.ts; docs/schools/
// DESIGN.md, section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// The snapshot tags no library on the Kelburn Campus, so a figure starts at the Student Union Building.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "kelburn",
  spawn: "Student Union Building",
  places: [
    // by its name
    { name: "Student Union Building", kind: "student-centre", at: [71.5, 86.5], heading: 0.89, source: "way/26127578", hotspot: true },
    // by its name
    { name: "The Hub", kind: "student-centre", at: [25.5, 15.5], heading: 5.98, source: "way/252032254", hotspot: true },
    // tagged landuse=grass
    { name: "Hunter Lawn", kind: "open-space", at: [65, 257], heading: 0, source: "way/252378345", hotspot: true },
  ],
  walkStart: { at: [71.5, 86.5], facing: [103, 111] },
};
export default social;
