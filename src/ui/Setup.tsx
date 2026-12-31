import {useState} from "react"
import {MiniappHeader} from "@mentra/miniapp/ui"
import type {AppState} from "../shared/channels"
import {GlassesLine} from "./Home"
import {Icon} from "./icons"
import type {Route} from "./App"

export function Setup({state, id, go}: {state: AppState; id: string; go: (route: Route) => void}) {
  const procedure = state.procedures.find((item) => item.id === id)
  const [bumper, setBumper] = useState("")
  const [serial, setSerial] = useState("")
  const [problem, setProblem] = useState("")
  const [removing, setRemoving] = useState(false)
  const busy = state.job !== null && state.job.phase !== "done"

  if (!procedure) {
    return (
      <>
        <MiniappHeader title="Procedure" onBack={() => history.back()} />
        <main className="page"><p>This procedure is no longer on this phone.</p></main>
      </>
    )
  }

  const start = async () => {
    const result = await mentra.request("start-job", {procedureId: id, bumper, serial})
    if (!result.ok) return setProblem(result.message)
    // By way of home, so Back from the job goes to the job list and not to this form.
    go("home")
    go("job")
  }
  const scan = async () => {
    setProblem("")
    try {
      const {text} = await mentra.request("scan", {})
      if (text) setSerial(text)
    } catch {
      setProblem("The scanner did not open. Type the number instead.")
    }
  }
  const remove = async () => {
    if (!removing) return setRemoving(true)
    const result = await mentra.request("remove-procedure", {id})
    if (result.ok) history.back()
    else setProblem(result.message)
  }

  return (
    <>
      <MiniappHeader title="New job" onBack={() => history.back()} />
      <main className="page">
        <h1>{procedure.title}</h1>
        <p>{procedure.equipment}</p>
        <p className={procedure.example ? "caution" : "muted"}>
          {procedure.example && <Icon name="warning" size={22} />}
          <span>{procedure.example ? "This is an example, not from a technical manual. Follow the manual for real work." : `Steps from: ${procedure.source}`}</span>
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void start()
          }}>
          <label htmlFor="bumper">Bumper number <small>(optional)</small></label>
          <input id="bumper" value={bumper} maxLength={40} autoComplete="off" autoCapitalize="characters" onChange={(event) => setBumper(event.target.value)} />
          <label htmlFor="serial">Serial number <small>(optional)</small></label>
          <div className="pair">
            <input id="serial" value={serial} maxLength={40} autoComplete="off" autoCapitalize="characters" onChange={(event) => setSerial(event.target.value)} />
            <button type="button" className="plain" onClick={() => void scan()}>
              <Icon name="scan" size={22} /> Scan
            </button>
          </div>
          <GlassesLine state={state} />
          {problem && <p className="problem" role="alert">{problem}</p>}
          <button type="submit" className="main" disabled={busy}>Start job</button>
          {busy && <p className="muted">Another job is open. Finish or end it first.</p>}
        </form>
        {procedure.imported && (
          <button type="button" className="plain wide" onClick={() => void remove()}>
            {removing ? "Tap again to remove it from this phone" : "Remove this procedure"}
          </button>
        )}
      </main>
    </>
  )
}
