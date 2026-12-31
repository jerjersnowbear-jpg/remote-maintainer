/**
 * Runs the job. Everything the wearer can do, by voice, by the glasses' button or on the phone, comes through
 * `command()`, so all three always behave the same.
 */

import type {ConnectionData, GlassesCapabilities, MiniappSession} from "@mentra/miniapp"
import type {
  AppState, CallCommand, Channels, Command, JobRecord, JobSummary, ProcedureSummary, Result, StepView,
} from "../shared/channels"
import {number, OUTCOME_TEXT, photosIn, rangeText} from "../shared/format"
import {teamsLinkProblem} from "../shared/links"
import {EXAMPLES} from "../shared/procedures"
import {
  DEFAULT_SETTINGS, TIER_NAME, TIER_SPOKEN, type Job, type LogKind, type Outcome, type Procedure,
  type Settings, type Step, type Tier,
} from "../shared/types"
import {checkProcedure} from "../shared/validate"
import {Caller} from "./caller"
import {recordHtml, recordName} from "./record"
import {Talker} from "./talker"
import {understand, type Intent} from "./voice"

type Session = MiniappSession<Channels>

const MAX_NOTE = 1000
const MAX_FIELD = 40

export class Controller {
  private readonly talker: Talker
  private readonly caller: Caller

  private settings: Settings = structuredCloneSafe(DEFAULT_SETTINGS)
  private imported: Procedure[] = []
  private jobs: JobSummary[] = []
  private job: Job | null = null

  private glasses: AppState["glasses"] = {connected: false, model: "", battery: null, charging: false}
  private heard: AppState["heard"] = null
  private notice: string | null = null
  private photographing = false
  private photoUrls: Record<string, string> = {}
  private saving: Promise<unknown> = Promise.resolve()
  private pushQueued = false
  private shown = ""

  constructor(private readonly session: Session) {
    this.talker = new Talker(session, {
      heard: (text) => this.onHeard(text),
      changed: () => this.push(),
      notice: (text) => this.tell(text),
    })
    this.caller = new Caller(session, {
      changed: () => this.push(),
      live: (tier) => {
        this.log("call", `Call live with ${this.caller.view?.contact ?? TIER_NAME[tier]}`)
        this.changed()
      },
      ended: (result) => this.onCallEnded(result),
    })
  }

  async start(): Promise<void> {
    const {session} = this
    await this.load()

    session.ui.onOpen(() => {
      void this.refreshPhotos().then(() => this.push(true))
      this.push(true)
    })
    session.ui.on("command", (command) => this.command(command))
    session.ui.on("call-command", (command) => void this.callCommand(command))
    session.ui.handle("start-job", (request) => this.startJob(request))
    session.ui.handle("scan", () => this.scan())
    session.ui.handle("job", ({id}) => this.record(id))
    session.ui.handle("delete-job", ({id}) => this.deleteJob(id))
    session.ui.handle("share-job", ({id}) => this.shareJob(id))
    session.ui.handle("import-procedure", () => this.importProcedure())
    session.ui.handle("share-template", () => this.shareTemplate())
    session.ui.handle("remove-procedure", ({id}) => this.removeProcedure(id))
    session.ui.handle("save-settings", (settings) => this.saveSettings(settings))

    session.input.onButtonPress(({pressType}) => this.onButton(pressType))
    session.glasses.onConnection((data) => this.onConnection(data))
    session.glasses.onBattery(({level, charging}) => {
      this.glasses = {...this.glasses, battery: level, charging}
      this.push()
    })
    session.on("capabilities", (capabilities: GlassesCapabilities | null) => {
      if (capabilities) this.glasses = {...this.glasses, connected: true}
      this.show(true)
      this.push()
    })
    session.permissions.onPermissionError((error) => this.tell(`This miniapp is missing a permission: ${error.permission ?? error.message}`))
    if (session.capabilities) this.glasses = {...this.glasses, connected: true}
    this.push(true)
  }

  // ── What the wearer says and presses ──

  private onHeard(text: string): void {
    const {job} = this
    if (!job || job.phase === "done" || job.phase === "call") return
    const intent = understand(text, {phase: job.phase, paused: job.paused, step: this.step()})
    this.heard = {text: text.slice(0, 200), used: intent !== null, at: Date.now()}
    if (intent) this.act(intent)
    else this.push()
  }

