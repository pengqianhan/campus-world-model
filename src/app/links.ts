// Addresses outside this site that the interface links to.
export const REPO = "https://github.com/pengqianhan/campus-world-model";

/** The point cloud the landmarks are measured from: Auckland Part 1, New Zealand 2024, on OpenTopography. */
export const LANDMARK_LIDAR = "https://doi.org/10.5069/G9HH6H8T";
/** LINZ's page on attributing elevation data, which its short credit ("Sourced from LINZ. CC BY 4.0") asks a web page to link to. */
export const LINZ_ELEVATION_CREDIT = "https://www.linz.govt.nz/products-services/data/licensing-and-using-data/attributing-elevation-or-aerial-imagery-data";

/** The site whose root sends a visitor to a campus, and whose /about/ has a section for each school (scripts/lib/picker.ts). */
export const SITE = "https://campusworldmodel.com/";

/**
 * The root a page links to. Served at /<id>/, as on the Cloudflare site and its previews, the page links to the
 * root it is served from; any other copy (the GitHub Pages one at /campus-world-model/) has no such root, so it
 * links to SITE's.
 */
export function homeHref(base: string, id: string): string {
  return base === `/${id}/` ? "/" : SITE;
}

/** The address of a school's section of About: /about/#<id> on the root `homeHref` gives. */
export function aboutHref(base: string, id: string): string {
  return `${homeHref(base, id)}about/#${id}`;
}

/**
 * The list of every campus, on the root `homeHref` gives. The root sends a visitor on to the campus they last
 * opened (scripts/lib/picker.ts, ROOT_SCRIPT); ?all asks it to stay and show the list.
 */
export function schoolsHref(base: string, id: string): string {
  return `${homeHref(base, id)}?all`;
}

/** The localStorage key under which a school's page notes that it was the last campus opened, for the root to read. */
export const LAST_SCHOOL_KEY = "campus.lastSchool.v1";
