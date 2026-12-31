import {describe, expect, test} from "bun:test"
import {EXAMPLES} from "../src/shared/procedures"
import {checkProcedure, linksOf} from "../src/shared/validate"
import {isGovernmentLink, teamsLinkProblem} from "../src/shared/links"

describe("starter procedures", () => {
  for (const procedure of EXAMPLES) {
    test(`${procedure.id} is sound`, () => expect(checkProcedure(procedure)).toMatchObject({ok: true}))
    test(`${procedure.id} says it is an example`, () => {
      expect(procedure.example).toBe(true)
      expect(procedure.source).toContain("Example")
    })
  }
})

describe("checking a file", () => {
  const good = () => JSON.parse(JSON.stringify(EXAMPLES[0])) as any
  const problems = (change: (value: any) => void) => {
    const value = good()
    change(value)
    const checked = checkProcedure(value)
    return checked.ok ? [] : checked.problems
  }
  test("finds a link to nowhere", () => expect(problems((v) => (v.steps.stop.yes = "nope")).join()).toContain('leads to "nope"'))
  test("finds a bad start", () => expect(problems((v) => (v.start = "nope")).join()).toContain('"start" names'))
  test("finds a step nothing leads to", () => expect(problems((v) => (v.steps.extra = {kind: "fix", say: "Hi."})).join()).toContain("Nothing leads"))
  test("finds a loop with no way out", () =>
    expect(
      problems((v) => {
        v.start = "a"
        v.steps = {a: {kind: "action", say: "A", next: "b"}, b: {kind: "action", say: "B", next: "a"}}
      }).join(),
    ).toContain("never reaches"))
  test("needs somewhere to go below min", () => expect(problems((v) => delete v.steps.battery.below).join()).toContain('needs "below"'))
  test("refuses min over max", () => expect(problems((v) => (v.steps.battery.min = 40)).join()).toContain('"min" must be less'))
  test("refuses things that aren't procedures", () => {
    for (const junk of [null, [], "hi", 4, {}]) expect(checkProcedure(junk).ok).toBe(false)
  })
  test("is not fooled by built-in names", () => expect(problems((v) => (v.steps.stop.yes = "constructor")).join()).toContain("does not exist"))
  test("knows where steps lead", () => expect(linksOf(EXAMPLES[0]!.steps.battery!)).toEqual(["cables", "battery-low", "battery-high"]))
})

describe("Teams links", () => {
  test("takes real ones", () => {
    for (const link of ["", "https://teams.microsoft.com/l/meetup-join/19%3a", "https://teams.live.com/meet/9400", "https://dod.teams.microsoft.us/l/meetup-join/19"])
      expect(teamsLinkProblem(link)).toBeNull()
  })
  test("refuses others", () => {
    for (const link of ["teams", "http://teams.microsoft.com/l/x", "https://teams.microsoft.com.evil.com/l/x", "https://zoom.us/j/1", "https://teams.microsoft.com/"])
      expect(teamsLinkProblem(link)).not.toBeNull()
  })
  test("spots government Teams", () => {
    expect(isGovernmentLink("https://dod.teams.microsoft.us/l/x")).toBe(true)
    expect(isGovernmentLink("https://teams.microsoft.com/l/x")).toBe(false)
  })
})
