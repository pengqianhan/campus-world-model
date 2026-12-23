import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanName } from "../src/shared/venue2/names.ts";

const json = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

describe("names that nobody verified", () => {
  it("cannot be the name of a school on this site, in any of its languages", () => {
    const schools = json(".github/schools.json") as string[];
    for (const locale of ["en", "zh"]) {
      const words = json(`src/i18n/locales/${locale}.json`).picker.schools as Record<string, { name: string; reo?: string }>;
      for (const id of schools) {
        for (const full of [words[id]!.name, words[id]!.reo].filter((n) => n !== undefined)) {
          // A full name can be longer than a name may be; the part that fits must not get through either.
          expect(cleanName(full), full).toHaveProperty("problem");
        }
      }
    }
    for (const short of ["UoA", "AUT", "vuw", "UC", "NJU", "AUT Library", "Ask AUT!", "U.O.A", "南大"]) {
      expect(cleanName(short), short).toEqual({ problem: "refused" });
    }
  });

  it("cannot claim to be official", () => {
    for (const name of ["Official Venue", "OFFICIAL", "ｏｆｆｉｃｉａｌ", "官方客服", "Lincoln Uni", "Uni of Otago", "Otago University"]) {
      expect(cleanName(name), name).toEqual({ problem: "refused" });
    }
  });

  it("lets everyone else be", () => {
    for (const name of ["Alice", "小明", "Lincoln", "Victoria", "Haut Cafe", "Aroha Ngata", "Auckland Walker", "Lucy", "👩\u200D🎓 Mia", "O'Neil-Smith", "Study Uni Group"]) {
      expect(cleanName(name), name).toEqual({ name });
    }
  });

  it("keeps what can be seen, up to 24 characters", () => {
    expect(cleanName("  Al\u0000ice \n  B ")).toEqual({ name: "Al ice B" });
    expect(cleanName("A\u202Elice\u200B")).toEqual({ name: "Alice" });
    expect(cleanName("字".repeat(24))).toEqual({ name: "字".repeat(24) });
    for (const bad of ["", "   ", "\u200B", "字".repeat(25), 5, null, undefined]) expect(cleanName(bad), String(bad)).toEqual({ problem: "length" });
  });
});

describe("signs that nobody can see", () => {
  // Zero width space, non-joiner and joiner, word joiner, soft hyphen, Hangul fillers, a variation selector, blank Braille.
  const UNSEEN = ["\u200B", "\u200C", "\u200D", "\u2060", "\u00AD", "\u115F", "\u1160", "\u3164", "\uFFA0", "\uFE0F", "\u034F"];

  it("do not hide a refused name", () => {
    for (const sign of UNSEEN) {
      for (const [a, b] of [["Of", "ficial"], ["U", "oA"], ["A", "UT"], ["官", "方"], ["南", "大"], ["Universit", "y of Auckland"]]) {
        expect(cleanName(a + sign + b), `${a}+${b} ${sign.codePointAt(0)!.toString(16)}`).toEqual({ problem: "refused" });
      }
    }
  });

  it("are not a name, and are not kept in one", () => {
    for (const sign of [...UNSEEN, "\u2800"]) {
      expect(cleanName(sign + sign), sign.codePointAt(0)!.toString(16)).toEqual({ problem: "length" });
      expect(cleanName(`Ali${sign}ce`)).toEqual({ name: "Alice" });
    }
  });

  it("stay inside an emoji that is made of several", () => {
    for (const name of ["Ana \u{1F469}\u200D\u{1F680}", "\u2764\uFE0F Bo", "\u{1F469}\u{1F3FD}\u200D\u{1F4BB}"]) expect(cleanName(name)).toEqual({ name });
  });
});
