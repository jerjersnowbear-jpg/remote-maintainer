/**
 * Stands in for the Mentra App and the glasses in a plain web page. The app under it is the real one: the same
 * controller and the same screens that go on the phone, on the SDK's own fake session.
 */
import {createRoot} from "react-dom/client"
import {fakeSession, type UISendEnvelope} from "@mentra/miniapp/testing"
import {MentraProvider} from "@mentra/miniapp/ui"
import {Controller} from "../src/background/controller"
import type {AppState, Channels} from "../src/shared/channels"
import {App} from "../src/ui/App"

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// ── Theme: the viewer's choice, passed on as the Mentra App would ──
const theme = () => {
  const chosen = document.documentElement.dataset.theme
  return chosen === "dark" || (!chosen && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light"
}
;(window as any).MentraOS = {colorScheme: theme()}
const repaint = () => document.documentElement.classList.toggle("dark", theme() === "dark")
new MutationObserver((changes) => changes.some(({attributeName}) => attributeName === "data-theme") && repaint()).observe(document.documentElement, {attributes: true})
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", repaint)

// ── What the pretend camera sees ──
function picture(volts: string): Uint8Array {
  const canvas = document.createElement("canvas")
  canvas.width = 960
  canvas.height = 720
  const c = canvas.getContext("2d")!
  const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    c.fillStyle = fill
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  const wire = (color: string, ...p: [number, number, number, number, number, number, number, number]) => {
    c.strokeStyle = color
    c.lineWidth = 13
    c.lineCap = "round"
    c.beginPath()
    c.moveTo(p[0], p[1])
    c.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7])
    c.stroke()
  }
  c.fillStyle = "#6f7a72"
  c.fillRect(0, 0, 960, 720)
  c.fillStyle = "#58625b"
  c.fillRect(0, 540, 960, 180)
  box(80, 260, 430, 320, 14, "#22282b")
  box(80, 260, 430, 60, 14, "#30383c")
  box(140, 214, 64, 56, 8, "#aeb6b9")
  box(386, 214, 64, 56, 8, "#aeb6b9")
  c.fillStyle = "#fff"
  c.font = "700 40px system-ui, sans-serif"
  c.fillText("+", 158, 386)
  c.fillText("\u2212", 404, 386)
  box(620, 150, 260, 430, 26, "#e2a91c")
  box(642, 178, 216, 110, 10, "#b9c7b4")
  c.fillStyle = "#1c241c"
  c.font = "700 74px ui-monospace, monospace"
  c.textAlign = "right"
  c.fillText(volts, 842, 260)
  c.beginPath()
  c.arc(750, 400, 66, 0, Math.PI * 2)
  c.fillStyle = "#22282b"
  c.fill()
  c.fillStyle = "#fff"
  c.fillRect(746, 340, 8, 46)
  wire("#b3261e", 720, 560, 700, 700, 260, 120, 172, 216)
  wire("#0e1214", 780, 560, 780, 720, 520, 90, 418, 216)
  const data = atob(canvas.toDataURL("image/jpeg", 0.85).split(",")[1]!)
  return Uint8Array.from(data, (character) => character.charCodeAt(0))
}

// ── The bus between the screen and the background ──
const listeners = new Map<string, Set<(payload: any) => void>>()
const waiting = new Map<string, {resolve(value: any): void; reject(error: Error): void}>()
let sequence = 0
let state: AppState | null = null

function toScreen(frame: UISendEnvelope): void {
  if (frame.type !== "UI_SEND") return
  // A copy, as the real bus makes.
  const payload = JSON.parse(JSON.stringify(frame.payload ?? null))
  if (frame.requestId) {
    const call = waiting.get(frame.requestId)
    waiting.delete(frame.requestId)
    return payload.ok ? call?.resolve(payload.result) : call?.reject(new Error(payload.error.message))
  }
  if (frame.channel === "state") {
    state = payload
    panel()
  }
  listeners.get(frame.channel)?.forEach((listener) => listener(payload))
}

