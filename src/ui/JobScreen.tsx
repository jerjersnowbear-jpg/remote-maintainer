import {useEffect, useState, type ReactNode} from "react"
import {MiniappHeader, useHistoryState} from "@mentra/miniapp/ui"
import type {AppState, CallView, Command, StepView} from "../shared/channels"
import {clock} from "../shared/format"
import {TIER_NAME, type Job, type Tier} from "../shared/types"
import {ShareButton} from "./Record"
import {Icon, type IconName} from "./icons"
import type {Route} from "./App"

const send = (command: Command) => mentra.send("command", command)

export function JobScreen({state, go}: {state: AppState; go: (route: Route) => void}) {
  const job = state.job!
  const step = state.step!
  const {call} = state
  // A new step, question or call starts at the top, even if the wearer had scrolled down to the record.
  const showing = call ? `call ${call.status}` : `${step.phase} ${step.text}`
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [showing])
  return (
    <>
      <MiniappHeader title={job.bumper || job.title} onBack={() => history.back()} bottomSpacer={false} />
      {state.notice && <p className="notice" role="status">{state.notice}</p>}
      {call ? (
        <CallPanel call={call} job={job} />
      ) : job.phase === "done" ? (
        <Closed job={job} step={step} go={go} />
      ) : (
        <Working state={state} step={step} />
      )}
      <Log job={job} photos={state.photos} />
    </>
  )
}

function fieldClass(step: StepView): string {
  if (step.paused) return "field off"
  if (step.phase === "warning") return "field warn"
  return "field do"
}

function Working({state, step}: {state: AppState; step: StepView}) {
  const lines = step.text.split("\n")
  return (
    <>
      <section className={fieldClass(step)} aria-live="polite">
        <p className="label">
          {step.phase === "warning" && <Icon name="warning" size={20} />}
          {step.paused ? "Paused" : step.label}
        </p>
        {lines.length > 1 ? (
          <ul className="say list">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
        ) : (
          <p className={step.text.length > 90 ? "say long" : "say"}>{step.text}</p>
        )}
        {step.detail && <p className="detail">{step.detail}</p>}
        <Ears state={state} step={step} />
      </section>
      <div className="answers">
        <Answers step={step} />
      </div>
      <Tools state={state} step={step} />
    </>
  )
}

/** What the glasses are doing, and the last thing they heard. */
function Ears({state, step}: {state: AppState; step: StepView}) {
  const {speech, speaking, heard} = state
  let icon: IconName = "mic"
  let text = speech.text
  if (step.paused) {
    icon = "pause"
    text = "Say resume, or tap Resume"
  } else if (speaking) {
    icon = "speaker"
    text = "Talking"
  } else if (speech.state === "down" || speech.state === "off") icon = "micOff"
  return (
    <p className="ears">
      <Icon name={icon} size={20} />
      <span>{text}</span>
      {heard && !speaking && !step.paused && <q className={heard.used ? "" : "unused"}>{heard.text}</q>}
    </p>
  )
}

function Answers({step}: {step: StepView}) {
  if (step.paused) return <button type="button" className="main" onClick={() => send({type: "resume"})}>Resume</button>
  if (step.phase === "warning") return <button type="button" className="main" onClick={() => send({type: "ready"})}>Ready</button>
  if (step.phase === "step" && step.kind === "action") return <button type="button" className="main" onClick={() => send({type: "next"})}>Done, next step</button>
  if (step.phase === "step" && step.kind === "measure") return <Reading key={step.text} step={step} />
  if (step.phase === "step" && step.kind === null) return <button type="button" className="main" onClick={() => send({type: "end"})}>End job</button>
  const calling = step.kind === "escalate" && step.phase === "step"
  return (
    <>
      <button type="button" className="main" onClick={() => send({type: "yes"})}>{calling ? "Call now" : "Yes"}</button>
      <button type="button" className={calling ? "main second" : "main"} onClick={() => send({type: "no"})}>{calling ? "Close job" : "No"}</button>
    </>
  )
}

function Reading({step}: {step: StepView}) {
  const [text, setText] = useState("")
  const value = Number(text.replace(",", "."))
  const good = text.trim() !== "" && Number.isFinite(value)
  return (
    <form
      className="reading"
      onSubmit={(event) => {
        event.preventDefault()
        if (good) send({type: "reading", value})
      }}>
      <label htmlFor="reading">Reading in {step.unit}</label>
      <div className="pair">
        <input id="reading" inputMode="decimal" autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} />
        <button type="submit" className="main" disabled={!good}>Use it</button>
      </div>
    </form>
  )
}