  private onButton(pressType: "short" | "long"): void {
    const {job} = this
    if (!job || job.phase === "done") return
    if (job.phase === "call") {
      void this.callCommand({type: pressType === "long" ? "photo" : this.caller.view?.muted ? "unmute" : "mute"})
      return
    }
    if (job.paused) return this.act({type: "resume"})
    if (pressType === "long") return this.act({type: "photo"})
    // A short press while the glasses talk cuts them off, so the wearer can answer.
    if (this.talker.speaking) return this.talker.hush()
    if (job.phase === "warning") return this.act({type: "ready"})
    if (job.phase === "step" && this.step()?.kind === "action") return this.act({type: "next"})
    this.act({type: "repeat"})
  }

  command(command: Command): void {
    if (command.type === "call") return this.act({type: "call", tier: command.tier}, true)
    this.act(command)
  }

  /** `sure` is a tap on the phone's own call button, which needs no second question. */
  private act(intent: Intent, sure = false): void {
    const {job} = this
    if (!job || job.phase === "done" || job.phase === "call") return
    if (job.paused && intent.type !== "resume" && intent.type !== "end") {
      // Any tap on the phone means the wearer is back.
      job.paused = false
    }
    this.notice = null
    switch (intent.type) {
      case "yes":
      case "no":
        return this.answer(intent.type === "yes")
      case "unsure":
        return this.speak("If you are not sure, say repeat to hear it again, or say call an expert.")
      case "ready":
        return job.phase === "warning" ? this.ready() : this.next()
      case "next":
        return this.next()
      case "repeat":
        return this.speak(this.prompt())
      case "back":
        return this.back()
      case "warnings":
        return this.readWarnings()
      case "status":
        return this.speak(`${job.title}. Step ${this.stepNumber()}. ${this.prompt()}`)
      case "photo":
        return void this.photo()
      case "note":
        return this.note(intent.text)
      case "reading":
        return this.reading(intent.value)
      case "call": {
        const tier = intent.tier ?? this.escalationTier()
        return sure ? this.call(tier) : this.ask({kind: "call", tier})
      }
      case "pause":
        job.paused = true
        this.changed()
        return this.speak("Paused. Say resume when you want to go on.")
      case "resume":
        if (!job.paused) return
        job.paused = false
        this.changed()
        this.talker.listen()
        return this.speak(this.prompt())
      case "end":
        return this.ask({kind: "end"})
    }
  }

  // ── The job ──

  private procedure(id: string): Procedure | undefined {
    return [...this.imported, ...EXAMPLES].find((procedure) => procedure.id === id)
  }

  private step(): Step | undefined {
    return this.job ? this.procedure(this.job.procedureId)?.steps[this.job.stepId] : undefined
  }

  private stepNumber(): number {
    return (this.job?.trail.length ?? 0) + 1
  }

  private escalationTier(): Tier {
    const step = this.step()
    return step?.kind === "escalate" ? step.tier : "shop"
  }

