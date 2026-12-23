// The safety code of two friends (docs/venue-protocol-v2.md, 8): 60 digits, 30 for each. The same digits on both sides
// mean that both see the same devices, so nobody put a key of their own in between.
import { VENUE2, sha256, utf8 } from "./bytes.ts";

export interface SafetyParty {
  party: string;
  /** The key ids of this party's devices. */
  keys: readonly string[];
}

async function digitsOf(p: SafetyParty): Promise<string> {
  const hash = await sha256(utf8(`${VENUE2} safety\n${p.party}\n${[...p.keys].sort().join("\n")}`));
  let n = 0n;
  for (const b of hash) n = n * 256n + BigInt(b);
  return (n % 10n ** 30n).toString().padStart(30, "0");
}

/** The code in twelve groups of five digits: the part of the smaller party id first, so that both see the same. */
export async function safetyCode(a: SafetyParty, b: SafetyParty): Promise<string[]> {
  const [first, second] = a.party < b.party ? [a, b] : [b, a];
  return ((await digitsOf(first)) + (await digitsOf(second))).match(/.{5}/g)!;
}
