/**
 * The glasses' voice and ears. The glasses' own speaker is close to their microphone, so nothing heard while they are
 * talking counts, and neither does anything that began before they finished.
 */

import type {MiniappSession, SpeechProcessing, TranscriptionData, TranscriptionModelStatus} from "@mentra/miniapp"
import type {SpeechView} from "../shared/channels"
import type {Settings} from "../shared/types"

/** A word can start this long before the glasses finish and still count. People answer early. */
const EARLY_ANSWER_MS = 300
/** For a Mentra App that doesn't say when speech began: how long after talking to ignore what arrives. */
const ECHO_MS = 1200

const processing = (mode: Settings["speech"]): SpeechProcessing => (mode === "phone" ? "localOnly" : "preferCloud")

export interface TalkerEvents {
  heard(text: string): void
  changed(): void
  notice(text: string): void
}

export class Talker {
  speaking = false
  view: SpeechView = {state: "off", text: ""}

  private utterance = 0
  private quietAt = 0
  private mode: Settings["speech"] = "phone"
  private stopListening: (() => void) | null = null
  private stopStatus: (() => void) | null = null

  constructor(
    private readonly session: MiniappSession,
    private readonly events: TalkerEvents,
  ) {}

  setMode(mode: Settings["speech"]): void {
    if (mode === this.mode) return
    this.mode = mode
    if (this.stopListening) {
      this.deafen()
      this.listen()
    }
  }

  /** Says it at once, cutting off whatever was being said. */
  async say(shown: string): Promise<void> {
    // Letters that are read out one by one.
    const text = shown.replace(/\b(?:DC|AC|PSI|RPM|TM)\b/g, (letters) => letters.split("").join(" "))
    const mine = ++this.utterance
    this.speaking = true
    this.events.changed()
    // If the phone never answers, don't stay deaf forever.
    const guard = setTimeout(() => this.finished(mine), 6000 + text.length * 110)
    try {
      await this.session.speaker.speak(text, {
        processing: processing(this.mode),
        language: "en-US",
        stopOtherAudio: true,
      })
    } catch (error) {
      if (mine === this.utterance) {
        const code = (error as {code?: string} | null)?.code
        this.events.notice(
          code === "TTS_LOCAL_UNAVAILABLE"
            ? "The phone's own voice is not ready yet. Read the steps here, or allow cloud speech in Settings."
            : "The glasses could not say the last step. Read it here.",
        )
      }
    } finally {
      clearTimeout(guard)
      this.finished(mine)
    }
  }

  private finished(mine: number): void {
    if (mine !== this.utterance || !this.speaking) return
    this.speaking = false
    this.quietAt = Date.now()
    this.events.changed()
  }

  /** Stop talking now, and listen. */
  hush(): void {
    this.session.speaker.stop()
    this.finished(this.utterance)
  }

  listen(): void {
    if (this.stopListening) return
    this.view = {state: "starting", text: "Getting ready to listen"}
    this.stopListening = this.session.transcription.forLanguage("en-US", (data) => this.take(data), {
      processing: processing(this.mode),
    })
    if (this.mode === "phone") {
      this.stopStatus = this.session.transcription.onModelStatus((status) => this.model(status))
    } else {
      this.view = {state: "on", text: "Listening"}
    }
    this.events.changed()
  }

  deafen(): void {
    this.stopListening?.()
    this.stopStatus?.()
    this.stopListening = this.stopStatus = null
    this.view = {state: "off", text: ""}
    this.events.changed()
  }

  private model(status: TranscriptionModelStatus): void {
    if (!this.stopListening) return
    if (status.state === "ready") this.view = {state: "on", text: "Listening"}
    else if (status.state === "downloading") {
      const done = status.progress === undefined ? "" : ` ${Math.round(status.progress)}%`
      this.view = {state: "starting", text: `Downloading the speech model${done}`}
    } else if (status.state === "loading") this.view = {state: "starting", text: "Loading the speech model"}
    else this.view = {state: "down", text: "Voice is not available. Use the buttons."}
    this.events.changed()
  }

  private take(data: TranscriptionData): void {
    if (!data.isFinal || !data.text.trim()) return
    if (this.speaking) return
    if (this.quietAt > 0) {
      const early =
        data.startedAt === undefined
          ? Date.now() < this.quietAt + ECHO_MS
          : data.startedAt < this.quietAt - EARLY_ANSWER_MS
      if (early) return
    }
    // Words are arriving, whatever the model status last said.
    if (this.view.state !== "on") this.view = {state: "on", text: "Listening"}
    this.events.heard(data.text.trim())
  }
}
