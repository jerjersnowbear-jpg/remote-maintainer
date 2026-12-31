/** Who gets the call when a job is beyond the person wearing the glasses. */
export type Tier = "shop" | "fsr" | "lar"

export const TIER_NAME: Record<Tier, string> = {
  shop: "Shop maintenance warrant",
  fsr: "Field service representative",
  lar: "Logistics assistance representative",
}

/** The short form the glasses say out loud. */
export const TIER_SPOKEN: Record<Tier, string> = {
  shop: "the shop warrant",
  fsr: "the field service rep",
  lar: "the logistics assistance rep",
}

interface StepBase {
  /** What the glasses say. Keep it to one or two short sentences. */
  say: string
  /** Extra words shown on the phone only. */
  detail?: string
  /** Read out first. The wearer has to say "ready" before the step is given. */
  warning?: string
}

/** Do something, then say "next". */
export interface ActionStep extends StepBase {
  kind: "action"
  next: string
}

/** Answer yes or no. */
export interface QuestionStep extends StepBase {
  kind: "question"
  yes: string
  no: string
}

/** Read a number off a meter. It is read back and confirmed before it is used. */
export interface MeasureStep extends StepBase {
  kind: "measure"
  unit: string
  min?: number
  max?: number
  /** Where to go when the reading is inside min..max. */
  within: string
  /** Where to go when it is under min. Required when min is set. */
  below?: string
  /** Where to go when it is over max. Required when max is set. */
  above?: string
}

/** The procedure ends here with a likely fix. The wearer is asked if the fault cleared. */
export interface FixStep extends StepBase {
  kind: "fix"
}

/** The procedure ends here with a call to someone who can go further. */
export interface EscalateStep extends StepBase {
  kind: "escalate"
  tier: Tier
}

export type Step = ActionStep | QuestionStep | MeasureStep | FixStep | EscalateStep

export interface Procedure {
  id: string
  title: string
  equipment: string
  /** Where the steps came from. Shown on the phone and printed in the job record. */
  source: string
  /** True for the starter procedures, which are examples and not from a manual. */
  example?: boolean
  /** Read out before the first step. */
  warnings: string[]
  tools?: string[]
  start: string
  steps: Record<string, Step>
}

export type LogKind = "start" | "ready" | "done" | "answer" | "reading" | "note" | "photo" | "back" | "call" | "end"

export interface LogEntry {
  at: number
  kind: LogKind
  text: string
  /** For a photo: its key in the phone's file storage. */
  photo?: string
}

export type Outcome = "fixed" | "escalated" | "open"

export type Pending =
  /** closing: asked at the end of a procedure that did not work, so a no closes the job. */
  | {kind: "call"; tier: Tier; closing?: boolean}
  | {kind: "end"}
  | {kind: "reading"; value: number}

/**
 * warning: waiting for "ready". step: on the current step. confirm: waiting for yes or no on `pending`.
 * verify: "is the fault cleared?". call: on a video call. done: finished.
 */
export type Phase = "warning" | "step" | "confirm" | "verify" | "call" | "done"

export interface Job {
  id: string
  procedureId: string
  title: string
  equipment: string
  source: string
  example: boolean
  bumper: string
  serial: string
  startedAt: number
  endedAt?: number
  outcome?: Outcome
  stepId: string
  /** Steps visited before this one, oldest first. */
  trail: string[]
  phase: Phase
  /** The procedure's own warnings have been acknowledged. */
  safetyDone: boolean
  pending?: Pending
  /** What to go back to when a confirm is answered no, or a call ends. */
  resume?: Phase
  paused: boolean
  log: LogEntry[]
}

export interface Contact {
  name: string
  /** A standing Teams meeting link for this person, so a call needs no hands. */
  link: string
}

export interface Settings {
  /** phone: speech never leaves the phone. cloud: Mentra's cloud speech is allowed. */
  speech: "phone" | "cloud"
  /** The name the expert sees on the call. */
  callName: string
  contacts: Record<Tier, Contact>
}

export const DEFAULT_SETTINGS: Settings = {
  speech: "phone",
  callName: "Maintainer",
  contacts: {
    shop: {name: "", link: ""},
    fsr: {name: "", link: ""},
    lar: {name: "", link: ""},
  },
}