function Tools({state, step}: {state: AppState; step: StepView}) {
  // In the history, so the phone's back gesture closes the drawer before it leaves the job.
  const [open, setOpen] = useHistoryState<"note" | "call" | "more" | null>("drawer", null)
  const toggle = (name: "note" | "call" | "more") => setOpen(open === name ? null : name)
  const tool = (icon: IconName, name: string, onClick: () => void, props: {disabled?: boolean; pressed?: boolean} = {}) => (
    <button type="button" disabled={props.disabled} aria-expanded={props.pressed} onClick={onClick}>
      <Icon name={icon} />
      {name}
    </button>
  )
  return (
    <>
      <nav className="tools" aria-label="Job tools">
        {tool("back", "Back", () => send({type: "back"}), {disabled: !step.canGoBack})}
        {tool("repeat", "Repeat", () => send({type: "repeat"}))}
        {tool("camera", state.photographing ? "Wait" : "Photo", () => send({type: "photo"}), {disabled: state.photographing})}
        {tool("note", "Note", () => toggle("note"), {pressed: open === "note"})}
        {tool("phone", "Call", () => toggle("call"), {pressed: open === "call"})}
        {tool("more", "More", () => toggle("more"), {pressed: open === "more"})}
      </nav>
      {open === "note" && <NoteBox close={() => setOpen(null)} />}
      {open === "call" && <CallList state={state} close={() => setOpen(null)} />}
      {open === "more" && (
        <div className="drawer">
          <button type="button" className="plain wide" onClick={() => { send({type: "warnings"}); setOpen(null) }}>Read the warnings again</button>
          {!step.paused && <button type="button" className="plain wide" onClick={() => { send({type: "pause"}); setOpen(null) }}>Pause the job</button>}
          <button type="button" className="plain wide" onClick={() => { send({type: "end"}); setOpen(null) }}>End the job</button>
        </div>
      )}
    </>
  )
}

function NoteBox({close}: {close: () => void}) {
  const [text, setText] = useState("")
  return (
    <form
      className="drawer"
      onSubmit={(event) => {
        event.preventDefault()
        if (text.trim()) send({type: "note", text})
        close()
      }}>
      <label htmlFor="note">Note for the record</label>
      <textarea id="note" rows={3} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} />
      <button type="submit" className="plain wide" disabled={!text.trim()}>Save note</button>
    </form>
  )
}

function CallList({state, close}: {state: AppState; close: () => void}) {
  return (
    <div className="drawer">
      <p className="muted">They will see what your glasses see.</p>
      {(["shop", "fsr", "lar"] as Tier[]).map((tier) => (
        <button
          key={tier}
          type="button"
          className="plain wide"
          onClick={() => {
            send({type: "call", tier})
            close()
          }}>
          <Icon name="phone" size={20} />
          {state.settings.contacts[tier].name || TIER_NAME[tier]}
        </button>
      ))}
    </div>
  )
}

const STATUS: { [K in CallView["status"]]: string } = {
  opening: "Connecting",
  lobby: "Waiting to be let in",
  live: "On the call",
  failed: "Call did not connect",
}

function CallPanel({call, job}: {call: CallView; job: Job}) {
  const tell = (type: "leave" | "mute" | "unmute" | "photo" | "invite" | "openLink" | "dismiss") => mentra.send("call-command", {type})
  if (call.status === "failed") {
    return (
      <>
        <section className="field off">
          <p className="label">{STATUS.failed}</p>
          <p className="say long">{call.problem}</p>
        </section>
        <div className="stack">
          {call.openLink && <button type="button" className="main" onClick={() => tell("openLink")}>Open the call in Teams</button>}
          <ShareButton id={job.id} label="Send the job so far" />
          <button type="button" className="plain wide" onClick={() => tell("dismiss")}>Back to the job</button>
        </div>
      </>
    )
  }
  const video: ReactNode =
    call.status !== "live"
      ? null
      : call.video === "live"
        ? "They can see your view."
        : call.video === "failed"
          ? "Your video is not getting through. They can still hear you."
          : "Your video is starting."
  return (
    <>
      <section className="field call" aria-live="polite">
        <p className="label">{STATUS[call.status]}{call.startedAt && <Timer from={call.startedAt} />}</p>
        <p className="say">{call.contact}</p>
        {video && <p className="detail">{video}</p>}
        <p className="ears">
          <Icon name={call.muted ? "micOff" : "mic"} size={20} />
          <span>{call.people.length > 0 ? `With ${call.people.join(", ")}` : call.status === "live" ? "Nobody else has joined yet" : "Voice commands are off during a call"}</span>
        </p>
      </section>
      <div className="stack">
        {call.inviteLink && <button type="button" className="main" onClick={() => tell("invite")}>Send the call link</button>}
        <div className="answers flush">
          <button type="button" className="main second" onClick={() => tell(call.muted ? "unmute" : "mute")}>{call.muted ? "Unmute" : "Mute"}</button>
          <button type="button" className="main second" disabled={call.status !== "live"} onClick={() => tell("photo")}>Show photo</button>
        </div>
        <button type="button" className="main leave" onClick={() => tell("leave")}>Leave the call</button>
      </div>
    </>
  )
}

function Timer({from}: {from: number}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - from) / 1000))
  return <time>{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</time>
}

function Closed({job, step, go}: {job: Job; step: StepView; go: (route: Route) => void}) {
  return (
    <>
      <section className={job.outcome === "fixed" ? "field clear" : "field off"}>
        <p className="label">{step.label}</p>
        <p className="say">{step.text}</p>
        <p className="detail">{job.title}</p>
      </section>
      <div className="stack">
        <ShareButton id={job.id} label="Send the job record" />
        <button type="button" className="plain wide" onClick={() => go("home")}>Back to all jobs</button>
      </div>
    </>
  )
}

export function Log({job, photos}: {job: Job; photos: { [key: string]: string }}) {
  const entries = [...job.log].reverse()
  return (
    <section className="page log">
      <h2>Job record</h2>
      <ol>
        {entries.map((entry, index) => (
          <li key={entries.length - index}>
            <time>{clock(entry.at)}</time>
            <div>
              {entry.text}
              {entry.photo && photos[entry.photo] && <img src={photos[entry.photo]} alt={entry.text} loading="lazy" />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
