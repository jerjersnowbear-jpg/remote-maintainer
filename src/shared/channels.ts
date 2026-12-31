/** Everything that passes between the glasses logic (background) and the phone screens (ui). */

import type {Rpc} from "@mentra/miniapp/ui"
import type {Job, LogEntry, Outcome, Phase, Settings, Step, Tier} from "./types"

export interface ProcedureSummary {
  id: string
  title: string
  equipment: string
  source: string
  example: boolean
  imported: boolean
  steps: number
}

export interface JobSummary {
  id: string
  title: string
  bumper: string
  startedAt: number
  outcome?: Outcome
  photos: number
}

/** What the phone shows for the step the glasses are on. */
export interface StepView {
  phase: Phase
  paused: boolean
  /** Large text: the step, the warning or the question being asked. */
  text: string
  detail?: string
  /** Small line above the text. */
  label: string
  kind: Step["kind"] | null
  unit?: string
  range?: string
  canGoBack: boolean
  tier?: Tier
}

export interface CallView {
  tier: Tier
  contact: string
  status: "opening" | "lobby" | "live" | "failed"
  muted: boolean
  /** The glasses camera is reaching the call. Null when the phone doesn't say. */
  video: "connecting" | "live" | "failed" | null
  people: string[]
  /** Set when this app made the meeting, so the link still has to be sent to someone. */
  inviteLink?: string
  /** Why the call could not start or ended early. */
  problem?: string
  /** Something to try when it failed: open this link in Teams on the phone. */
  openLink?: string
  startedAt?: number
}

export interface SpeechView {
  /** on: listening. off: not on a job. starting: the phone's speech model is loading. down: it can't listen. */
  state: "off" | "starting" | "on" | "down"
  text: string
}

export interface AppState {
  glasses: {connected: boolean; model: string; battery: number | null; charging: boolean}
  speech: SpeechView
  /** The glasses are talking, so they aren't listening. */
  speaking: boolean
  /** The last thing heard, and whether it was taken as a command. */
  heard: {text: string; used: boolean; at: number} | null
  /** A problem worth a line at the top of the screen. */
  notice: string | null
  job: Job | null
  step: StepView | null
  call: CallView | null
  /** A photo is being taken. */
  photographing: boolean
  /** Photo key to an address this screen can load. */
  photos: Record<string, string>
  procedures: ProcedureSummary[]
  jobs: JobSummary[]
  settings: Settings
}

export type Command =
  | {type: "yes" | "no" | "ready" | "next" | "repeat" | "back" | "warnings" | "photo" | "pause" | "resume" | "end"}
  | {type: "reading"; value: number}
  | {type: "note"; text: string}
  | {type: "call"; tier: Tier}

export type CallCommand = {type: "leave" | "mute" | "unmute" | "photo" | "invite" | "openLink" | "dismiss"}

export type Result = {ok: true} | {ok: false; message: string}

export interface JobRecord {
  job: Job
  log: LogEntry[]
  photos: Record<string, string>
}

export interface Channels {
  "state": AppState
  "command": Command
  "call-command": CallCommand
  "start-job": Rpc<{procedureId: string; bumper: string; serial: string}, Result>
  "scan": Rpc<Record<string, never>, {text: string | null}>
  "job": Rpc<{id: string}, JobRecord | null>
  "delete-job": Rpc<{id: string}, Result>
  "share-job": Rpc<{id: string}, Result>
  "import-procedure": Rpc<Record<string, never>, {ok: true; title: string} | {ok: false; problems: string[]} | {ok: false; cancelled: true}>
  "share-template": Rpc<Record<string, never>, Result>
  "remove-procedure": Rpc<{id: string}, Result>
  "save-settings": Rpc<Settings, Result>
}

declare global {
  // eslint-disable-next-line no-var
  var mentra: import("@mentra/miniapp/ui").MentraTyped<Channels>
}
