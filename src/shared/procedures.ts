/**
 * The starter procedures. They are general examples that show how a procedure is built. They do not come from a
 * technical manual and are not a substitute for one. Replace them with steps from the manual for the equipment.
 */

import type {Procedure} from "./types"

const EXAMPLE = "Example only, not from a technical manual"

const generator: Procedure = {
  id: "generator-no-start",
  title: "Generator will not start",
  equipment: "Diesel generator set, 24 volt start system",
  source: EXAMPLE,
  example: true,
  warnings: [
    "Keep hands, tools and loose clothing clear of the fan and belts.",
    "Exhaust has carbon monoxide. Run the set outdoors only.",
    "Do not open the output box or touch the load terminals.",
  ],
  tools: ["Multimeter", "Battery brush", "Wrench set"],
  start: "stop",
  steps: {
    "stop": {
      kind: "question",
      say: "Look at the emergency stop. Is it pulled out?",
      detail: "A pushed-in emergency stop blocks the starter on most sets.",
      yes: "panel",
      no: "stop-out",
    },
    "stop-out": {
      kind: "action",
      say: "Pull or twist the emergency stop until it pops out. Then clear any fault light.",
      next: "stop-try",
    },
    "stop-try": {
      kind: "question",
      say: "Try to start the set. Does it start?",
      yes: "fixed",
      no: "panel",
    },
    "panel": {
      kind: "question",
      say: "Turn the master switch on. Do the panel lights come on?",
      yes: "fuel",
      no: "battery",
    },
    "battery": {
      kind: "measure",
      say: "Set the meter to DC volts and measure across the battery posts. What is the voltage?",
      detail: "Expect 24 to 29 volts on a 24 volt system.",
      unit: "volts",
      min: 24,
      max: 29,
      within: "cables",
      below: "battery-low",
      above: "battery-high",
    },
    "battery-low": {
      kind: "action",
      say: "The batteries are low. Charge them, or swap in a set you know is good.",
      warning: "Batteries give off explosive gas. Wear eye protection and keep sparks away.",
      next: "battery-try",
    },
    "battery-try": {
      kind: "question",
      say: "Try to start the set. Does it start?",
      yes: "fixed",
      no: "cables",
    },
    "cables": {
      kind: "question",
      say: "Follow both battery cables. Are the ends clean and tight?",
      yes: "call-shop",
      no: "cables-clean",
    },
    "cables-clean": {
      kind: "action",
      say: "Clean and tighten both cable ends. Then turn the master switch back on.",
      warning: "Turn the master switch off. Take the negative cable off first, and put it back last.",
      next: "cables-try",
    },
    "cables-try": {
      kind: "question",
      say: "Try to start the set. Does it start?",
      yes: "fixed",
      no: "call-shop",
    },
    "fuel": {
      kind: "question",
      say: "Check the fuel level. Is there more than a quarter tank?",
      yes: "crank",
      no: "fuel-add",
    },
    "fuel-add": {
      kind: "action",
      say: "Add fuel. Then prime the fuel system if the manual calls for it.",
      warning: "Let the set cool before you add fuel. Keep flames and sparks away.",
      next: "fuel-try",
    },
    "fuel-try": {
      kind: "question",
      say: "Try to start the set. Does it start?",
      yes: "fixed",
      no: "crank",
    },
    "crank": {
      kind: "question",
      say: "Press start and listen. Does the engine turn over?",
      yes: "call-fsr",
      no: "battery",
    },
    "fixed": {
      kind: "fix",
      say: "Let it run for five minutes and watch the gauges.",
    },
    "battery-high": {
      kind: "escalate",
      say: "That voltage is too high. Stop here.",
      detail: "High voltage at the batteries points to the charging system.",
      tier: "shop",
    },
    "call-shop": {
      kind: "escalate",
      say: "The simple checks are done and it still will not start.",
      detail: "Next suspects are the starter, the start relay and the wiring between them.",
      tier: "shop",
    },
    "call-fsr": {
      kind: "escalate",
      say: "The engine turns over but will not run.",
      detail: "Next suspects are fuel delivery, the shutoff solenoid and the engine controller.",
      tier: "fsr",
    },
  },
}

