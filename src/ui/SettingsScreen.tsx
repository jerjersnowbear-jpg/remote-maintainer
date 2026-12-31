import {useState} from "react"
import {MiniappHeader} from "@mentra/miniapp/ui"
import type {AppState} from "../shared/channels"
import {isGovernmentLink, teamsLinkProblem} from "../shared/links"
import {TIER_NAME, type Contact, type Settings, type Tier} from "../shared/types"

const TIERS: Tier[] = ["shop", "fsr", "lar"]

export function SettingsScreen({state}: {state: AppState}) {
  const [draft, setDraft] = useState<Settings>(state.settings)
  const [saved, setSaved] = useState(false)
  const [problem, setProblem] = useState("")

  const change = (next: Settings) => {
    setDraft(next)
    setSaved(false)
    setProblem("")
  }
  const contact = (tier: Tier, value: Partial<Contact>) =>
    change({...draft, contacts: {...draft.contacts, [tier]: {...draft.contacts[tier], ...value}}})
  const save = async () => {
    const result = await mentra.request("save-settings", draft)
    if (result.ok) setSaved(true)
    else setProblem(result.message)
  }

  return (
    <>
      <MiniappHeader title="Settings" onBack={() => history.back()} />
      <main className="page">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}>
          <fieldset>
            <legend>Where speech is handled</legend>
            <label className="choice">
              <input type="radio" name="speech" checked={draft.speech === "phone"} onChange={() => change({...draft, speech: "phone"})} />
              <span>
                <strong>On this phone only</strong>
                <small>What you say to the app is not sent anywhere. The phone downloads a speech model the first time, then works with no signal.</small>
              </span>
            </label>
            <label className="choice">
              <input type="radio" name="speech" checked={draft.speech === "cloud"} onChange={() => change({...draft, speech: "cloud"})} />
              <span>
                <strong>Allow Mentra's cloud</strong>
                <small>May hear better in a loud shop. Your speech goes to Mentra's servers.</small>
              </span>
            </label>
          </fieldset>

          <h2>Expert calls</h2>
          <p className="muted">Save a standing Teams meeting link for each person. Then "call an expert" works with no hands. The video goes through Microsoft Teams.</p>
          <label htmlFor="call-name">Your name on calls</label>
          <input id="call-name" value={draft.callName} maxLength={40} autoComplete="off" onChange={(event) => change({...draft, callName: event.target.value})} />
          {TIERS.map((tier) => {
            const {name, link} = draft.contacts[tier]
            const wrong = teamsLinkProblem(link)
            return (
              <fieldset key={tier}>
                <legend>{TIER_NAME[tier]}</legend>
                <label htmlFor={`${tier}-name`}>Name</label>
                <input id={`${tier}-name`} value={name} maxLength={40} autoComplete="off" onChange={(event) => contact(tier, {name: event.target.value})} />
                <label htmlFor={`${tier}-link`}>Teams meeting link</label>
                <input id={`${tier}-link`} inputMode="url" autoCapitalize="none" autoCorrect="off" value={link} autoComplete="off" onChange={(event) => contact(tier, {link: event.target.value})} />
                {wrong && <p className="problem">{wrong}</p>}
                {isGovernmentLink(link) && <p className="muted">Government Teams may refuse guests from outside. Test this link before you count on it.</p>}
              </fieldset>
            )
          })}
          {problem && <p className="problem" role="alert">{problem}</p>}
          <button type="submit" className="main">{saved ? "Saved" : "Save settings"}</button>
        </form>
        <Procedures />
      </main>
    </>
  )
}

function Procedures() {
  const [message, setMessage] = useState<string[]>([])
  const load = async () => {
    setMessage([])
    try {
      const result = await mentra.request("import-procedure", {})
      if (result.ok) setMessage([`Loaded: ${result.title}`])
      else if ("problems" in result) {
        const {problems} = result
        setMessage(problems.length > 6 ? [...problems.slice(0, 6), `And ${problems.length - 6} more.`] : problems)
      }
    } catch {
      setMessage(["The file picker did not open. Try again."])
    }
  }
  const template = async () => {
    try {
      const result = await mentra.request("share-template", {})
      if (!result.ok) setMessage([result.message])
    } catch {
      setMessage(["The template could not be shared. Try again."])
    }
  }
  return (
    <section>
      <h2>Procedures</h2>
      <p className="muted">Load your own from a file. It is checked before it is used, so a step can't lead nowhere.</p>
      <button type="button" className="plain wide" onClick={() => void load()}>Load a procedure file</button>
      <button type="button" className="plain wide" onClick={() => void template()}>Get a blank template</button>
      {message.length > 0 && <ul className="messages" role="status">{message.map((line) => <li key={line}>{line}</li>)}</ul>}
    </section>
  )
}
