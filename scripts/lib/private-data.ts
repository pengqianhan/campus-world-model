// What must not be published: the data of the person whose computer made it. scripts/check-push.ts looks for it in
// each push. It knows only the kinds below; a new kind gets a line here and a test.

export const HOME = "the path of a person's home folder";
export const USER = "this computer's user name";
export const NETWORK = "where an internet connection is: the postcode or the operator";
export const LOCAL_FILE = "a file that a tool keeps on its own computer";

/** C:\Users\…, C:/Users/…, /c/Users/…, /Users/…, /home/… and C--Users-…, the way Claude Code names a folder. */
const HOME_RE =
  /((?:\b[A-Za-z]:[\\/]+Users[\\/]+|(?<![\w.-])(?:(?:\/mnt)?\/[a-z])?\/(?:Users|home)\/|\b[A-Za-z]--Users-))([^\\/\s"'`<>$%{}()*|:;,]+)/g;
/** Names that stand for anyone, and the user of GitHub's own computers. */
const ANYONE = new Set(["you", "me", "name", "user", "username", "your-name", "public", "runner"]);
/** As JSON, the way Cloudflare's local runtime saves it. Map data has coordinates by right, so those are not looked for. */
const NETWORK_RE = /"(?:postalCode|asOrganization)\\?"\s*:/;
const LOCAL_FILE_RE = /(?:^|\/)(?:\.wrangler\/|\.claude\/settings\.local\.json$|\.(?:env|dev\.vars)(?!\.(?:example|sample)$)(?:\.[^/]*)?$)/;

/** A name with a digit in it is looked for everywhere. Any other can be a word or the project's own name. */
function userRe(user: string): RegExp | null {
  return /\d/.test(user) ? new RegExp(`(?<![A-Za-z0-9])${user.replace(/[^A-Za-z0-9]/g, "\\$&")}(?![A-Za-z0-9])`, "gi") : null;
}

/** "…" and "..." are no names. */
const holdsHome = (text: string) => [...text.matchAll(HOME_RE)].some((m) => /[\p{L}\p{N}]/u.test(m[2]!) && !ANYONE.has(m[2]!.toLowerCase()));

export interface Finding {
  what: string;
  /** From 1; 0 is the file's own name. */
  line: number;
}

/** Each kind once, at the first line that has it. */
export function privateDataIn(file: string, text: string, user: string): Finding[] {
  const name = userRe(user);
  const kinds: [string, (text: string) => boolean][] = [
    [HOME, holdsHome],
    [USER, (t) => name !== null && t.search(name) >= 0],
    [NETWORK, (t) => NETWORK_RE.test(t)],
  ];
  const found: Finding[] = LOCAL_FILE_RE.test(file) ? [{ what: LOCAL_FILE, line: 0 }] : [];
  for (const [what, holds] of kinds) {
    if (holds(file)) found.push({ what, line: 0 });
    else if (holds(text)) found.push({ what, line: text.split("\n").findIndex(holds) + 1 });
  }
  return found;
}

/** A file's name for the message, without the person's name. */
export function hidden(file: string, user: string): string {
  const name = userRe(user);
  const shown = file.replace(HOME_RE, "$1***");
  return name ? shown.replace(name, "***") : shown;
}
