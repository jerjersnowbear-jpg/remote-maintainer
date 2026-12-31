/** Checks a procedure file before it is loaded, so a bad link is found at the desk and not under a vehicle. */

import type {Procedure, Step, Tier} from "./types"

const TIERS: Tier[] = ["shop", "fsr", "lar"]
const MAX_SAY = 400

/** Every step a step can lead to. */
export function linksOf(step: Step): string[] {
  switch (step.kind) {
    case "action":
      return [step.next]
    case "question":
      return [step.yes, step.no]
    case "measure":
      return [step.within, step.below, step.above].filter((id): id is string => typeof id === "string")
    default:
      return []
  }
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0

function checkStep(id: string, raw: unknown, problems: string[]): Step | null {
  const at = `Step "${id}"`
  if (!raw || typeof raw !== "object") {
    problems.push(`${at} is not an object.`)
    return null
  }
  const step = raw as Record<string, unknown>
  const need = (field: string) => {
    if (!isText(step[field])) problems.push(`${at} needs "${field}".`)
  }
  need("say")
  if (isText(step.say) && step.say.length > MAX_SAY) problems.push(`${at} is too long to read aloud (over ${MAX_SAY} characters).`)
  for (const field of ["detail", "warning"]) {
    if (step[field] !== undefined && typeof step[field] !== "string") problems.push(`${at}: "${field}" must be text.`)
  }
  switch (step.kind) {
    case "action":
      need("next")
      break
    case "question":
      need("yes")
      need("no")
      break
    case "measure": {
      need("unit")
      need("within")
      for (const [limit, link] of [["min", "below"], ["max", "above"]] as const) {
        if (step[limit] === undefined) {
          if (step[link] !== undefined) problems.push(`${at} has "${link}" but no "${limit}".`)
          continue
        }
        if (typeof step[limit] !== "number" || !Number.isFinite(step[limit])) problems.push(`${at}: "${limit}" must be a number.`)
        need(link)
      }
      if (step.min === undefined && step.max === undefined) problems.push(`${at} needs "min", "max" or both.`)
      if (typeof step.min === "number" && typeof step.max === "number" && step.min >= step.max) {
        problems.push(`${at}: "min" must be less than "max".`)
      }
      break
    }
    case "fix":
      break
    case "escalate":
      if (!TIERS.includes(step.tier as Tier)) problems.push(`${at}: "tier" must be shop, fsr or lar.`)
      break
    default:
      problems.push(`${at}: "kind" must be action, question, measure, fix or escalate.`)
      return null
  }
  return step as unknown as Step
}

export type Checked = {ok: true; procedure: Procedure} | {ok: false; problems: string[]}

export function checkProcedure(raw: unknown): Checked {
  const problems: string[] = []
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {ok: false, problems: ["The file is not a procedure."]}
  const value = raw as Record<string, unknown>
  for (const field of ["id", "title", "equipment", "source", "start"]) {
    if (!isText(value[field])) problems.push(`The procedure needs "${field}".`)
  }
  if (isText(value.id) && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(value.id)) {
    problems.push(`"id" can only use small letters, numbers and dashes.`)
  }
  if (!Array.isArray(value.warnings) || !value.warnings.every(isText)) {
    problems.push(`"warnings" must be a list of text. Use an empty list if there are none.`)
  }
  if (value.tools !== undefined && (!Array.isArray(value.tools) || !value.tools.every(isText))) {
    problems.push(`"tools" must be a list of text.`)
  }
  if (!value.steps || typeof value.steps !== "object" || Array.isArray(value.steps)) {
    problems.push(`The procedure needs "steps".`)
    return {ok: false, problems}
  }

  const rawSteps = value.steps as Record<string, unknown>
  const steps: Record<string, Step> = {}
  for (const id of Object.keys(rawSteps)) {
    const step = checkStep(id, rawSteps[id], problems)
    if (step) steps[id] = step
  }
  const has = (id: string) => Object.prototype.hasOwnProperty.call(rawSteps, id)
  if (isText(value.start) && !has(value.start)) problems.push(`"start" names step "${value.start}", which does not exist.`)
  for (const [id, step] of Object.entries(steps)) {
    for (const link of linksOf(step)) {
      if (isText(link) && !has(link)) problems.push(`Step "${id}" leads to "${link}", which does not exist.`)
    }
  }
  if (problems.length > 0) return {ok: false, problems}

  // Every step should be reachable, and every reachable step should be able to finish.
  const reached = new Set<string>()
  const queue = [value.start as string]
  while (queue.length > 0) {
    const id = queue.pop()!
    if (reached.has(id)) continue
    reached.add(id)
    queue.push(...linksOf(steps[id]!))
  }
  const finishes = new Set(Object.keys(steps).filter((id) => linksOf(steps[id]!).length === 0))
  for (let grew = true; grew; ) {
    grew = false
    for (const [id, step] of Object.entries(steps)) {
      if (!finishes.has(id) && linksOf(step).some((link) => finishes.has(link))) {
        finishes.add(id)
        grew = true
      }
    }
  }
  for (const id of Object.keys(steps)) {
    if (!reached.has(id)) problems.push(`Nothing leads to step "${id}".`)
    else if (!finishes.has(id)) problems.push(`Step "${id}" never reaches a fix or a call for help.`)
  }
  if (problems.length > 0) return {ok: false, problems}

  return {
    ok: true,
    procedure: {
      id: value.id as string,
      title: value.title as string,
      equipment: value.equipment as string,
      source: value.source as string,
      warnings: value.warnings as string[],
      ...(value.tools ? {tools: value.tools as string[]} : {}),
      ...(value.example === true ? {example: true} : {}),
      start: value.start as string,
      steps,
    },
  }
}
