import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HOME, LOCAL_FILE, NETWORK, USER, hidden, privateDataIn } from "../scripts/lib/private-data.ts";

// Put together here, so that this file does not hold what the check looks for.
const windows = ["C:", "Users", "mia", "work"].join("\\");
const place = `{ "${"postal" + "Code"}": "0000" }`;

describe("what a push must not publish", () => {
  const found = (text: string, file = "src/a.ts", user = "mia") => privateDataIn(file, text, user).map((f) => f.what);

  it("is a home folder, in each way that a tool writes one", () => {
    const slashes = windows.replaceAll("\\", "/");
    const ways = [windows, windows.replaceAll("\\", "\\\\"), slashes, `file:///${slashes}`, "/c" + slashes.slice(2), "/mnt/c" + slashes.slice(2), slashes.slice(2), "/home" + "/mia/work", "C--" + "Users-mia-work"];
    for (const way of ways) expect([way, found(`const p = "${way}";`)]).toEqual([way, [HOME]]);
  });

  it("is not a name that stands for anyone, an address on the web or a list of people", () => {
    const fine = ["C:\\" + "Users\\<name>\\work", "/home" + "/runner/work", "/Users" + "/you/work", "$HOME/work", "https://a.nz/home" + "/mia/", "GET /api/users/7", "Users/groups"];
    for (const text of fine) expect([text, found(text)]).toEqual([text, []]);
  });

  it("is not in the files that say what it is", () => {
    expect(found("C:\\" + "Users\\…, /home" + "/.../work")).toEqual([]);
    for (const file of ["scripts/lib/private-data.ts", "scripts/check-push.ts", "tests/check-push.test.ts", "CONTRIBUTING.md"]) {
      expect([file, privateDataIn(file, fs.readFileSync(file, "utf8"), "mia")]).toEqual([file, []]);
    }
  });

  it("is the user name alone when it is no word, and never a word", () => {
    expect(found("made by ABC123.", "a.md", "abc123")).toEqual([USER]);
    for (const text of ["zabc123", "abc1234"]) expect([text, found(text, "a.md", "abc123")]).toEqual([text, []]);
    expect(found("Mia writes to Tom", "a.md", "mia")).toEqual([]);
  });

  it("is where a connection to the internet is, and not where a building is", () => {
    expect(found(place)).toEqual([NETWORK]);
    expect(found(`{ "${"as" + "Organization"}" : "An operator" }`)).toEqual([NETWORK]);
    expect(found('{ "lat": -36.85, "lon": 174.76, "addr:postcode": "1010" }')).toEqual([]);
    expect(found("const code = request.cf.postalCode;")).toEqual([]);
  });

  it("is a file that a tool keeps on its own computer, whatever is in it", () => {
    for (const file of ["cloudflare/venue-worker/.wrangler/tmp/index.js", ".env", "a/.env.local", "a/.dev.vars", ".claude/settings.local.json"]) expect([file, found("", file)]).toEqual([file, [LOCAL_FILE]]);
    for (const file of [".env.example", ".dev.vars.example", "src/vite-env.d.ts", "docs/wrangler.md", ".claude/skills/a/SKILL.md"]) expect([file, found("", file)]).toEqual([file, []]);
  });

  it("gives the line, once for each kind, and looks at the file's own name", () => {
    expect(privateDataIn("a.md", `one\ntwo ${windows}\n${windows}\n${place}`, "mia")).toEqual([{ what: HOME, line: 2 }, { what: NETWORK, line: 4 }]);
    expect(privateDataIn("logs/abc123.txt", "", "abc123")).toEqual([{ what: USER, line: 0 }]);
  });

  it("is not shown again in the message", () => {
    expect(hidden("logs/ABC123.txt", "abc123")).toBe("logs/***.txt");
    expect(hidden("logs/C--" + "Users-mia-work.txt", "mia")).toBe("logs/C--Users-***");
    expect(hidden("src/a.ts", "mia")).toBe("src/a.ts");
  });
});

