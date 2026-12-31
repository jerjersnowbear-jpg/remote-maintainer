/** Runs the real background code against the SDK's fake glasses. */
import {beforeEach, describe, expect, test} from "bun:test"
import {fakeSession, type FakeSession} from "@mentra/miniapp/testing"
import type {MeetingState} from "@mentra/miniapp"
import {Controller} from "../src/background/controller"
import type {AppState, Channels} from "../src/shared/channels"
import {DEFAULT_SETTINGS, type Settings} from "../src/shared/types"

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9])
const LINK = "https://teams.microsoft.com/l/meetup-join/19%3ameeting"
let fake: FakeSession<Channels>

const tick = () => new Promise((resolve) => setTimeout(resolve, 2))
const state = () => fake.last("state") as unknown as AppState
const spoke = () => fake.spoken[fake.spoken.length - 1] ?? ""
const hear = async (...lines: string[]) => {
  for (const line of lines) {
    // Begun after the glasses finished talking.
    fake.hear(line, true, Date.now() + 1000)
    await tick()
  }
}
const boot = async (options: Parameters<typeof fakeSession>[0] = {}) => {
  fake = fakeSession<Channels>({photos: {hose: JPEG, gauge: JPEG}, connected: true, ...options})
  await new Controller(fake.session).start()
  fake.open()
  await tick()
}
const begin = async (procedureId = "generator-no-start") => {
  const result = await fake.request("start-job", {procedureId, bumper: "HQ 12", serial: "SN 0042"})
  await tick()
  return result
}
const savedJob = () => JSON.parse(fake.storage.get(`job:${state().job!.id}`)!)

beforeEach(() => boot())

describe("a job by voice", () => {
  test("reads the warnings first and waits", async () => {
    expect(await begin()).toEqual({ok: true})
    expect(spoke()).toContain("Warning. Keep hands")
    expect(state().step).toMatchObject({phase: "warning", label: "Before you start"})
    await hear("next", "yes")
    expect(state().step!.phase).toBe("warning")
    await hear("ready")
    expect(spoke()).toBe("Look at the emergency stop. Is it pulled out?")
  })

  test("walks to a fix", async () => {
    await begin()
    await hear("ready", "no")
    expect(spoke()).toContain("No. Pull or twist the emergency stop")
    await hear("done", "yes")
    expect(state().step).toMatchObject({phase: "verify", text: "Is the fault cleared?"})
    await hear("yes")
    expect(state().job).toMatchObject({phase: "done", outcome: "fixed"})
    expect(state().jobs[0]).toMatchObject({outcome: "fixed", bumper: "HQ 12"})
    expect(savedJob().outcome).toBe("fixed")
    expect(fake.storage.get("active")).toBe("")
    expect(state().speech.state).toBe("off")
  })

  test("reads a measurement back before it uses it", async () => {
    await begin()
    await hear("ready", "yes", "no")
    expect(state().step).toMatchObject({kind: "measure", range: "24 to 29 volts"})
    await hear("next")
    expect(spoke()).toStartWith("Tell me the reading first.")
    await hear("twenty two point five volts")
    expect(spoke()).toBe("22.5 volts. Is that right?")
    await hear("no")
    expect(spoke()).toBe("Tell me the reading again.")
    await hear("23.9 volts", "yes")
    expect(spoke()).toStartWith("That is below range. Warning. Batteries give off explosive gas.")
    await hear("ready")
    expect(state().step).toMatchObject({phase: "step", kind: "action"})
    expect(state().job!.log.find(({kind}) => kind === "reading")!.text).toContain("23.9 volts, below range (24 to 29 volts)")
  })

  test("the edges of a range are in range", async () => {
    for (const [value, step] of [["24", "cables"], ["29", "cables"], ["29.1", "battery-high"]] as const) {
      await boot()
      await begin()
      await hear("ready", "yes", "no", `${value} volts`, "yes")
      expect(state().job!.stepId).toBe(step)
    }
  })

  test("ignores the glasses' own voice and shop talk", async () => {
    await begin()
    await hear("ready")
    const at = state().job!.stepId
    fake.hear("yes", true, Date.now() - 5000)
    await tick()
    await hear("hand me the big wrench would you", "yes I'm coming")
    expect(state().job!.stepId).toBe(at)
    expect(state().heard).toMatchObject({used: false})
  })

  test("hears nothing while it is talking, and a press cuts it off", async () => {
    await begin()
    let done!: () => void
    fake.answer(fake.session.speaker.speak, (() => new Promise((resolve) => (done = () => resolve({completed: true})))) as never)
    await hear("ready")
    expect(state().speaking).toBe(true)
    await hear("yes")
    expect(state().job!.stepId).toBe("stop")
    fake.press("short")
    await tick()
    expect(state().speaking).toBe(false)
    done()
    await hear("yes")
    expect(state().job!.stepId).toBe("panel")
  })

  test("goes back, pauses and resumes", async () => {
    await begin()
    await hear("ready", "yes", "go back")
    expect(state().job!.stepId).toBe("stop")
    await hear("pause", "yes")
    expect(state().job).toMatchObject({paused: true, stepId: "stop"})
    await hear("resume", "yes")
    expect(state().job).toMatchObject({paused: false, stepId: "panel"})
  })

  test("asks before it ends a job", async () => {
    await begin()
    await hear("ready", "end job", "no")
    expect(state().job!.phase).toBe("step")
    await hear("end job", "yes")
    expect(state().job).toMatchObject({phase: "done", outcome: "open"})
  })

  test("keeps notes and photos in the record", async () => {
    await begin()
    await hear("ready", "note cracked hose, left side")
    expect(spoke()).toBe("Noted.")
    fake.show("hose")
    await hear("take a photo")
    await tick()
    expect(spoke()).toBe("Photo saved.")
    expect(fake.taken[0]!.options).toMatchObject({source: "glasses"})
    const record = (await fake.request("job", {id: state().job!.id})) as any
    expect(record.log.map((entry: any) => entry.text)).toContain("Note: cracked hose, left side")
    expect(Object.keys(record.photos)).toHaveLength(1)
    // The kept copy, not the camera's own file.
    expect(Object.keys(record.photos)[0]).toStartWith("photo-")
  })

  test("says so when the glasses are too hot", async () => {
    await begin()
    await hear("ready")
    fake.answer(fake.session.camera.takePhoto, () => Promise.reject({code: "GLASSES_TOO_HOT", message: "hot"}))
    await hear("take a photo")
    expect(spoke()).toContain("too hot")
    expect(state().photographing).toBe(false)
  })
})