  async startJob(request: {procedureId: string; bumper: string; serial: string}): Promise<Result> {
    const procedure = this.procedure(request.procedureId)
    if (!procedure) return {ok: false, message: "That procedure is no longer on this phone."}
    if (this.job && this.job.phase !== "done") return {ok: false, message: "Finish or end the open job first."}
    this.job = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      procedureId: procedure.id,
      title: procedure.title,
      equipment: procedure.equipment,
      source: procedure.source,
      example: procedure.example === true,
      bumper: request.bumper.trim().slice(0, MAX_FIELD),
      serial: request.serial.trim().slice(0, MAX_FIELD),
      startedAt: Date.now(),
      stepId: procedure.start,
      trail: [],
      phase: "step",
      safetyDone: procedure.warnings.length === 0,
      paused: false,
      log: [],
    }
    this.heard = null
    this.notice = null
    this.caller.dismiss()
    this.photoUrls = {}
    this.log("start", "Job started")
    this.talker.listen()
    this.enter(procedure.start, `${procedure.title}.`)
    return {ok: true}
  }

  /** Goes to a step, by way of its warning if it has one. */
  private enter(stepId: string, lead = ""): void {
    const job = this.job!
    job.stepId = stepId
    const step = this.step()
    job.pending = undefined
    job.resume = undefined
    job.phase = !job.safetyDone || step?.warning ? "warning" : step?.kind === "fix" ? "verify" : "step"
    this.changed()
    this.speak(`${lead} ${this.prompt()}`)
  }

  private go(stepId: string, lead = ""): void {
    this.job!.trail.push(this.job!.stepId)
    this.enter(stepId, lead)
  }

  private ready(): void {
    const job = this.job!
    if (!job.safetyDone) {
      job.safetyDone = true
      this.log("ready", "Safety warnings heard and accepted")
      return this.enter(job.stepId)
    }
    this.log("ready", `Warning accepted: ${this.step()?.warning ?? ""}`)
    job.phase = this.step()?.kind === "fix" ? "verify" : "step"
    this.changed()
    this.speak(this.prompt())
  }

  private next(): void {
    const job = this.job!
    const step = this.step()
    if (job.phase === "warning") return this.speak("Say ready when it is safe to go on.")
    if (job.phase !== "step" || !step || step.kind !== "action") {
      const ask = step?.kind === "measure" && job.phase === "step" ? "Tell me the reading first." : "I need a yes or a no first."
      return this.speak(`${ask} ${this.prompt()}`)
    }
    this.log("done", step.say)
    this.go(step.next)
  }

  private answer(yes: boolean): void {
    const job = this.job!
    const step = this.step()
    if (job.phase === "confirm" && job.pending) {
      const {pending} = job
      if (pending.kind === "call") {
        if (yes) return this.call(pending.tier)
        return pending.closing ? this.finish("open") : this.drop()
      }
      if (pending.kind === "end") return yes ? this.finish("open") : this.drop()
      return yes ? this.useReading(pending.value) : this.drop("Tell me the reading again.")
    }
    if (job.phase === "verify") {
      if (yes) return this.finish("fixed")
      if (step?.kind === "escalate") return this.finish("escalated")
      this.log("answer", "Fault not cleared")
      return this.ask({kind: "call", tier: "shop", closing: true})
    }
    if (job.phase !== "step" || !step) return
    if (step.kind === "question") {
      this.log("answer", `${step.say} ${yes ? "Yes" : "No"}`)
      return this.go(yes ? step.yes : step.no, yes ? "Yes." : "No.")
    }
    if (step.kind === "escalate") {
      if (yes) return this.call(step.tier)
      return this.finish("escalated")
    }
    if (step.kind === "action" && yes) return this.next()
  }

  private reading(value: number): void {
    const job = this.job!
    if (job.phase !== "step" || this.step()?.kind !== "measure" || !Number.isFinite(value)) return
    this.ask({kind: "reading", value})
  }

  private useReading(value: number): void {
    const step = this.step()
    if (step?.kind !== "measure") return
    const said = `${number(value)} ${step.unit}`
    const under = step.min !== undefined && value < step.min
    const over = step.max !== undefined && value > step.max
    this.log("reading", `${step.say} ${said}, ${under ? "below" : over ? "above" : "in"} range (${rangeText(step)})`)
    if (under) return this.go(step.below!, "That is below range.")
    if (over) return this.go(step.above!, "That is above range.")
    this.go(step.within, "That is in range.")
  }

  /** Holds the job on a yes or no question. */
  private ask(pending: NonNullable<Job["pending"]>): void {
    const job = this.job!
    if (job.phase !== "confirm") job.resume = job.phase
    job.phase = "confirm"
    job.pending = pending
    this.changed()
    this.speak(this.prompt())
  }

  /** Back to where the job was before the question. */
  private drop(lead = ""): void {
    const job = this.job!
    job.phase = job.resume ?? "step"
    job.pending = job.resume = undefined
    this.changed()
    this.speak(`${lead} ${lead ? "" : this.prompt()}`)
  }

  private back(): void {
    const job = this.job!
    if (job.phase === "confirm") return this.drop()
    const previous = job.trail.pop()
    if (!previous) return this.speak(`This is the first step. ${this.prompt()}`)
    this.log("back", "Went back a step")
    this.enter(previous, "Going back.")
  }

  private readWarnings(): void {
    const procedure = this.procedure(this.job!.procedureId)
    const lines = [...(procedure?.warnings ?? []), this.step()?.warning ?? ""].filter(Boolean)
    this.speak(lines.length ? `Warnings. ${lines.join(" ")}` : "This procedure has no warnings.")
  }

  private note(text: string): void {
    const words = text.slice(0, MAX_NOTE).trim()
    if (!words) return this.speak("Say note, and then your note, in one go.")
    this.log("note", `Note: ${words}`)
    this.changed()
    this.speak("Noted.")
  }

  private finish(outcome: Outcome): void {
    const job = this.job!
    job.outcome = outcome
    job.endedAt = Date.now()
    job.phase = "done"
    job.paused = false
    job.pending = job.resume = undefined
    this.log("end", `Job closed: ${OUTCOME_TEXT[outcome]}`)
    this.talker.deafen()
    this.changed()
    this.speak(
      outcome === "fixed"
        ? "Good work. The job is saved on your phone."
        : "The job is saved on your phone. Send the record from there.",
    )
  }

  // ── What is asked, in words ──

  private view(): StepView | null {
    const {job} = this
    if (!job) return null
    const step = this.step()
    const base = {
      phase: job.phase,
      paused: job.paused,
      kind: step?.kind ?? null,
      canGoBack: job.trail.length > 0 || job.phase === "confirm",
      label: `Step ${this.stepNumber()}`,
    }
    if (job.phase === "done") return {...base, label: "Job closed", text: OUTCOME_TEXT[job.outcome ?? "open"], canGoBack: false}
    if (!step) return {...base, text: "This procedure is no longer on this phone. End the job to save its record."}
    if (job.phase === "warning") {
      if (job.safetyDone) return {...base, label: "Warning", text: step.warning!}
      return {...base, label: "Before you start", text: this.procedure(job.procedureId)!.warnings.join("\n")}
    }
    if (job.phase === "confirm" && job.pending) {
      const {pending} = job
      if (pending.kind === "call") {
        const name = this.settings.contacts[pending.tier].name.trim()
        return {
          ...base,
          label: "Call for help",
          text: `Call ${name || TIER_SPOKEN[pending.tier]}?`,
          detail: "They will see what your glasses see.",
          tier: pending.tier,
        }
      }
      if (pending.kind === "end") return {...base, label: "End job", text: "End this job?", detail: "The record so far is kept."}
      const unit = step.kind === "measure" ? step.unit : ""
      return {...base, label: "Check the reading", text: `${number(pending.value)} ${unit}. Is that right?`}
    }
    if (job.phase === "verify") {
      return {...base, label: "Last check", text: "Is the fault cleared?", ...(step.kind === "fix" ? {detail: step.say} : {})}
    }
    return {
      ...base,
      text: step.say,
      ...(step.detail ? {detail: step.detail} : {}),
      ...(step.kind === "measure" ? {unit: step.unit, range: rangeText(step)} : {}),
      ...(step.kind === "escalate" ? {tier: step.tier} : {}),
    }
  }

  /** The current step as the glasses say it. */
  private prompt(): string {
    const {job} = this
    const view = this.view()
    if (!job || !view) return ""
    const step = this.step()
    if (view.phase === "warning") return `Warning. ${view.text.replace(/\n/g, " ")} Say ready when it is safe to go on.`
    if (view.phase === "confirm") return `${view.text} ${job.pending?.kind === "call" ? view.detail : ""}`.trim()
    if (view.phase === "verify") return `${step?.kind === "fix" ? `${step.say} ` : ""}Is the fault cleared?`
    if (step?.kind === "action") return `${step.say} Say next when it is done.`
    if (step?.kind === "escalate") return `${step.say} Call ${TIER_SPOKEN[step.tier]} now?`
    return view.text
  }

  private speak(text: string): void {
    void this.talker.say(text.replace(/\s+/g, " ").trim())
  }

  /** Glasses with a display also get the step as text. */
  private show(force = false): void {
    const display = this.session.capabilities?.display
    if (!display?.width || !display.height) return
    const view = this.view()
    const text = !view || view.phase === "done" || view.phase === "call" ? "" : `${view.label}\n${view.text}`
    if (text === this.shown && !force) return
    this.shown = text
    void this.session.display.render(
      text ? [{type: "text", id: "step", box: {x: 0, y: 0, w: display.width, h: display.height}, text}] : [],
    )
  }

  // ── Photos ──

  private async photo(): Promise<void> {
    const {job} = this
    if (!job || this.photographing) return
    this.photographing = true
    this.push()
    try {
      const taken = await this.session.camera.takePhoto({
        size: "high",
        compress: "low",
        // With no glasses connected, the phone's own camera opens instead.
        ...(this.glasses.connected && this.session.capabilities?.hasCamera !== false ? {source: "glasses" as const} : {}),
      })
      // The camera's own file is deleted after a while. Keep a copy.
      const key = `photo-${job.id}-${photosIn(job).length + 1}.jpg`
      const kept = await this.session.blob.copy(taken.key, key)
      if (kept.url) this.photoUrls[key] = kept.url
      job.log.push({at: Date.now(), kind: "photo", text: `Photo ${photosIn(job).length + 1}, step ${job.trail.length + 1}`, photo: key})
      this.photographing = false
      this.changed()
      if (job === this.job && job.phase !== "done") this.speak("Photo saved.")
    } catch (error) {
      this.photographing = false
      const code = (error as {code?: string} | null)?.code
      if (code === "PHOTO_CANCELLED") return this.push()
      const said =
        code === "GLASSES_TOO_HOT"
          ? "The glasses are too hot to take a photo. Let them cool."
          : code === "CAMERA_BUSY"
            ? "The camera is busy. Try again."
            : "The photo did not work. Try again."
      this.tell(said)
      this.speak(said)
    }
  }

  private async refreshPhotos(): Promise<void> {
    if (!this.job) return
    this.photoUrls = await this.urlsFor(this.job)
  }

  private async urlsFor(job: Job): Promise<Record<string, string>> {
    const urls: Record<string, string> = {}
    for (const key of photosIn(job)) {
      const meta = await this.session.blob.get(key).catch(() => null)
      if (meta?.url) urls[key] = meta.url
    }
    return urls
  }

  // ── Calls ──

  private call(tier: Tier): void {
    const job = this.job!
    job.resume = job.phase === "confirm" ? (job.resume ?? "step") : job.phase
    job.phase = "call"
    job.pending = undefined
    // The expert's voice comes out of the glasses. Stop listening so it isn't taken for a command.
    this.talker.hush()
    this.talker.deafen()
    this.log("call", `Calling ${this.settings.contacts[tier].name.trim() || TIER_NAME[tier]}`)
    this.changed()
    void this.caller.start(tier, this.settings)
  }

  private onCallEnded(result: {contact: string; reached: boolean; problem?: string}): void {
    const {job} = this
    if (!job || job.phase !== "call") return this.push()
    this.log("call", result.reached ? `Call ended with ${result.contact}` : `Call did not connect. ${result.problem ?? ""}`.trim())
    const step = this.step()
    // After a call at the end of a procedure, ask whether it is fixed. In the middle, go back to the step.
    job.phase = step?.kind === "escalate" || job.resume === "verify" ? "verify" : (job.resume ?? "step")
    if (!result.reached && step?.kind === "escalate") job.phase = "step"
    job.resume = undefined
    this.talker.listen()
    this.changed()
    this.speak(result.reached ? `Call ended. ${this.prompt()}` : "The call did not connect. Look at your phone for other ways to reach them.")
  }

  private async callCommand({type}: CallCommand): Promise<void> {
    const {caller} = this
    try {
      switch (type) {
        case "leave":
          return await caller.leave()
        case "dismiss":
          return caller.dismiss()
        case "mute":
        case "unmute":
          return await caller.mute(type === "mute")
        case "photo":
          if (await caller.photo()) this.log("call", "Shared a photo on the call")
          else this.tell("This phone can't share a photo on the call. Hold still and let them look at the live view.")
          return this.changed()
        case "invite": {
          const link = caller.view?.inviteLink
          if (link) await this.session.system.share({title: "Join my maintenance call", text: `${this.summary()}\n${link}`})
          return
        }
        case "openLink": {
          const link = caller.view?.openLink
          if (link) this.session.system.openUrl(link)
          return
        }
      }
    } catch {
      this.tell("That did not work. Try again.")
    }
  }

  private summary(): string {
    const {job} = this
    if (!job) return "Maintenance call"
    return [`${job.title}${job.bumper ? `, ${job.bumper}` : ""}.`, `On step ${this.stepNumber()}.`, "Join here:"].join(" ")
  }

  // ── Records ──

  private async find(id: string): Promise<Job | null> {
    if (this.job?.id === id) return this.job
    return parse<Job>(await this.session.storage.get(`job:${id}`))
  }

  private async record(id: string): Promise<JobRecord | null> {
    const job = await this.find(id)
    return job ? {job, log: job.log, photos: await this.urlsFor(job)} : null
  }

  private async shareJob(id: string): Promise<Result> {
    const job = await this.find(id)
    if (!job) return {ok: false, message: "That job is no longer on this phone."}
    const photos = new Map<string, Uint8Array>()
    for (const key of photosIn(job)) {
      const bytes = await this.session.blob.bytes(key).catch(() => null)
      if (bytes) photos.set(key, bytes)
    }
    const name = recordName(job)
    const key = `record-${name}`
    await this.session.blob.set(key, new TextEncoder().encode(recordHtml(job, photos)), {mimeType: "text/html", name, cache: true})
    const {success, cancelled} = await this.session.blob.share(key)
    return success || cancelled ? {ok: true} : {ok: false, message: "The phone could not open its share sheet."}
  }

  private async deleteJob(id: string): Promise<Result> {
    if (this.job?.id === id && this.job.phase !== "done") return {ok: false, message: "End the job before you delete it."}
    const job = await this.find(id)
    for (const key of job ? photosIn(job) : []) await this.session.blob.delete(key).catch(() => undefined)
    await this.session.storage.delete(`job:${id}`)
    this.jobs = this.jobs.filter((entry) => entry.id !== id)
    if (this.job?.id === id) {
      this.job = null
      await this.session.storage.delete("active")
    }
    await this.session.storage.set("jobs", JSON.stringify(this.jobs))
    this.push()
    return {ok: true}
  }

  // ── Procedures, settings, scanning ──

  private async importProcedure(): Promise<{ok: true; title: string} | {ok: false; problems: string[]} | {ok: false; cancelled: true}> {
    const file = await this.session.blob.importFile({key: "import", mimeType: ["application/json", "text/plain"], cache: true})
    if (!file) return {ok: false, cancelled: true}
    let raw: unknown
    try {
      const bytes = await this.session.blob.bytes("import")
      raw = JSON.parse(new TextDecoder().decode(bytes ?? new Uint8Array()).replace(/^\uFEFF/, ""))
    } catch {
      return {ok: false, problems: ["The file could not be read. It has to be a JSON procedure file."]}
    } finally {
      void this.session.blob.delete("import").catch(() => undefined)
    }
    const checked = checkProcedure(raw)
    if (!checked.ok) return checked
    const {procedure} = checked
    if (EXAMPLES.some((example) => example.id === procedure.id)) {
      return {ok: false, problems: [`"${procedure.id}" is the id of a starter procedure. Pick another id.`]}
    }
    if (this.job && this.job.phase !== "done" && this.job.procedureId === procedure.id) {
      return {ok: false, problems: ["A job is using this procedure right now. End the job, then load the new file."]}
    }
    this.imported = [...this.imported.filter(({id}) => id !== procedure.id), procedure]
    await this.session.storage.set(`proc:${procedure.id}`, JSON.stringify(procedure))
    this.push()
    return {ok: true, title: procedure.title}
  }

  private async shareTemplate(): Promise<Result> {
    const template = {...EXAMPLES[0], id: "my-procedure", source: "Name the manual, its date and the work package", example: undefined}
    const key = "procedure-template.json"
    await this.session.blob.set(key, new TextEncoder().encode(JSON.stringify(template, null, 2)), {
      mimeType: "application/json",
      name: key,
      cache: true,
    })
    const {success, cancelled} = await this.session.blob.share(key)
    return success || cancelled ? {ok: true} : {ok: false, message: "The phone could not open its share sheet."}
  }

  private async removeProcedure(id: string): Promise<Result> {
    if (this.job && this.job.phase !== "done" && this.job.procedureId === id) {
      return {ok: false, message: "A job is using this procedure. End the job first."}
    }
    this.imported = this.imported.filter((procedure) => procedure.id !== id)
    await this.session.storage.delete(`proc:${id}`)
    this.push()
    return {ok: true}
  }

  private async saveSettings(settings: Settings): Promise<Result> {
    for (const tier of ["shop", "fsr", "lar"] as const) {
      const problem = teamsLinkProblem(settings.contacts[tier].link)
      if (problem) return {ok: false, message: `${TIER_NAME[tier]}: ${problem}`}
    }
    this.settings = settings
    this.talker.setMode(settings.speech)
    await this.session.storage.set("settings", JSON.stringify(settings))
    this.push()
    return {ok: true}
  }

  private async scan(): Promise<{text: string | null}> {
    const result = await this.session.system.scanCode({title: "Scan the data plate", hint: "Hold the code inside the frame"})
    // Data plate codes can carry control characters between fields.
    return {text: result.data ? result.data.replace(/[^\x20-\x7e]+/g, " ").trim().slice(0, MAX_FIELD) : null}
  }

  // ── State ──

  private onConnection({connected, modelName}: ConnectionData): void {
    const was = this.glasses.connected
    this.glasses = {
      ...this.glasses,
      connected,
      model: modelName ?? this.glasses.model,
      ...(connected ? {} : {battery: null, charging: false}),
    }
    if (was && !connected && this.job && this.job.phase !== "done") this.tell("The glasses disconnected. The job is safe. Carry on from the phone.")
    this.push()
  }

  private tell(notice: string): void {
    this.notice = notice
    this.push()
  }

  private log(kind: LogKind, text: string): void {
    this.job?.log.push({at: Date.now(), kind, text})
  }

  /** The job moved: save it, and show it everywhere. */
  private changed(): void {
    this.save()
    this.show()
    this.push()
  }

  private save(): void {
    const {job} = this
    if (!job) return
    const summary: JobSummary = {
      id: job.id,
      title: job.title,
      bumper: job.bumper,
      startedAt: job.startedAt,
      photos: photosIn(job).length,
      ...(job.outcome ? {outcome: job.outcome} : {}),
    }
    this.jobs = [summary, ...this.jobs.filter(({id}) => id !== job.id)].sort((a, b) => b.startedAt - a.startedAt)
    const values = {
      [`job:${job.id}`]: JSON.stringify(job),
      jobs: JSON.stringify(this.jobs),
      active: job.phase === "done" ? "" : job.id,
    }
    this.saving = this.saving
      .then(() => this.session.storage.setMultiple(values))
      .catch(() => this.tell("The phone could not save the job. Check its free space."))
  }

  private async load(): Promise<void> {
    const {storage} = this.session
    const stored = await storage.getAll().catch(() => ({}) as Record<string, string>)
    const settings = parse<Settings>(stored.settings)
    if (settings) {
      this.settings = {
        ...DEFAULT_SETTINGS,
        ...settings,
        contacts: {...DEFAULT_SETTINGS.contacts, ...settings.contacts},
      }
    }
    this.talker.setMode(this.settings.speech)
    this.jobs = parse<JobSummary[]>(stored.jobs) ?? []
    for (const [key, value] of Object.entries(stored)) {
      if (!key.startsWith("proc:")) continue
      const checked = checkProcedure(parse(value))
      if (checked.ok) this.imported.push(checked.procedure)
    }
    const active = stored.active ? parse<Job>(stored[`job:${stored.active}`]) : null
    if (active && active.phase !== "done") {
      // The app was closed in the middle of a job. Wait for the wearer before talking again.
      if (active.phase === "call") active.phase = active.resume ?? "step"
      if (active.phase === "confirm" && !active.pending) active.phase = "step"
      active.paused = true
      this.job = active
      this.talker.listen()
      await this.refreshPhotos()
    }
  }

  private procedures(): ProcedureSummary[] {
    const summary = (procedure: Procedure, imported: boolean): ProcedureSummary => ({
      id: procedure.id,
      title: procedure.title,
      equipment: procedure.equipment,
      source: procedure.source,
      example: procedure.example === true,
      imported,
      steps: Object.keys(procedure.steps).length,
    })
    return [...this.imported.map((item) => summary(item, true)), ...EXAMPLES.map((item) => summary(item, false))]
  }

  state(): AppState {
    return {
      glasses: this.glasses,
      speech: this.talker.view,
      speaking: this.talker.speaking,
      heard: this.heard,
      notice: this.notice,
      job: this.job,
      step: this.view(),
      call: this.caller.view,
      photographing: this.photographing,
      photos: this.photoUrls,
      procedures: this.procedures(),
      jobs: this.jobs,
      settings: this.settings,
    }
  }

  /** Sends the screen the whole state, at most once per turn of the engine. */
  private push(now = false): void {
    if (now) return this.session.ui.send("state", this.state())
    if (this.pushQueued) return
    this.pushQueued = true
    queueMicrotask(() => {
      this.pushQueued = false
      this.session.ui.send("state", this.state())
    })
  }
}

function parse<T>(text: string | null | undefined): T | null {
  if (!text) return null
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

/** The background engine has no structuredClone. */
function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}