const urls = new Map<string, string>()
const photos: {[name: string]: Uint8Array} = {view: picture("24.6")}
let meter = "24.6"
const fake = fakeSession<Channels>({
  photos,
  screen: toScreen,
  blobUrl: (key) => {
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(new Blob([fake.blobs.get(key)! as BlobPart], {type: "image/jpeg"})))
    return urls.get(key)!
  },
})
const {session} = fake
for (let i = 0; i < 50; i++) fake.show("view")

;(window as any).mentra = {
  send: (channel: string, payload: unknown) => fake.fromScreen({type: "UI_MESSAGE", channel, payload, seq: ++sequence}),
  on: (channel: string, listener: (payload: any) => void) => {
    const set = listeners.get(channel) ?? new Set()
    listeners.set(channel, set.add(listener))
    return () => set.delete(listener)
  },
  request: (channel: string, payload: unknown) =>
    new Promise((resolve, reject) => {
      const requestId = `call-${++sequence}`
      waiting.set(requestId, {resolve, reject})
      fake.fromScreen({type: "UI_MESSAGE", channel, payload, seq: sequence, requestId})
    }),
  onOpen: () => () => {},
  onClose: () => () => {},
  ready: () => fake.fromScreen({type: "UI_OPEN"}),
}

// ── The voice ──
let sound = "speechSynthesis" in window
let hush: (() => void) | null = null
fake.answer(session.speaker.speak, (async (text: string) => {
  hush?.()
  $("said").textContent = text
  return new Promise((resolve) => {
    let over = false
    const end = (completed: boolean) => {
      if (over) return
      over = true
      clearTimeout(timer)
      hush = null
      resolve({completed})
    }
    // Without sound, only long enough to notice. With it, a limit in case the browser never says it finished.
    const timer = setTimeout(() => end(true), sound ? 3000 + text.length * 95 : Math.min(2600, 500 + text.length * 16))
    hush = () => {
      if (sound) speechSynthesis.cancel()
      end(false)
    }
    if (sound) {
      const words = new SpeechSynthesisUtterance(text)
      words.lang = "en-US"
      words.rate = 1.05
      words.onend = () => end(true)
      words.onerror = () => setTimeout(() => end(true), 900)
      speechSynthesis.speak(words)
    }
  })
}) as never)
fake.answer(session.speaker.stop, () => hush?.())

// ── The phone's own parts ──
const showFile = (html: string) => {
  const host = document.createElement("div")
  host.attachShadow({mode: "open"}).innerHTML = html
  $("page").replaceChildren(host)
  $("record").classList.add("open")
  $("closeRecord").focus()
}
const escaped = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;")
fake.answer(session.blob.share, async (key) => {
  const text = new TextDecoder().decode(fake.blobs.get(key))
  // The record is a whole page. Its body rules have to name the frame it is shown in here.
  showFile(key.endsWith(".html") ? text.replace("body{", ":host{display:block;") : `<pre style="padding:20px;font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere">${escaped(text)}</pre>`)
  return {success: true}
})
fake.answer(session.system.share, async ({text}) => {
  showFile(`<p style="padding:24px;font:18px/1.5 system-ui,sans-serif;overflow-wrap:anywhere">Your phone would share this message:<br><br>${escaped(text ?? "")}</p>`)
  return {success: true}
})
fake.answer(session.system.scanCode, async () => (await wait(500), {data: "SN 0042 1187", type: "datamatrix" as const}))
fake.answer(session.blob.importFile, () => {
  const input = document.createElement("input")
  input.type = "file"
  input.accept = ".json,application/json,text/plain"
  return new Promise((resolve) => {
    input.oncancel = () => resolve(null)
    input.onchange = async () => {
      const file = input.files?.[0]
      resolve(file ? await session.blob.set("import", new Uint8Array(await file.arrayBuffer())) : null)
    }
    input.click()
  })
})

