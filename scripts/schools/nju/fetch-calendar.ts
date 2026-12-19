// Snapshot Nanjing University's calendar for the academic year (南京大学2026-2027学年校历): one PDF,
// linked from the undergraduate office's page https://jw.nju.edu.cn/qxnjxxl/list.htm. The PDF is two
// pages of images with no text layer, so data/nju/academic-calendar.json is transcribed from it by
// hand. The host gives no robots.txt (404, read on 2026-12-11) and the page needs no sign-in. The PDF
// is the University's document, so the snapshot stays in gitignored data/raw/. One request, and
// none when the snapshot is on disk.
//
// A gate (AGENTS.md): a new data source and a new host. The maintainer decides it.
import { snapshot } from "../../lib/snapshot.ts";

const buf = await snapshot({
  source: "nju-calendar",
  file: "nju/calendar-2026-2027.pdf",
  url: "https://jw.nju.edu.cn/_upload/article/files/43/74/1f96692a40ac8e7ae4dd71b6eef6/334a88ac-153d-401d-9115-dcfd08ef19cb.pdf",
  refresh: process.argv.includes("--refresh"),
});
console.log("nju/calendar-2026-2027.pdf", buf.length, "bytes");
