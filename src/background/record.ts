/** The job record: one web page file, photos inside, that opens anywhere without this app. */

import {clock, dateTime, OUTCOME_TEXT} from "../shared/format"
import type {Job} from "../shared/types"

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

export function base64(bytes: Uint8Array): string {
  let binary = ""
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  }
  return btoa(binary)
}

/** A file name with letters, numbers and dashes only. */
export function recordName(job: Job): string {
  const date = new Date(job.startedAt)
  const two = (value: number) => String(value).padStart(2, "0")
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
  const who = job.bumper.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "")
  return ["job", day, who, job.id.slice(-4)].filter(Boolean).join("-") + ".html"
}

/** `photos`: each photo key to its JPEG bytes. */
export function recordHtml(job: Job, photos: Map<string, Uint8Array>): string {
  const facts: [string, string][] = [
    ["Equipment", job.equipment],
    ["Bumper number", job.bumper || "Not given"],
    ["Serial number", job.serial || "Not given"],
    ["Started", dateTime(job.startedAt)],
    ["Ended", job.endedAt ? dateTime(job.endedAt) : "Still open"],
    ["Result", job.outcome ? OUTCOME_TEXT[job.outcome] : "Still open"],
    ["Steps from", job.source],
  ]
  const rows = job.log
    .map((entry) => {
      const bytes = entry.photo ? photos.get(entry.photo) : undefined
      const picture = bytes
        ? `<img alt="${escape(entry.text)}" src="data:image/jpeg;base64,${base64(bytes)}">`
        : entry.photo
          ? "<p>This photo is no longer on the phone.</p>"
          : ""
      return `<li><time>${clock(entry.at)}</time><div>${escape(entry.text)}${picture}</div></li>`
    })
    .join("\n")
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(job.title)}</title>
<style>
body{margin:0;background:#fff;color:#15191b;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:28px;line-height:1.15;margin:0 0 18px}
h2{font-size:18px;margin:32px 0 8px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;margin:0}
dt{color:#59646a}dd{margin:0;overflow-wrap:anywhere}
ol{list-style:none;margin:0;padding:0}
li{display:grid;grid-template-columns:52px 1fr;gap:10px;padding:10px 0;border-top:1px solid #d9dfe1;break-inside:avoid}
time{color:#59646a;font-variant-numeric:tabular-nums}
img{display:block;max-width:100%;margin-top:8px;border-radius:6px}
footer{margin-top:32px;color:#59646a;font-size:14px}
</style>
</head>
<body>
<main>
<h1>${escape(job.title)}</h1>
<dl>
${facts.map(([name, value]) => `<dt>${name}</dt><dd>${escape(value)}</dd>`).join("\n")}
</dl>
<h2>What was done</h2>
<ol>
${rows}
</ol>
<footer>Made by Remote Maintainer. This is a working record, not an official maintenance form.</footer>
</main>
</body>
</html>
`
}
