// Where people meet on Nanjing University's map (src/shared/socialPlaces.ts; docs/schools/DESIGN.md,
// section 12, item 4): data only. Every name is the OpenStreetMap snapshot's own, from the
// element given as its source; each point stands on open ground beside it, in metres east and north.
// The snapshot names no square and no lawn inside the Xianlin grounds, so the open space is a park.
// It is a proposal, and the choice is the maintainer's. The recon proposed 啓園 (way/963943128,
// leisure=garden), but it is the courtyard of 文学院 (the inner ring of relation/2531767): the
// building closes it on every side, so no walk reaches it. Other named open places in the grounds
// are 紫云海 (way/881594562, leisure=garden) and 科源广场 (way/448907855, landuse=recreation_ground).
// Gulou and Pukou were not searched for places.
// Someone who knows the campus is welcome to correct a place by an issue or a pull request.
import type { SchoolSocial } from "../../shared/socialPlaces.ts";

const social: SchoolSocial = {
  campus: "xianlin",
  spawn: "杜厦图书馆",
  places: [
    // tagged amenity=library, operator=南京大学; on the footway west of it
    { name: "杜厦图书馆", kind: "library", at: [99, -340], heading: 1.99, source: "relation/14737621", hotspot: true },
    // by its name only (building=yes); on the lane north-east of it, towards the library
    { name: "敬文学生活动中心", kind: "student-centre", at: [-23, -375], heading: 3.79, source: "way/99814435", hotspot: true },
    // tagged leisure=park; on the grass by its path, away from its water
    { name: "香雪海", kind: "open-space", at: [-418.5, 74.5], heading: 0, source: "way/608727860", hotspot: true },
  ],
  walkStart: { at: [99, -340], facing: [178.2, -375.3] },
};
export default social;