const vehicle: Procedure = {
  id: "vehicle-no-crank",
  title: "Vehicle will not crank",
  equipment: "Wheeled vehicle, 24 volt start system",
  source: EXAMPLE,
  example: true,
  warnings: [
    "Chock the wheels and set the parking brake.",
    "Take off rings and watches before you work near the batteries.",
  ],
  tools: ["Multimeter", "Wheel chocks", "Wrench set"],
  start: "neutral",
  steps: {
    "neutral": {
      kind: "question",
      say: "Is the shifter in neutral?",
      yes: "lights",
      no: "neutral-set",
    },
    "neutral-set": {
      kind: "action",
      say: "Put the shifter in neutral and hold the brake.",
      next: "neutral-try",
    },
    "neutral-try": {
      kind: "question",
      say: "Turn the start switch. Does the engine crank?",
      yes: "fixed",
      no: "lights",
    },
    "lights": {
      kind: "question",
      say: "Turn on the headlights, then hold the start switch. Do the lights go very dim or go out?",
      detail: "A big drop means weak batteries or a bad connection.",
      yes: "battery",
      no: "click",
    },
    "battery": {
      kind: "measure",
      say: "Turn everything off. Measure across the battery set. What is the voltage?",
      detail: "Expect 24 to 29 volts on a 24 volt system.",
      unit: "volts",
      min: 24,
      max: 29,
      within: "posts",
      below: "battery-low",
      above: "battery-high",
    },
    "battery-low": {
      kind: "action",
      say: "The batteries are low. Charge them, or slave the vehicle from a running one.",
      warning: "Batteries give off explosive gas. Wear eye protection and match the slave cable polarity.",
      next: "battery-try",
    },
    "battery-try": {
      kind: "question",
      say: "Turn the start switch. Does the engine crank?",
      yes: "fixed",
      no: "posts",
    },
    "posts": {
      kind: "question",
      say: "Look at the battery posts and the ground strap. Are they clean and tight?",
      yes: "call-shop",
      no: "posts-clean",
    },
    "posts-clean": {
      kind: "action",
      say: "Clean and tighten the posts and the ground strap.",
      warning: "Take the negative cable off first, and put it back last.",
      next: "posts-try",
    },
    "posts-try": {
      kind: "question",
      say: "Turn the start switch. Does the engine crank?",
      yes: "fixed",
      no: "call-shop",
    },
    "click": {
      kind: "question",
      say: "Hold the start switch and listen at the starter. Do you hear a click?",
      yes: "call-shop",
      no: "call-switch",
    },
    "fixed": {
      kind: "fix",
      say: "Let it run and check that the voltmeter settles in the green.",
    },
    "battery-high": {
      kind: "escalate",
      say: "That voltage is too high. Stop here.",
      tier: "shop",
    },
    "call-shop": {
      kind: "escalate",
      say: "The batteries and cables are ruled out.",
      detail: "Next suspects are the starter motor and its solenoid.",
      tier: "shop",
    },
    "call-switch": {
      kind: "escalate",
      say: "The starter is not getting a signal.",
      detail: "Next suspects are the start switch, the neutral safety switch and the start relay.",
      tier: "shop",
    },
  },
}

const radio: Procedure = {
  id: "radio-no-transmit",
  title: "Radio will not transmit",
  equipment: "Handheld or manpack radio",
  source: EXAMPLE,
  example: true,
  warnings: [
    "Never key the radio without an antenna or a dummy load.",
    "Keep your face and eyes clear of the antenna when you key it.",
  ],
  tools: ["Known good battery", "Known good handset", "Known good antenna"],
  start: "receive",
  steps: {
    "receive": {
      kind: "question",
      say: "Turn the radio on. Can you hear other stations?",
      yes: "battery",
      no: "channel",
    },
    "channel": {
      kind: "question",
      say: "Compare the channel and the time with a radio that works. Do they match?",
      yes: "antenna",
      no: "channel-set",
    },
    "channel-set": {
      kind: "action",
      say: "Set the channel and the time to match the working radio.",
      next: "channel-try",
    },
    "channel-try": {
      kind: "question",
      say: "Do a radio check. Do they hear you?",
      yes: "fixed",
      no: "antenna",
    },
    "battery": {
      kind: "question",
      say: "Look at the battery level. Is it above half?",
      detail: "Many radios will receive on a weak battery but drop out when they transmit.",
      yes: "antenna",
      no: "battery-swap",
    },
    "battery-swap": {
      kind: "action",
      say: "Turn the radio off. Put in a battery you know is good, then turn it on.",
      next: "battery-try",
    },
    "battery-try": {
      kind: "question",
      say: "Do a radio check. Do they hear you?",
      yes: "fixed",
      no: "antenna",
    },
    "antenna": {
      kind: "action",
      say: "Turn the radio off. Take the antenna off and look at the connector for dirt or bent pins. Then fit an antenna you know is good.",
      next: "antenna-try",
    },
    "antenna-try": {
      kind: "question",
      say: "Turn it on and do a radio check. Do they hear you?",
      yes: "fixed",
      no: "handset",
    },
    "handset": {
      kind: "action",
      say: "Swap in a handset you know is good.",
      next: "handset-try",
    },
    "handset-try": {
      kind: "question",
      say: "Do a radio check. Do they hear you?",
      yes: "fixed",
      no: "call-shop",
    },
    "fixed": {
      kind: "fix",
      say: "Tag the part you replaced so it does not go back in service.",
    },
    "call-shop": {
      kind: "escalate",
      say: "The battery, antenna and handset are ruled out.",
      detail: "Next step is a bench test of the transmitter.",
      tier: "shop",
    },
  },
}

export const EXAMPLES: Procedure[] = [generator, vehicle, radio]
