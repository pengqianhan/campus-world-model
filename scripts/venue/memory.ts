// Local client-side JSON memory store for Campus Venue MCP agents.
// Stored at .venue-memory/<sanitized-agent-name>.json (gitignored).
// Matches AgentMemoryStore in docs/venue-protocol-v2.md.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import {
  MAX_SAY_CHARS,
  stripControlChars,
  type AgentMemoryStore,
  type MemoryEntry,
} from "../../src/shared/venue.ts";

export type { AgentMemoryStore, MemoryEntry };

export const MAX_FACTS = 40;
export const MAX_RECENT_TURNS = 12;
export const MAX_SUBJECT_CHARS = 64;
export const MAX_NOTE_CHARS = 160;
export const MAX_RECENT_TEXT_CHARS = MAX_SAY_CHARS;
export const DEFAULT_MEMORY_DIR = ".venue-memory";

export type RecentTurn = AgentMemoryStore["recentLog"][number];

export interface RecallResult {
  agentName: string;
  persona: string;
  facts: MemoryEntry[];
  recentLog: RecentTurn[];
  totalFacts: number;
}

export interface MemoryStoreOptions {
  dir?: string;
  persona?: string;
}

function cleanText(text: string): string {
  return stripControlChars(text).replace(/\s+/g, " ").trim();
}

/**
 * Produces a filesystem-safe filename stem for an agent name.
 * Prevents path traversal and strips characters disallowed on Windows/POSIX.
 */
export function sanitizeAgentName(name: string): string {
  const cleaned = cleanText(name)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .slice(0, 48);
  return cleaned || "agent";
}

function defaultStore(agentName: string, persona = ""): AgentMemoryStore {
  return {
    version: 1,
    agentName,
    persona,
    facts: [],
    recentLog: [],
  };
}

function isValidEntry(value: unknown): value is MemoryEntry {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.subject === "string" &&
    typeof v.note === "string" &&
    typeof v.updatedAt === "number" &&
    Number.isFinite(v.updatedAt)
  );
}

function isValidTurn(value: unknown): value is RecentTurn {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.ts === "number" &&
    Number.isFinite(v.ts) &&
    typeof v.from === "string" &&
    typeof v.text === "string"
  );
}

export class AgentMemory {
  readonly agentName: string;
  readonly filePath: string;
  private readonly defaultPersona: string;

  constructor(agentName: string, options: MemoryStoreOptions = {}) {
    const cleanName = cleanText(agentName) || "agent";
    this.agentName = cleanName;
    this.defaultPersona = cleanText(options.persona ?? "");
    const baseDir = resolve(options.dir ?? DEFAULT_MEMORY_DIR);
    this.filePath = join(baseDir, `${sanitizeAgentName(cleanName)}.json`);
  }

  load(): AgentMemoryStore {
    try {
      const raw = readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
        return defaultStore(this.agentName, this.defaultPersona);
      }
      const facts = Array.isArray(parsed.facts)
        ? parsed.facts.filter(isValidEntry).slice(0, MAX_FACTS)
        : [];
      const recentLog = Array.isArray(parsed.recentLog)
        ? parsed.recentLog.filter(isValidTurn).slice(-MAX_RECENT_TURNS)
        : [];
      return {
        version: 1,
        agentName: typeof parsed.agentName === "string" && parsed.agentName ? parsed.agentName : this.agentName,
        persona: typeof parsed.persona === "string" ? parsed.persona : this.defaultPersona,
        facts,
        recentLog,
      };
    } catch {
      return defaultStore(this.agentName, this.defaultPersona);
    }
  }

  save(store: AgentMemoryStore): void {
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const payload = `${JSON.stringify(store, null, 2)}\n`;
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      writeFileSync(tmpPath, payload, "utf8");
      renameSync(tmpPath, this.filePath);
    } catch {
      // Fallback for filesystems where atomic rename over an existing file can fail.
      writeFileSync(this.filePath, payload, "utf8");
    }
  }

  remember(subject: string, note: string, now = Date.now()): MemoryEntry {
    const cleanSubject = cleanText(subject).slice(0, MAX_SUBJECT_CHARS);
    const cleanNote = cleanText(note).slice(0, MAX_NOTE_CHARS);
    if (!cleanSubject) throw new Error("subject must not be empty");
    if (!cleanNote) throw new Error("note must not be empty");

    const store = this.load();
    const key = cleanSubject.toLowerCase();
    const existing = store.facts.find((entry) => entry.subject.toLowerCase() === key);

    let entry: MemoryEntry;
    if (existing) {
      existing.subject = cleanSubject;
      existing.note = cleanNote;
      existing.updatedAt = now;
      entry = existing;
    } else {
      entry = {
        id: `m_${randomUUID().slice(0, 8)}`,
        subject: cleanSubject,
        note: cleanNote,
        updatedAt: now,
      };
      store.facts.push(entry);
    }

    store.facts.sort((a, b) => b.updatedAt - a.updatedAt);
    if (store.facts.length > MAX_FACTS) {
      store.facts = store.facts.slice(0, MAX_FACTS);
    }
    this.save(store);
    return entry;
  }

  recall(query?: string): RecallResult {
    const store = this.load();
    const q = cleanText(query ?? "").toLowerCase();
    const sorted = [...store.facts].sort((a, b) => b.updatedAt - a.updatedAt);

    if (!q) {
      return {
        agentName: store.agentName,
        persona: store.persona,
        facts: sorted,
        recentLog: store.recentLog,
        totalFacts: store.facts.length,
      };
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    const scored: { entry: MemoryEntry; score: number }[] = [];
    for (const entry of sorted) {
      const subj = entry.subject.toLowerCase();
      const note = entry.note.toLowerCase();
      let score = 0;
      if (subj === q) score += 100;
      else if (subj.includes(q)) score += 50;
      if (note.includes(q)) score += 25;
      if (score === 0 && tokens.length > 1) {
        let matched = 0;
        for (const t of tokens) {
          if (subj.includes(t) || note.includes(t)) matched += 1;
        }
        if (matched === tokens.length) score += 15;
        else if (matched > 0) score += matched * 5;
      }
      if (score > 0) scored.push({ entry, score });
    }

    scored.sort((a, b) => b.score - a.score || b.entry.updatedAt - a.entry.updatedAt);
    return {
      agentName: store.agentName,
      persona: store.persona,
      facts: scored.map((s) => s.entry),
      recentLog: store.recentLog,
      totalFacts: store.facts.length,
    };
  }

  appendRecent(from: string, text: string, ts = Date.now()): RecentTurn {
    const cleanFrom = cleanText(from).slice(0, MAX_SUBJECT_CHARS) || "unknown";
    const cleanTextVal = cleanText(text).slice(0, MAX_RECENT_TEXT_CHARS);
    const turn: RecentTurn = { ts, from: cleanFrom, text: cleanTextVal };

    const store = this.load();
    store.recentLog.push(turn);
    if (store.recentLog.length > MAX_RECENT_TURNS) {
      store.recentLog = store.recentLog.slice(-MAX_RECENT_TURNS);
    }
    this.save(store);
    return turn;
  }
}
