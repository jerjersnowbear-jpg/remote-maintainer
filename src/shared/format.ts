import type {Job, MeasureStep, Outcome} from "./types"

/** 24 reads as "24" and 24.5 as "24.5". */
export const number = (value: number): string => String(Math.round(value * 1000) / 1000)

export function rangeText(step: MeasureStep): string {
  if (step.min !== undefined && step.max !== undefined) return `${number(step.min)} to ${number(step.max)} ${step.unit}`
  if (step.min !== undefined) return `${number(step.min)} ${step.unit} or more`
  return `${number(step.max!)} ${step.unit} or less`
}

export const OUTCOME_TEXT: Record<Outcome, string> = {
  fixed: "Fault cleared",
  escalated: "Passed to an expert",
  open: "Not finished",
}

const two = (value: number) => String(value).padStart(2, "0")

export function clock(at: number): string {
  const date = new Date(at)
  return `${two(date.getHours())}:${two(date.getMinutes())}`
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** 31 Dec 2026, 06:05 */
export function dateTime(at: number): string {
  const date = new Date(at)
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${clock(at)}`
}

export const photosIn = (job: Job): string[] =>
  job.log.map((entry) => entry.photo).filter((key): key is string => typeof key === "string")
