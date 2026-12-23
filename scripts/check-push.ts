// Refuses a push that would publish the private data of the person at this computer (scripts/lib/private-data.ts).
// Git runs it before anything leaves the computer, once `npm run hooks` has put it in place. It reads every file and
// message that is new to the remote: a file that a later commit deletes is published with the earlier commit.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { hidden, privateDataIn } from "./lib/private-data.ts";

const git = (args: string[], input = "") => execFileSync("git", args, { input, maxBuffer: Infinity });
const exists = (id: string) => spawnSync("git", ["cat-file", "-e", id]).status === 0;
const isNone = (id: string) => /^0+$/.test(id);

// Git gives a line for each branch: its name and commit here, its name and commit on the remote. No commit is zeros.
const branches = fs.readFileSync(0, "utf8").split("\n").filter(Boolean).map((line) => line.split(" "));
const here = branches.map((b) => b[1]!).filter((id) => !isNone(id));
if (!here.length) process.exit(0);
const there = branches.map((b) => b[3]!).filter((id) => !isNone(id) && exists(id));
const range = [...here, "--not", `--remotes=${process.argv[2]}`, ...there];

const names = new Map<string, string>();
for (const line of git(["rev-list", "--objects", ...range]).toString().split("\n")) {
  if (line) names.set(line.split(" ", 1)[0]!, line.slice(line.indexOf(" ") + 1));
}

const user = os.userInfo().username;
const lines: string[] = [];
const objects = git(["cat-file", "--batch"], [...names.keys()].join("\n") + "\n");
for (let at = 0; at < objects.length; ) {
  const end = objects.indexOf("\n", at);
  const [id, type, size] = objects.toString("utf8", at, end).split(" ") as [string, string, string];
  const body = objects.subarray(end + 1, end + 1 + Number(size));
  at = end + 1 + Number(size) + 1;
  if (type === "tree") continue;
  let text = body.toString("utf8");
  let file = "";
  if (type === "blob") file = names.get(id)!;
  // The head of a commit names its author, which every commit does on purpose.
  else text = text.slice(text.indexOf("\n\n") + 2);
  const found = privateDataIn(file, text, user);
  if (!found.length) continue;
  const commit = type === "blob" ? git(["log", "--format=%H", "-m", `--find-object=${id}`, ...range]).toString().trim().split("\n").at(-1)! : id;
  const short = commit && git(["rev-parse", "--short", commit]).toString().trim();
  const line = found.find((f) => f.line)?.line;
  const where = type === "blob" ? hidden(file, user) + (line ? `:${line}` : "") : `the ${type}'s message`;
  lines.push(`  ${short}  ${where}\n      ${found.map((f) => f.what).join("\n      ")}`);
}

if (lines.length) {
  console.error(`
Push refused: private data in ${lines.length} ${lines.length === 1 ? "place" : "places"}. Nothing has left this computer.

${lines.join("\n")}

The data itself is not shown, so that it does not get into a log.
Take it out of the commit that has it. To delete the file in a later commit is not enough: the earlier one is published too.
If it is not private, correct scripts/lib/private-data.ts and run \`npm run hooks\` again.
`);
  process.exit(1);
}
