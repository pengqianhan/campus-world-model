// Where people meet on the University of Waikato's map (src/shared/socialPlaces.ts; docs/schools/DESIGN.md,
// section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// The snapshot tags no library on the Hamilton campus (the element named Library at -37.7929, 175.3261 is not the University's), so a figure starts at the Student Centre.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "hamilton",
  spawn: "Student Centre",
  places: [
    // by its name
    { name: "Student Centre", kind: "student-centre", at: [43, -213.5], heading: 5.8, source: "relation/19815926", hotspot: true },
    // tagged landuse=grass
    { name: "Village Green", kind: "open-space", at: [-91.5, -153], heading: 0, source: "way/624321942", hotspot: true },
  ],
  walkStart: { at: [43, -213.5], facing: [31, -190] },
};
export default social;