describe("a push with the hook", () => {
  let dir = "";
  let work = "";
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args: string[]) => execFileSync("git", args, { cwd: work, env, encoding: "utf8", stdio: "pipe" }).trim();
  const install = () => spawnSync(process.execPath, [path.resolve("scripts/install-hooks.ts")], { cwd: work, env, encoding: "utf8" });
  const commit = (file: string, text: string | null, message = "Change a file") => {
    const at = path.join(work, file);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    if (text === null) fs.rmSync(at);
    else fs.writeFileSync(at, text);
    git("add", "-A");
    git("commit", "-q", "-m", message);
    return git("rev-parse", "--short", "HEAD");
  };
  const push = (...args: string[]) => {
    const p = spawnSync("git", ["push", "origin", ...args], { cwd: work, env, encoding: "utf8" });
    return { ok: p.status === 0, said: p.stderr };
  };
  const published = (branch: string) => git("ls-remote", "origin", `refs/heads/${branch}`).slice(0, 40);

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-push-"));
    work = path.join(dir, "work");
    fs.mkdirSync(work);
    execFileSync("git", ["init", "-q", "--bare", path.join(dir, "public.git")], { env });
    git("init", "-q", "-b", "main");
    // Every commit gives its author on purpose, so this is no finding.
    git("config", "user.name", "/home" + "/mia");
    git("config", "user.email", "test@example.com");
    git("remote", "add", "origin", path.join(dir, "public.git"));
    commit("a.txt", "one\n");
    expect(install().status).toBe(0);
  }, 30_000);
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

  it("goes through when there is nothing private, and when it deletes a branch", () => {
    expect(push("main", "main:refs/heads/old")).toMatchObject({ ok: true });
    expect(published("main")).toBe(git("rev-parse", "HEAD"));
    expect(push(":old")).toMatchObject({ ok: true });
  }, 30_000);

  it("is refused for a file that a later commit deletes, and names that commit and not what it found", () => {
    git("switch", "-q", "-c", "leak", "main");
    const bad = commit(".wrangler/cache/cf.json", `${place}\n${windows}\n`);
    commit(".wrangler/cache/cf.json", null);
    const p = push("leak");
    expect(p.ok).toBe(false);
    expect(p.said).toContain(`${bad}  .wrangler/cache/cf.json`);
    for (const what of [LOCAL_FILE, NETWORK, HOME]) expect(p.said).toContain(what);
    expect(p.said).not.toContain("mia");
    expect(published("leak")).toBe("");
  }, 30_000);

  it("is refused for the text of a commit, and for what only a merge holds", () => {
    git("switch", "-q", "-c", "message", "main");
    const bad = commit("b.txt", "two\n", `Copy it from ${windows}`);
    expect(push("message")).toMatchObject({ ok: false, said: expect.stringContaining(`${bad}  the commit's message`) });

    git("switch", "-q", "-c", "side", "main");
    commit("c.txt", "three\n");
    git("switch", "-q", "-c", "merge", "main");
    commit("d.txt", "four\n");
    git("merge", "-q", "--no-commit", "side");
    fs.writeFileSync(path.join(work, "e.txt"), windows);
    git("add", "-A");
    git("commit", "-q", "-m", "Merge the side");
    expect(push("merge")).toMatchObject({ ok: false, said: expect.stringContaining(`${git("rev-parse", "--short", "HEAD")}  e.txt:1`) });
  }, 30_000);

  it("does not look again at what is public already", () => {
    git("switch", "-q", "-c", "before", "main");
    commit("f.txt", windows);
    git("push", "-q", "--no-verify", "origin", "before");
    commit("g.txt", "five\n");
    expect(push("before")).toMatchObject({ ok: true });
    expect(push("before:refs/heads/after")).toMatchObject({ ok: true });
    commit("g.txt", "six\n");
    const address = spawnSync("git", ["push", path.join(dir, "public.git"), "before"], { cwd: work, env, encoding: "utf8" });
    expect([address.status, address.stderr]).toEqual([0, expect.stringContaining("before -> before")]);
  }, 30_000);

  it("works when the remote has a commit that this clone has not seen", () => {
    git("switch", "-q", "-c", "behind", "main");
    commit("i.txt", "seven\n");
    expect(push("behind")).toMatchObject({ ok: true });
    const bare = (...args: string[]) => execFileSync("git", ["--git-dir", path.join(dir, "public.git"), "-c", "user.name=A", "-c", "user.email=a@example.com", ...args], { env, encoding: "utf8" }).trim();
    bare("update-ref", "refs/heads/behind", bare("commit-tree", "behind^{tree}", "-p", "behind", "-m", "Someone else's"));
    commit("i.txt", "eight\n");
    expect(push("--force", "behind")).toMatchObject({ ok: true });
  }, 30_000);

  it("works in another worktree, and where the branch has no such script", () => {
    git("worktree", "add", "-q", "-b", "tree", path.join(dir, "tree"), "main");
    fs.writeFileSync(path.join(dir, "tree", "h.txt"), windows);
    const there = (...args: string[]) => spawnSync("git", args, { cwd: path.join(dir, "tree"), env, encoding: "utf8" });
    there("add", "-A");
    there("commit", "-q", "-m", "Add a file");
    const p = there("push", "origin", "tree");
    expect([p.status === 0, p.stderr.includes("h.txt:1")]).toEqual([false, true]);
  }, 30_000);

  it("keeps a hook that someone else made", () => {
    const hook = path.join(work, ".git/hooks/pre-push");
    expect(install().status).toBe(0);
    fs.writeFileSync(hook, "#!/bin/sh\nexit 0\n");
    const p = install();
    expect([p.status, fs.readFileSync(hook, "utf8")]).toEqual([1, "#!/bin/sh\nexit 0\n"]);
  }, 30_000);
});
