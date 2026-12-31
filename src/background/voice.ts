/**
 * Turns what was heard into a command. It is strict on purpose: a shop is full of other talk, so anything that isn't
 * clearly a command is left alone. No network and no AI, so the same words always do the same thing.
 */

import type {Phase, Step, Tier} from "../shared/types"

export type Intent =
  | {type: "yes"}
  | {type: "no"}
  | {type: "unsure"}
  | {type: "ready"}
  | {type: "next"}
  | {type: "repeat"}
  | {type: "back"}
  | {type: "warnings"}
  | {type: "status"}
  | {type: "photo"}
  | {type: "note"; text: string}
  | {type: "reading"; value: number}
  | {type: "call"; tier?: Tier}
  | {type: "pause"}
  | {type: "resume"}
  | {type: "end"}

export interface Listening {
  phase: Phase
  paused: boolean
  step?: Step
}

/** Longest thing taken as a command. A note can be any length. */
const MAX_COMMAND_WORDS = 8
const MAX_ANSWER_WORDS = 6

const ONES: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, tree: 3, four: 4, fower: 4, five: 5, fife: 5,
  six: 6, seven: 7, eight: 8, nine: 9, niner: 9,
}
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19,
}
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}

/** 0 to 99 in words, or null. */
function underHundred(words: string[]): number | null {
  if (words.length === 1) {
    const word = words[0]!
    return ONES[word] ?? TEENS[word] ?? TENS[word] ?? null
  }
  if (words.length === 2) {
    const tens = TENS[words[0]!]
    const ones = ONES[words[1]!]
    if (tens !== undefined && ones !== undefined && ones > 0) return tens + ones
  }
  return null
}

function wholeNumber(words: string[]): number | null {
  if (words.length === 0) return null
  // "two four": digits read out one at a time.
  if (words.length > 1 && words.every((word) => ONES[word] !== undefined)) {
    return Number(words.map((word) => ONES[word]).join(""))
  }
  const plain = words.filter((word) => word !== "and")
  const thousand = plain.indexOf("thousand")
  if (thousand >= 0) {
    const head = wholeNumber(plain.slice(0, thousand))
    const rest = plain.slice(thousand + 1)
    const tail = rest.length === 0 ? 0 : wholeNumber(rest)
    return head === null || tail === null ? null : head * 1000 + tail
  }
  const hundred = plain.indexOf("hundred")
  if (hundred >= 0) {
    const headWords = plain.slice(0, hundred)
    const head = headWords.length === 0 || (headWords.length === 1 && headWords[0] === "a") ? 1 : underHundred(headWords)
    const rest = plain.slice(hundred + 1)
    const tail = rest.length === 0 ? 0 : underHundred(rest)
    return head === null || tail === null ? null : head * 100 + tail
  }
  const small = underHundred(plain)
  if (small !== null) return small
  // "one twenty", "four eighty": how people say line voltage.
  const first = ONES[plain[0]!]
  const rest = underHundred(plain.slice(1))
  if (first !== undefined && first > 0 && rest !== null && rest >= 10) return first * 100 + rest
  return null
}

/** "24.5", "twenty four point five", "two four point five", "one twenty", "twelve and a half", "minus three". */
export function spokenNumber(input: string): number | null {
  let text = input.trim().toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1")
  let sign = 1
  const minus = text.match(/^(?:minus|negative|-)\s*/)
  if (minus) {
    sign = -1
    text = text.slice(minus[0].length)
  }
  if (/^\d+(\.\d+)?$|^\.\d+$/.test(text)) return sign * Number(text)
  let words = text.split(/[\s-]+/).filter(Boolean)
  let half = 0
  if (words.slice(-3).join(" ") === "and a half") {
    half = 0.5
    words = words.slice(0, -3)
  }
  const point = words.indexOf("point")
  const head = point >= 0 ? words.slice(0, point) : words
  const digits = (word: string) => (/^\d+$/.test(word) ? word : ONES[word] !== undefined ? String(ONES[word]) : null)
  const whole =
    head.length === 0
      ? point >= 0
        ? 0
        : null
      : head.length === 1 && /^\d+$/.test(head[0]!)
        ? Number(head[0])
        : wholeNumber(head)
  if (whole === null) return null
  if (point < 0) return sign * (whole + half)
  const tail = words.slice(point + 1)
  // "point five", "point two five", "point twenty five"
  const spelled = tail.map(digits)
  const fraction =
    tail.length > 0 && spelled.every((digit) => digit !== null)
      ? spelled.join("")
      : underHundred(tail) !== null
        ? String(underHundred(tail))
        : null
  if (fraction === null || half) return null
  return sign * Number(`${whole}.${fraction}`)
}

