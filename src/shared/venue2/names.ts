// The rule for names that nobody verified (docs/venue-protocol-v2.md, 4.4): none may look like a school or like an
// official account. tests/venue2-names.test.ts holds the list below to the schools on this site.

export const MAX_NAME_CHARS = 24;

export type NameProblem = "length" | "refused";

/** Each school's place or person, as it stands beside "University", "Uni" or "College". */
const BESIDE_UNIVERSITY = ["auckland", "victoria", "wellington", "otago", "canterbury", "massey", "waikato", "lincoln", "nanjing"];

/** Short names. They count only as a whole word: "Haut" is a name, "AUT" is a university. */
const WHOLE_WORDS = ["uoa", "aut", "vuw", "uc", "nju", "南大"];

/** Names that say enough wherever they stand, written as `plain` writes them. */
const ANYWHERE = [
  "official",
  "官方",
  "waipapa taumata rau",
  "wananga aronui",
  "herenga waka",
  "whakaihu waka",
  "whare wananga",
  "kunenga ki purehuroa",
  "奥克兰大学",
  "奥克兰理工",
  "维多利亚大学",
  "惠灵顿大学",
  "奥塔哥大学",
  "坎特伯雷大学",
  "梅西大学",
  "怀卡托大学",
  "林肯大学",
  "南京大学",
];

const UNIVERSITY = "(?:university|uni|college)";
const PLACES = BESIDE_UNIVERSITY.join("|");
const SCHOOL_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${UNIVERSITY} of (?:technology )?(?:${PLACES})|(?:${PLACES}) ${UNIVERSITY})(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])(?:${WHOLE_WORDS.join("|")})(?![\\p{L}\\p{N}])`,
  "u",
);

/**
 * Signs that show nothing: joiners, fillers, selectors, the blank Braille cell. The group is the joiner and the selector
 * inside an emoji, which stay: a woman and a rocket make an astronaut.
 */
const UNSEEN_RE =
  /((?<=\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F]*)\u200D(?=\p{Extended_Pictographic})|(?<=\p{Extended_Pictographic})\uFE0F)|[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Co}\p{Cn}\p{Cs}\u2800]/gu;

/** Lower case, without accents, with one space for every run of other signs, so that "U.O.A" is not a way round. */
function plain(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(?<=\b\p{L})\.(?=\p{L}\b)/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The name as it is kept: control signs and signs nobody can see taken out, one space between words. */
export function cleanName(input: unknown): { name: string } | { problem: NameProblem } {
  if (typeof input !== "string" || input.length > 200) return { problem: "length" };
  const name = input
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(UNSEEN_RE, (_, inEmoji?: string) => inEmoji ?? "")
    .replace(/\s+/gu, " ")
    .trim();
  const length = [...name].length;
  if (length === 0 || length > MAX_NAME_CHARS || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(name)) return { problem: "length" };
  const p = plain(name);
  return SCHOOL_RE.test(p) || ANYWHERE.some((s) => p.includes(s)) ? { problem: "refused" } : { name };
}