describe("the button", () => {
  test("short press moves on, long press takes a photo", async () => {
    await begin()
    fake.press("short")
    await tick()
    expect(state().step!.phase).toBe("step")
    fake.press("short")
    await tick()
    expect(state().job!.stepId).toBe("stop")
    expect(spoke()).toContain("Is it pulled out?")
    fake.show("gauge")
    fake.press("long")
    await tick()
    expect(fake.taken).toHaveLength(1)
  })
})

describe("speech stays on the phone", () => {
  const spokenWith = () => fake.called(fake.session.speaker.speak).map(([, options]) => (options as any).processing)
  test("by default", async () => {
    await begin()
    expect(new Set(spokenWith())).toEqual(new Set(["localOnly"]))
  })
  test("until the wearer allows the cloud", async () => {
    await fake.request("save-settings", {...DEFAULT_SETTINGS, speech: "cloud"})
    await begin()
    expect(new Set(spokenWith())).toEqual(new Set(["preferCloud"]))
  })
  test("and says so when the phone has no voice, without going to the cloud", async () => {
    fake.answer(fake.session.speaker.speak, (() => Promise.reject({code: "TTS_LOCAL_UNAVAILABLE", message: "x"})) as never)
    await begin()
    expect(state().notice).toContain("voice is not ready")
    expect(spokenWith()).not.toContain("preferCloud")
    expect(state().speaking).toBe(false)
  })
  test("shows the speech model loading", async () => {
    await begin()
    fake.emit(fake.session.transcription.onModelStatus, {language: "en-US", state: "downloading", progress: 40})
    await tick()
    expect(state().speech).toEqual({state: "starting", text: "Downloading the speech model 40%"})
  })
})

