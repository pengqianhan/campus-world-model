// `npm run hooks`, once in each clone: from then on Git runs scripts/check-push.ts before each push. The hook gets a copy
// of the check, so that it works on every branch and in every worktree, also where the branch does not have the script.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MADE_HERE = "# Made by `npm run hooks`.";
const hooks = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-path", "hooks"], { encoding: "utf8" }).trim();
const hook = path.join(hooks, "pre-push");

if (fs.existsSync(hook) && !fs.readFileSync(hook, "utf8").includes(MADE_HERE)) {
  console.error("There is a pre-push hook already that this script did not make. It stays as it is, and the check is not in place.");
  process.exit(1);
}
for (const file of ["check-push.ts", "lib/private-data.ts"]) {
  const copy = path.join(hooks, "check-push", file);
  fs.mkdirSync(path.dirname(copy), { recursive: true });
  fs.copyFileSync(path.join(import.meta.dirname, file), copy);
}
fs.writeFileSync(hook, `#!/bin/sh\n${MADE_HERE} Refuses a push that holds private data.\nexec node "$(dirname "$0")/check-push/check-push.ts" "$@"\n`, { mode: 0o755 });
console.log("Each push from this clone is now checked for private data (scripts/check-push.ts).");