const UNIT =
  /\s*(?:millivolts?|kilovolts?|volts?|vdc|vac|v|dc|ac|d c|a c|milliamps?|amps?|amperes?|ohms?|kilohms?|hertz|hz|psi|p s i|pounds|degrees?|fahrenheit|celsius|percent|%|rpm|r p m|watts?|inches|foot pounds)+$/
const LEAD =
  /^(?:(?:the )?(?:reading|voltage|meter|measurement|it)(?:'s| is| says| reads| shows)?|that's|that is|i'm (?:reading|getting|seeing)|i (?:read|got|get|have|see)|looks like|about|around)\s+/

export function readingIn(clean: string): number | null {
  let text = clean
  for (let i = 0; i < 3; i++) text = text.replace(LEAD, "")
  for (let i = 0; i < 3; i++) text = text.replace(UNIT, "")
  return text ? spokenNumber(text) : null
}

/** Small letters, no punctuation but the point inside a number, no filler words around the edges. */
export function clean(heard: string): string {
  let text = heard
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/[!?;:"()\u201c\u201d]/g, " ")
    .replace(/,/g, " ")
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  text = text.replace(/^(?:(?:um+|uh+|okay|ok|alright|all right|hey|so|well|please)\s+)+/, "")
  text = text.replace(/(?:\s+(?:please|thanks|thank you|chief|sir|now))+$/, "")
  return text
}

const YES = /^(?:yes|yeah|yep|yup|yea|affirmative|correct|that's right|that's correct|that is correct|roger|sure|it is|it does|it did|they are|they do|they did|i do|i can)\b/
const NO = /^(?:no|nope|nah|negative|not|it isn't|it's not|it is not|it doesn't|it does not|it didn't|it did not|it won't|they aren't|they're not|they are not|they don't|they do not|they didn't|i don't|i can't|incorrect|wrong|that's wrong)\b/
/**
 * What may follow a yes or a no. "Yes it is" and "no sergeant" are answers. "Yes I'm coming" and "no way he did that"
 * are somebody talking to somebody else.
 */
const ANSWER_TAIL =
  /^(?:\s+(?:sir|ma'am|sergeant))?$|^\s+(?:it|they|that|there|the|still|not|nothing|none|(?:i|we) (?:do|don't|can|can't|did|didn't|hear|see|have))\b.{0,30}$/
const UNSURE = /\b(?:not sure|don't know|do not know|can't tell|cannot tell|no idea|maybe)\b/

function answers(text: string, matched: string): boolean {
  const tail = text.slice(matched.length)
  // "It isn't pulled out": the whole sentence is the answer.
  if (/^(?:it|they|i)\b/.test(matched)) return tail.trim().split(" ").length <= 3
  return ANSWER_TAIL.test(tail)
}

function tierIn(text: string): Tier | undefined {
  if (/\b(?:fsr|f s r|field service|service rep)\b/.test(text)) return "fsr"
  if (/\b(?:lar|l a r|logistics)\b/.test(text)) return "lar"
  if (/\b(?:shop|warrant|chief)\b/.test(text)) return "shop"
  return undefined
}

/** True when a yes or a no is an answer to what was just asked. */
function wantsAnswer({phase, step}: Listening): boolean {
  if (phase === "confirm" || phase === "verify") return true
  return phase === "step" && (step?.kind === "question" || step?.kind === "escalate")
}

export function understand(heard: string, now: Listening): Intent | null {
  // A note keeps the speaker's own words, capitals and all.
  const note = heard
    .trim()
    .match(/^(?:(?:okay|ok|um+|uh+|hey)[,\s]+)?(?:(?:add|make|take|log)\s+)?(?:a\s+)?note\b[\s,:.]*(?:that\s+)?([\s\S]*)$/i)
  if (note && !now.paused) return {type: "note", text: note[1]!.trim()}

  const text = clean(heard)
  if (!text) return null
  const words = text.split(" ").length

  if (now.paused) return /^(?:resume|continue|start again|resume (?:the )?job|i'm back)$/.test(text) ? {type: "resume"} : null
  if (words > MAX_COMMAND_WORDS) return null

  if (
    /^(?:call|get|contact|phone|ring)\s+(?:me\s+)?(?:an?\s+|the\s+|my\s+)?(?:expert|help|support|backup|shop|warrant|chief|fsr|f s r|field service|service rep|lar|l a r|logistics)\b/.test(text) ||
    /^(?:i need|need)\s+(?:some\s+|an?\s+)?(?:help|expert|backup|support)$/.test(text)
  ) {
    return {type: "call", tier: tierIn(text)}
  }
  if (
    /^(?:photo|picture|take (?:a |another |the )?(?:photo|picture|pic|shot)|(?:snap|grab|get) (?:a |another )(?:photo|picture|pic|shot))$/.test(text)
  ) {
    return {type: "photo"}
  }
  if (/^(?:pause|pause (?:the )?job|hold on|stand by|standby|stop listening)$/.test(text)) return {type: "pause"}
  if (/^(?:end|stop|quit|cancel|close) (?:the |this )?job$/.test(text)) return {type: "end"}
  if (/^(?:repeat|repeat (?:that|it|the step|the question|step)|say (?:that |it )?again|come again|again|one more time|what was that)$/.test(text)) {
    return {type: "repeat"}
  }
  if (/^(?:back|go back|back up|previous|previous step|last step|go back (?:a|one) step|back one step)$/.test(text)) return {type: "back"}
  if (/^(?:(?:repeat|read|say) (?:the )?)?(?:safety )?warnings?(?: again)?$/.test(text)) return {type: "warnings"}
  if (/^(?:status|where am i|where are we|what step(?: am i on)?|which step(?: am i on)?)$/.test(text)) return {type: "status"}

  if (now.phase === "step" && now.step?.kind === "measure") {
    const value = readingIn(text)
    if (value !== null) return {type: "reading", value}
  }

  if (wantsAnswer(now) && words <= MAX_ANSWER_WORDS) {
    if (UNSURE.test(text)) return {type: "unsure"}
    // No first: "it is not" also starts like a yes.
    const no = text.match(NO)
    if (no) {
      if (/\b(?:yes|yeah|yep|affirmative)\b/.test(text)) return {type: "unsure"}
      if (answers(text, no[0])) return {type: "no"}
    } else {
      const yes = text.match(YES)
      // "Yes, no, wait": both words in one breath is no answer.
      if (yes && /\b(?:no|nope|negative|not)\b/.test(text)) return {type: "unsure"}
      if (yes && answers(text, yes[0])) return {type: "yes"}
    }
  }

  if (now.phase === "warning" && /^(?:(?:i'm |i am |we're )?ready|understood|roger|copy|copy that|got it|good to go|all clear)$/.test(text)) {
    return {type: "ready"}
  }
  if (/^(?:next|next step|(?:it's |that's |all |i'm )?(?:done|complete|completed|finished)|continue|move on|go on|ready)$/.test(text)) {
    return {type: "next"}
  }
  return null
}
