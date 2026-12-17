// Where people meet on Lincoln University's map (src/shared/socialPlaces.ts; docs/schools/DESIGN.md,
// section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// The snapshot names no student centre on the Lincoln campus.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "lincoln",
  spawn: "Ivey Hall",
  places: [
    // tagged amenity=library, alt_name George Forbes Memorial Library
    { name: "Ivey Hall", kind: "library", at: [94, -71], heading: 0.86, source: "way/193053945", hotspot: true },
    // tagged landuse=grass
    { name: "Forbes Lawn", kind: "open-space", at: [91, 30.5], heading: 0, source: "way/219731055", hotspot: true },
  ],
  walkStart: { at: [94, -71], facing: [123, -46] },
};
export default social;
