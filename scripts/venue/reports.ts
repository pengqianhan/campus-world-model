// Shows the maintainer the reports that nobody has dealt with, with the messages the reporters chose. It opens each
// message with the one key that came with it, and says whether the reported party signed exactly these words.
//
//   cd cloudflare/venue-worker
//   npx wrangler d1 execute world-venue --remote --json --command "SELECT * FROM reports WHERE done_at IS NULL" | node ../../scripts/venue/reports.ts
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import { openReported, parseContent, parseHead, parseRequest, type SealedMessage } from "../../src/shared/venue2/message.ts";

export interface ReportRow {
  id: string;
  reporter: string;
  reported: string;
  reason: string;
  /** JSON: the messages with their keys, as `postReport` of the accounts server stored them. */
  messages: string;
  at: number;
}

type Shown = SealedMessage & { messageKey: string; sign: string | null };

/** Someone else wrote it, and it goes to a terminal: line breaks stay, control characters do not. */
const plain = (words: string) => words.replace(/[^\P{C}\n]/gu, "�").replace(/\n/g, "\n      ");
const when = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";

async function describe(m: Shown): Promise<string> {
  const head = parseHead(m.head);
  if (!head) return "    [this is not a message]";
  const at = when(head.sentAt);
  // The server had the key's owner on record when the report came. Without it nobody can say who signed.
  if (!m.sign) return `    ${at}  [cannot be verified: the device was removed more than 7 days before the report]`;
  const opened = await openReported(m, m.messageKey, m.sign);
  if (!opened.ok) return `    ${at}  [does not open: ${opened.why}]`;
  const content = parseContent(opened.content) ?? parseRequest(opened.content);
  const words = content && "text" in content && content.text ? content.text : JSON.stringify(opened.content);
  return `    ${at}  signed by the reported party\n      ${plain(words)}`;
}

export async function showReports(rows: readonly ReportRow[]): Promise<string> {
  if (rows.length === 0) return "No reports are waiting.";
  const parts = [];
  for (const r of rows) {
    const messages = await Promise.all((JSON.parse(r.messages) as Shown[]).map(describe));
    parts.push([`${r.id}  ${when(r.at)}`, `  from ${r.reporter} about ${r.reported}`, `  reason: ${plain(r.reason)}`, ...messages].join("\n"));
  }
  return parts.join("\n\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [answer] = JSON.parse(await text(process.stdin)) as { results: ReportRow[] }[];
  console.log(await showReports(answer?.results ?? []));
}
