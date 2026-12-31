/**
 * The video call to an expert, over Microsoft Teams. The Mentra App on the phone runs the call: glasses video comes to
 * the phone over the glasses' own hotspot and goes into the meeting from there.
 *
 * `session.meeting` is in the SDK but Mentra has not documented who may use it, so every way it can say no is handled:
 * the wearer is told, and the phone offers to open the same link in Teams.
 */

import type {MeetingConfiguration, MeetingState, MiniappSession} from "@mentra/miniapp"
import type {CallView} from "../shared/channels"
import {teamsLinkProblem} from "../shared/links"
import {TIER_NAME, type Settings, type Tier} from "../shared/types"

export interface CallerEvents {
  changed(): void
  /** The call is over, or never started. `reached` is true if it was live with the expert's meeting at any point. */
  ended(result: {tier: Tier; contact: string; reached: boolean; problem?: string}): void
  live(tier: Tier): void
}

const codeOf = (error: unknown) => (error as {code?: string} | null)?.code
const messageOf = (error: unknown) => (error as {message?: string} | null)?.message

function reason(error: unknown): string {
  switch (codeOf(error)) {
    case "NOT_IMPLEMENTED":
    case "NEEDS_NEWER_APP":
      return "This Mentra App is too old for Teams calls. Update it."
    case "NOT_PERMITTED":
      return "This Mentra App does not let this miniapp make Teams calls."
    default:
      return messageOf(error) ? `The call did not start. ${messageOf(error)}` : "The call did not start."
  }
}

export class Caller {
  view: CallView | null = null

  private attempt = 0
  private reached = false
  private stopState: (() => void) | null = null

  constructor(
    private readonly session: MiniappSession,
    private readonly events: CallerEvents,
  ) {}

  get active(): boolean {
    return this.view !== null && this.view.status !== "failed"
  }

  async start(tier: Tier, settings: Settings): Promise<void> {
    if (this.active) return
    const mine = ++this.attempt
    const contact = settings.contacts[tier]
    const link = contact.link.trim()
    this.reached = false
    this.view = {
      tier,
      contact: contact.name.trim() || TIER_NAME[tier],
      status: "opening",
      muted: false,
      video: null,
      people: [],
    }
    this.events.changed()

    try {
      if (link) {
        const problem = teamsLinkProblem(link)
        if (problem) return this.fail(`The saved link for this contact is not right. ${problem}`)
      }
      const configuration = await this.session.meeting.getConfiguration()
      if (mine !== this.attempt) return
      const blocked = this.blocked(configuration, link)
      if (blocked) return this.fail(blocked, link)

      let meetingUrl = link
      if (!meetingUrl) {
        const made = await this.session.meeting.create({provider: "acs-teams", subject: "Maintenance help", durationMinutes: 60})
        if (mine !== this.attempt) {
          void this.session.meeting.retire(made.meetingRef).catch(() => undefined)
          return
        }
        meetingUrl = made.joinUrl
        this.view = {...this.view!, inviteLink: meetingUrl}
      }
      this.stopState = this.session.meeting.onState((state) => this.apply(mine, state))
      const state = await this.session.meeting.join({
        provider: "acs-teams",
        meetingUrl,
        videoSource: {type: "softap"},
        displayName: settings.callName.trim() || "Maintainer",
        origin: link ? "joined" : "created",
      })
      if (mine !== this.attempt) {
        void this.session.meeting.leave().catch(() => undefined)
        return
      }
      if (state) this.apply(mine, state)
    } catch (error) {
      if (mine === this.attempt) this.fail(reason(error), link)
    }
  }

  private blocked(configuration: MeetingConfiguration, link: string): string | null {
    if (!configuration.enabled) return "Teams calling is turned off in this Mentra App."
    if (configuration.credentialSource !== "runtime") return "This Mentra App has no Teams calling service for this miniapp."
    if (!link && configuration.creationSource !== "runtime") {
      return "No meeting link is saved for this contact. Add one in Settings."
    }
    return null
  }

  private apply(mine: number, state: MeetingState): void {
    if (mine !== this.attempt || !this.view || this.view.status === "failed") return
    if (state.state === "disconnected" || state.state === "error") {
      const said = state.error || state.endReason?.message
      if (this.reached) this.finish(state.state === "error" ? said : undefined)
      else this.fail(said ? `The call ended before it connected. ${said}` : "The call ended before it connected.", this.view.inviteLink)
      return
    }
    const wasLive = this.view.status === "live"
    const status = state.state === "connected" ? "live" : state.state === "lobby" ? "lobby" : wasLive ? "live" : "opening"
    this.view = {
      ...this.view,
      status,
      muted: state.muted,
      video: state.mediaSource === undefined || state.mediaSource === "idle" ? this.view.video : state.mediaSource,
      people: (state.participants ?? [])
        .filter((person) => person.state === "connected")
        .map((person) => person.displayName ?? "Guest"),
    }
    if (status === "live" && !wasLive) {
      this.reached = true
      this.view.startedAt = Date.now()
      this.events.live(this.view.tier)
    }
    this.events.changed()
  }

  async leave(): Promise<void> {
    if (!this.view) return
    if (this.view.status === "failed") return this.dismiss()
    this.finish()
    await this.session.meeting.leave().catch(() => undefined)
  }

  /** Clears a failed call from the screen. */
  dismiss(): void {
    if (this.view?.status !== "failed") return
    this.view = null
    this.events.changed()
  }

  async mute(muted: boolean): Promise<void> {
    if (!this.active) return
    await this.session.meeting.setMuted(muted)
    if (this.view) this.view = {...this.view, muted}
    this.events.changed()
  }

  /** Puts one sharp photo on the call. False when this phone can't. */
  async photo(): Promise<boolean> {
    if (this.view?.status !== "live") return false
    try {
      await this.session.meeting.captureStill({durationMs: 6000})
      return true
    } catch {
      return false
    }
  }

  private finish(problem?: string): void {
    const view = this.view!
    this.stop()
    this.view = null
    this.events.ended({tier: view.tier, contact: view.contact, reached: this.reached, ...(problem ? {problem} : {})})
  }

  private fail(problem: string, openLink?: string): void {
    const view = this.view!
    this.stop()
    this.view = {...view, status: "failed", problem, ...(openLink ? {openLink} : {})}
    this.events.ended({tier: view.tier, contact: view.contact, reached: false, problem})
  }

  private stop(): void {
    this.attempt++
    this.stopState?.()
    this.stopState = null
  }
}