describe("calling an expert", () => {
  const ready = {enabled: true, credentialSource: "runtime", creationSource: "runtime", externalBackendAllowed: false, managedStreams: true} as const
  const withLink: Settings = {...DEFAULT_SETTINGS, contacts: {...DEFAULT_SETTINGS.contacts, shop: {name: "Chief Example", link: LINK}}}
  const meeting = (update: Partial<MeetingState>) => fake.emit(fake.session.meeting.onState, {state: "connected", muted: false, ...update})
  const allow = (configuration: object = ready) => {
    fake.answer(fake.session.meeting.getConfiguration, async () => configuration as never)
    fake.answer(fake.session.meeting.join, async () => ({state: "connecting", muted: false}))
  }

  test("asks first, then joins the saved link with the glasses camera", async () => {
    allow()
    await fake.request("save-settings", withLink)
    await begin()
    await hear("ready", "call an expert")
    expect(spoke()).toBe("Call Chief Example? They will see what your glasses see.")
    expect(fake.called(fake.session.meeting.join)).toHaveLength(0)
    await hear("yes")
    await tick()
    expect(fake.called(fake.session.meeting.join)[0]![0]).toMatchObject({provider: "acs-teams", meetingUrl: LINK, videoSource: {type: "softap"}, origin: "joined"})
    meeting({state: "lobby"})
    await tick()
    expect(state().call!.status).toBe("lobby")
    meeting({mediaSource: "live", participants: [{id: "1", displayName: "Chief Example", state: "connected", isMuted: false, isSpeaking: false}]})
    await tick()
    expect(state().call).toMatchObject({status: "live", video: "live", people: ["Chief Example"]})
    // The expert saying "yes" must not answer the step.
    await hear("yes")
    expect(state().job!.stepId).toBe("stop")
    expect(state().speech.state).toBe("off")
    fake.request("call-command", {type: "leave"})
    await tick()
    expect(state().call).toBeNull()
    expect(state().job).toMatchObject({phase: "step", stepId: "stop"})
    expect(spoke()).toStartWith("Call ended.")
    await hear("yes")
    expect(state().job!.stepId).toBe("panel")
  })

  test("a no leaves the job where it was", async () => {
    allow()
    await begin()
    await hear("ready", "call the FSR", "no")
    expect(state().job).toMatchObject({phase: "step", stepId: "stop"})
    expect(fake.called(fake.session.meeting.getConfiguration)).toHaveLength(0)
  })

  test("makes a meeting when no link is saved", async () => {
    allow()
    fake.answer(fake.session.meeting.create, async () => ({provider: "acs-teams", joinUrl: LINK, meetingRef: "ref", identityMode: "guest"}))
    await begin()
    await hear("ready", "call an expert", "yes")
    await tick()
    expect(state().call).toMatchObject({inviteLink: LINK})
    fake.request("call-command", {type: "invite"})
    await tick()
    expect((fake.called(fake.session.system.share)[0]![0] as any).text).toContain(LINK)
  })

  for (const [name, arrange, words] of [
    ["the app is too old", () => fake.answer(fake.session.meeting.getConfiguration, () => Promise.reject({code: "NOT_IMPLEMENTED", message: "x"})), "too old"],
    ["the miniapp isn't allowed", () => fake.answer(fake.session.meeting.getConfiguration, () => Promise.reject({code: "NOT_PERMITTED", message: "x"})), "does not let"],
    ["calling is off", () => allow({...ready, enabled: false}), "turned off"],
    ["there is no calling service", () => allow({...ready, credentialSource: "miniapp"}), "no Teams calling service"],
  ] as const)
    test(`recovers when ${name}`, async () => {
      await fake.request("save-settings", withLink)
      arrange()
      await begin()
      await hear("ready", "call an expert", "yes")
      await tick()
      expect(state().call).toMatchObject({status: "failed", openLink: LINK})
      expect(state().call!.problem).toContain(words)
      expect(state().job!.phase).toBe("step")
      fake.request("call-command", {type: "openLink"})
      expect(fake.called(fake.session.system.openUrl)).toEqual([[LINK]])
      await hear("yes")
      expect(state().job!.stepId).toBe("panel")
    })

  test("refuses to save a link that isn't Teams", async () => {
    const bad = {...withLink, contacts: {...withLink.contacts, lar: {name: "", link: "https://example.com/x"}}}
    expect(await fake.request("save-settings", bad)).toMatchObject({ok: false})
  })

  test("asks if it is fixed after a call at the end of a procedure", async () => {
    allow()
    await fake.request("save-settings", withLink)
    await begin("vehicle-no-crank")
    await hear("ready", "yes", "no", "yes")
    expect(state().job!.stepId).toBe("call-shop")
    expect(spoke()).toContain("Call the shop warrant now?")
    await hear("yes")
    await tick()
    meeting({})
    await tick()
    meeting({state: "disconnected"})
    await tick()
    expect(spoke()).toBe("Call ended. Is the fault cleared?")
    await hear("no")
    expect(state().job).toMatchObject({phase: "done", outcome: "escalated"})
  })

  test("turning down a call you asked for does not close the job", async () => {
    allow()
    await begin()
    await hear("ready", "no", "done", "yes")
    expect(state().step!.phase).toBe("verify")
    await hear("call an expert", "no")
    expect(state().step!.phase).toBe("verify")
    await hear("no")
    expect(state().step).toMatchObject({phase: "confirm", label: "Call for help"})
    await hear("no")
    expect(state().job).toMatchObject({phase: "done", outcome: "open"})
  })
})

