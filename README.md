# Remote Maintainer

A hands-free troubleshooting app for smart glasses, built for MentraOS and made with Mentra Live in mind. The glasses read each step aloud. You answer by voice, by the glasses' button, or on the phone. Every step, reading, note and photo goes into a job record, and an expert can join on Teams and see what you see.

The three starter procedures (generator, vehicle, radio) are **examples**. They do not come from a technical manual. Replace them before you use this on real equipment.

## Put it on your phone

You need the Mentra App, version 3.5 or later.

**With GitHub Pages, no computer needed**

1. Make this repository public: Settings, General, Danger Zone, Change visibility.
2. Open Settings, Pages, and set Source to GitHub Actions.
3. Open Actions, Test and publish, and tap Run workflow.
4. When it finishes, open `https://jerjersnowbear-jpg.github.io/remote-maintainer/` on your phone and tap Install.

After that, every push to `main` updates the installed app.

The Mentra App only installs a miniapp whose package name matches its web address. If you host it anywhere else, change `packageName` in `miniapp.json` first. For `tools.example.com` it would be `com.example.remotemaintainer`.

**From your computer, for testing changes**

1. Install [Bun](https://bun.sh).
2. In this folder run `bun install`, then `bun dev`.
3. In the Mentra App open Settings, Miniapp Developer Settings, Scan Miniapp QR Code, and scan the code. The phone and the computer must be on the same Wi-Fi.

**Without glasses**: `bun run sim` builds `sim/dist/index.html`. Open it in any browser.

## What you can say

| Say | What it does |
| --- | --- |
| "Ready" | Accepts a warning. Nothing goes on until you do. |
| "Yes" or "no" | Answers the question |
| "Next" or "done" | Finishes a step |
| "24.5 volts" | Gives a reading. It is read back before it is used. |
| "Say again", "go back", "where am I" | Moves around |
| "Repeat the warnings" | Reads them again |
| "Take a photo" | Adds a photo to the record |
| "Note, cracked hose on the left side" | Adds a note in your own words |
| "Call an expert", "call the FSR", "call the LAR" | Asks first, then starts a call |
| "Pause" and "resume" | Stops and starts listening |
| "End job" | Asks first, then closes the job |

**Glasses button:** a short press moves on, or cuts the glasses off while they talk. A long press takes a photo. On a call, a short press mutes and a long press shows a photo.

## Your own procedures

In the app, open Settings and tap "Get a blank template" to share a JSON file to yourself. Edit it, then load it with "Load a procedure file". The app checks it first: every step must exist, be reachable, and lead to a fix or a call.

| Step kind | Needs |
| --- | --- |
| `action` | `say`, `next` |
| `question` | `say`, `yes`, `no` |
| `measure` | `say`, `unit`, `within`, and `min` with `below`, or `max` with `above`, or both |
| `fix` | `say` |
| `escalate` | `say`, `tier` (`shop`, `fsr` or `lar`) |

Any step can also have a `warning`, which must be accepted before the step is given, and a `detail`, which shows on the phone only.

## Where things go

- **Speech**: on the phone only, unless you allow Mentra's cloud in Settings. If the phone can't do it, the app says so. It never switches to the cloud on its own.
- **Jobs and photos**: on the phone, until you send a record or delete the job.
- **Expert calls**: through Microsoft Teams.

Nothing here has been through an Army security review. Do not use it with controlled information, on Army networks or in areas where cameras are not allowed until it has.

## Not tested yet

Everything is tested against the SDK's own fake glasses (`bun test`). These need real hardware:

1. **Teams calls.** They use `session.meeting`, which is in the SDK but not in Mentra's public guides. Mentra may limit who can use it. If a call is refused, the app says why and offers the Teams link and the job record instead.
2. **Hearing in a loud shop**, and whether the glasses pick up their own voice.
3. **The button.** Check that a press does not also set off the glasses' built-in photo action.

## The code

- `src/background/` runs all the time: `controller.ts` (the job), `voice.ts` (words to commands), `talker.ts` (speech), `caller.ts` (Teams), `record.ts` (the job record)
- `src/ui/` is the phone screens
- `src/shared/` is the procedures, their checker and the messages between the two
- `sim/` is the simulator, `test/` the tests
