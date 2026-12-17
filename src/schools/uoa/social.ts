// Where people meet on the University of Auckland's map (src/shared/socialPlaces.ts; docs/schools/
// DESIGN.md, section 12, item 4): data only. These are the places the City Campus had before
// every school had its own (the Venue's landmarks and the app's hotspots of 2026-11 and 2026-12), kept
// as they were: a figure still starts on the Quad and Street Walk still starts across the road west of
// the Clock Tower. Most stand at a building's middle, which the walker's map moves to open ground.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "city",
  spawn: "Quad",
  places: [
    { name: "Quad", kind: "open-space", at: [-42, 219], heading: 1.3, source: "105", hotspot: true, labelKey: "social.hotspot.quad" },
    { name: "General Library", kind: "library", at: [18, 120], heading: 3.1, source: "109", hotspot: true, labelKey: "social.hotspot.library" },
    { name: "Kate Edger", kind: "student-centre", at: [38, 19], heading: 0.4, source: "315", hotspot: true, labelKey: "social.hotspot.kateEdger" },
    { name: "Science Centre", kind: "other", at: [-63, -111], heading: 0.2, source: "302", hotspot: true, labelKey: "social.hotspot.science" },
    { name: "OGGB", kind: "other", at: [202, -69], heading: 4.8, source: "260", hotspot: true, labelKey: "social.hotspot.oggb" },
    { name: "Clock Tower", kind: "other", at: [-42, 219], heading: 1.3, source: "105" },
    { name: "Engineering", kind: "other", at: [82, -103], heading: 0, source: "405" },
    { name: "Albert Park", kind: "open-space", at: [-120, 210], heading: 0, source: "relation/9636962" },
  ],
  // the lawn across the road west of the Clock Tower, facing the tower, the view 12 degrees lower so that
  // it takes in the whole tower (walker.ts)
  walkStart: { at: [-48, 218], facing: [31, 229], pitch: -12 },
};
export default social;
