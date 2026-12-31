import {describe, expect, test} from "bun:test"
import {spokenNumber, understand, type Listening} from "../src/background/voice"
import type {Step} from "../src/shared/types"

const question: Step = {kind: "question", say: "Is it on?", yes: "a", no: "b"}
const action: Step = {kind: "action", say: "Do it.", next: "a"}
const measure: Step = {kind: "measure", say: "What is it?", unit: "volts", min: 24, below: "a", within: "b"}
const on = (step: Step, more: Partial<Listening> = {}): Listening => ({phase: "step", paused: false, step, ...more})
const type = (text: string, now: Listening) => understand(text, now)?.type ?? null

describe("yes and no", () => {
  for (const text of ["Yes.", "yeah", "Yep", "Affirmative.", "Okay, yes.", "Yes it is.", "It is.", "it does", "Yes, sir.", "Um, yes", "It is pulled out", "yes they are"])
    test(`"${text}" is a yes`, () => expect(type(text, on(question))).toBe("yes"))
  for (const text of ["No.", "Nope", "Negative.", "It's not.", "It is not.", "No, it isn't.", "It isn't pulled out", "It doesn\u2019t start.", "Not", "no it does not", "they are not"])
    test(`"${text}" is a no`, () => expect(type(text, on(question))).toBe("no"))
  for (const text of ["I'm not sure", "I don't know", "Yes, no, wait", "maybe"])
    test(`"${text}" is neither`, () => expect(type(text, on(question))).toBe("unsure"))
  for (const text of [
    "Yes I'm coming", "No way he did that", "Hey did you see the game last night", "Okay", "Right", "yesterday", "nobody", "north side",
    "No the other one goes over there by the truck", "Hand me that wrench", "Know what I mean",
  ])
    test(`"${text}" is shop talk`, () => expect(type(text, on(question))).toBeNull())
  test("a yes means nothing on a step that asks nothing", () => expect(type("yes", on(measure))).toBeNull())
})

describe("commands", () => {
  const cases: [string, string][] = [
    ["Next.", "next"], ["Done", "next"], ["Okay, next step please", "next"], ["It's done", "next"],
    ["Repeat that.", "repeat"], ["Say again", "repeat"], ["Go back", "back"], ["Take a photo.", "photo"], ["take a picture", "photo"],
    ["Pause", "pause"], ["End job", "end"], ["Repeat the warnings", "warnings"], ["Where am I?", "status"],
    ["Call an expert", "call"], ["Call the FSR", "call"], ["I need help", "call"], ["Get the warrant", "call"],
  ]
  for (const [text, want] of cases) test(`"${text}" is ${want}`, () => expect(type(text, on(action))).toBe(want as never))
  test("names the person to call", () => {
    expect(understand("Call the field service rep", on(action))).toEqual({type: "call", tier: "fsr"})
    expect(understand("Call the LAR", on(action))).toEqual({type: "call", tier: "lar"})
    expect(understand("Call an expert", on(action))).toEqual({type: "call", tier: undefined})
  })
  test("a note keeps its own words", () => {
    expect(understand("Note: Found a cracked hose, left side.", on(question))).toEqual({type: "note", text: "Found a cracked hose, left side."})
    expect(understand("Take a note that the clamp is missing", on(question))).toEqual({type: "note", text: "the clamp is missing"})
    expect(type("Notebook is in the truck", on(question))).toBeNull()
  })
  test("ready only counts on a warning", () => {
    expect(type("Ready", on(action, {phase: "warning"}))).toBe("ready")
    expect(type("Roger", on(action, {phase: "warning"}))).toBe("ready")
    expect(type("Okay", on(action, {phase: "warning"}))).toBeNull()
    expect(type("Yes", on(action, {phase: "warning"}))).toBeNull()
  })
  test("only resume works while paused", () => {
    expect(type("Next", on(action, {paused: true}))).toBeNull()
    expect(type("Note this", on(action, {paused: true}))).toBeNull()
    expect(type("Resume", on(action, {paused: true}))).toBe("resume")
  })
})

describe("numbers", () => {
  const cases: [string, number | null][] = [
    ["24.5", 24.5], ["twenty four point five", 24.5], ["twenty-four point five", 24.5], ["two four point five", 24.5], ["two four point five two", 24.52],
    ["one twenty", 120], ["four eighty", 480], ["one hundred and fifteen", 115], ["a hundred twenty", 120], ["1,200", 1200],
    ["two thousand four hundred", 2400], ["twelve and a half", 12.5], ["point five", 0.5], ["zero point eight", 0.8], ["zero", 0],
    ["minus three", -3], ["negative 12", -12], ["niner", 9], ["ten point twenty five", 10.25], ["24 point 5", 24.5],
    ["banana", null], ["", null], ["point", null], ["twenty four volts", null],
  ]
  for (const [text, want] of cases) test(`"${text}"`, () => expect(spokenNumber(text)).toBe(want))
  const heard: [string, number][] = [
    ["24.5 volts.", 24.5], ["It's 24.5 volts", 24.5], ["I'm getting twenty three point nine volts DC", 23.9], ["The voltage is 12 volts", 12],
    ["Reading 25.1", 25.1], ["Looks like about 24 volts", 24], ["28.4V", 28.4], ["Okay, twenty two volts.", 22],
  ]
  for (const [text, want] of heard) test(`heard "${text}"`, () => expect(understand(text, on(measure))).toEqual({type: "reading", value: want}))
  test("a number in other talk is not a reading", () => {
    expect(understand("I need 24 volts from you guys", on(measure))).toBeNull()
    expect(understand("give me two minutes", on(measure))).toBeNull()
  })
  test("a number on any other step is not a reading", () => expect(understand("24.5 volts", on(question))).toBeNull())
})
