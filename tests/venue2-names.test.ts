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
    for (const name of ["Alice", "小明", "Lincoln", "Victoria", "Haut Cafe", "Aroha Ngata", "Auckland Walker", "Lucy", "👩‍🎓 Mia", "O'Neil-Smith", "Study Uni Group"]) {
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
