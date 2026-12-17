// Where people meet on the University of Otago's map (src/shared/socialPlaces.ts; docs/schools/DESIGN.md,
// section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "dunedin",
  spawn: "Science Library",
  places: [
    // by its name
    { name: "Science Library", kind: "library", at: [-269, 229.5], heading: 5.97, source: "way/102642945", hotspot: true },
    // by its name
    { name: "Te Uniana University Union Building", kind: "student-centre", at: [-287.5, -10], heading: 4.84, source: "way/102671411", hotspot: true },
    // tagged landuse=grass
    { name: "Union Lawn", kind: "open-space", at: [-308, 56], heading: 0, source: "way/564153548", hotspot: true },
  ],
  walkStart: { at: [-269, 229.5], facing: [-278, 258] },
};
export default social;