describe("records and files", () => {
  test("a job survives the app closing", async () => {
    await begin()
    await hear("ready", "yes")
    const storage = Object.fromEntries(fake.storage)
    await boot({storage})
    expect(state().job).toMatchObject({stepId: "panel", paused: true})
    expect(fake.spoken).toHaveLength(0)
    await hear("resume")
    expect(spoke()).toContain("Do the panel lights come on?")
  })

  test("makes a record that is safe to open", async () => {
    await begin()
    await hear("ready", 'note <script>alert("x")</script> & more')
    fake.show("hose")
    await hear("take a photo")
    await tick()
    expect(await fake.request("share-job", {id: state().job!.id})).toEqual({ok: true})
    const key = [...fake.blobs.keys()].find((name) => name.startsWith("record-"))!
    const html = new TextDecoder().decode(fake.blobs.get(key))
    expect(html).toContain("&lt;script&gt;")
    expect(html).not.toContain("<script")
    expect(html).toContain("data:image/jpeg;base64,/9j/")
    expect(html).toContain("not an official maintenance form")
  })

  test("deletes a job and its photos, but not an open one", async () => {
    await begin()
    const {id} = state().job!
    expect(await fake.request("delete-job", {id})).toMatchObject({ok: false})
    fake.show("hose")
    await hear("ready", "take a photo", "end job", "yes")
    expect([...fake.blobs.keys()].some((key) => key.startsWith("photo-"))).toBe(true)
    expect(await fake.request("delete-job", {id})).toEqual({ok: true})
    expect([...fake.blobs.keys()].some((key) => key.startsWith("photo-"))).toBe(false)
    expect(fake.storage.has(`job:${id}`)).toBe(false)
    expect(state().jobs).toHaveLength(0)
  })

  test("loads a procedure from a file, and keeps it", async () => {
    await fake.request("share-template", {})
    const template = fake.blobs.get("procedure-template.json")!
    fake.answer(fake.session.blob.importFile, async () => fake.session.blob.set("import", template))
    expect(await fake.request("import-procedure", {})).toMatchObject({ok: true})
    expect(state().procedures[0]).toMatchObject({id: "my-procedure", imported: true, example: false})
    const storage = Object.fromEntries(fake.storage)
    await boot({storage})
    expect(state().procedures[0]!.id).toBe("my-procedure")
  })

  test("says what is wrong with a bad file", async () => {
    fake.answer(fake.session.blob.importFile, async () => fake.session.blob.set("import", new TextEncoder().encode("{nope")))
    expect(await fake.request("import-procedure", {})).toMatchObject({ok: false, problems: [expect.stringContaining("could not be read")]})
  })

  test("only one job at a time", async () => {
    await begin()
    expect(await begin("radio-no-transmit")).toMatchObject({ok: false})
  })
})