// ── A pretend Teams ──
let inCall = false
const meeting = (update: object) => inCall && fake.emit(session.meeting.onState, {state: "connected", muted: false, ...update} as never)
fake.answer(session.meeting.getConfiguration, async () => ({enabled: true, credentialSource: "runtime", creationSource: "runtime", externalBackendAllowed: false, managedStreams: true}))
fake.answer(session.meeting.create, async () => ({provider: "acs-teams", joinUrl: "https://teams.microsoft.com/l/meetup-join/simulated", meetingRef: "sim", identityMode: "guest"}))
fake.answer(session.meeting.join, async () => {
  inCall = true
  void (async () => {
    await wait(1100)
    meeting({state: "lobby"})
    await wait(1300)
    meeting({mediaSource: "connecting"})
    await wait(1200)
    meeting({mediaSource: "live", participants: [{id: "1", displayName: "Simulated expert", state: "connected", isMuted: false, isSpeaking: false}]})
  })()
  return {state: "connecting", muted: false}
})
fake.answer(session.meeting.leave, async () => void (inCall = false))
fake.answer(session.meeting.captureStill, async () => ({ok: true, requestId: "s", bytes: 1, shownAt: Date.now(), timings: {cardMs: 0, stillMs: 0, heldMs: 0, totalMs: 0}}))

// ── The panel ──
const say = (text: string) => fake.hear(text, true, Date.now() + 500)

function phrases(): [string, boolean][] {
  const step = state?.step
  if (!step || step.phase === "done" || step.phase === "call") return []
  if (step.paused) return [["Resume", true]]
  const main =
    step.phase === "warning"
      ? ["Ready"]
      : step.phase === "step" && step.kind === "action"
        ? ["Done"]
        : step.phase === "step" && step.kind === "measure"
          ? ["24.6 volts", "Twenty two point eight"]
          : ["Yes", "No"]
  const others = ["Take a photo", "Note, found a cracked hose", "Call an expert", "Say again", "Go back", "I'm not sure", "Hey, hand me that wrench"]
  return [...main.map((text): [string, boolean] => [text, true]), ...others.map((text): [string, boolean] => [text, false])]
}

let drawn = ""
function panel(): void {
  // The pretend camera sees the meter showing the last reading given.
  const reading = [...(state?.job?.log ?? [])].reverse().find(({kind}) => kind === "reading")?.text.match(/\? (-?[\d.]+) /)?.[1]
  if (reading && reading !== meter) photos.view = picture((meter = reading))
  const talking = state?.speaking === true
  $("said").classList.toggle("talking", talking)
  if (state?.speech.state === "starting") {
    setTimeout(() => fake.emit(session.transcription.onModelStatus, {language: "en-US", state: "ready"}), 900)
  }
  const list = phrases()
  if (inCall && state?.call) list.push(["Expert hangs up", true])
  const next = JSON.stringify(list)
  if (next === drawn) return
  drawn = next
  $("phrases").replaceChildren(
    ...list.map(([text, main]) => {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = text
      button.className = main ? "" : "other"
      button.onclick = () => {
        if (text === "Expert hangs up") return meeting({state: "disconnected"}), void (inCall = false)
        // A tap while the glasses talk cuts them off first, as their button would.
        if (state?.speaking) hush?.()
        setTimeout(() => say(text), 30)
      }
      return button
    }),
  )
  $("phrases").scrollLeft = 0
}

$("sayit").addEventListener("submit", (event) => {
  event.preventDefault()
  const input = $<HTMLInputElement>("words")
  const text = input.value.trim()
  input.value = ""
  if (!text) return
  if (state?.speaking) hush?.()
  setTimeout(() => say(text), 30)
})
$("press").onclick = () => fake.press("short")
$("hold").onclick = () => fake.press("long")
$("sound").onclick = () => {
  hush?.()
  sound = !sound
  $("sound").textContent = sound ? "Sound on" : "Sound off"
}
if (!sound) $("sound").hidden = true
$("small").onclick = () => {
  const small = $("glasses").classList.toggle("small")
  $("small").textContent = small ? "Show" : "Hide"
  document.querySelector(".app")?.classList.toggle("gone", small)
}
$("closeRecord").onclick = () => $("record").classList.remove("open")

void new Controller(session).start().then(() => {
  fake.connect(true, "Mentra Live")
  fake.emit(session.glasses.onBattery, {level: 82, charging: false})
  createRoot($("root")).render(
    <MentraProvider>
      <App />
    </MentraProvider>,
  )
})
