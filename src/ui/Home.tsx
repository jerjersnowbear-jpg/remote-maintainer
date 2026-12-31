import {MiniappHeader} from "@mentra/miniapp/ui"
import type {AppState} from "../shared/channels"
import {dateTime, OUTCOME_TEXT} from "../shared/format"
import {Icon} from "./icons"
import type {Route} from "./App"

export function GlassesLine({state}: {state: AppState}) {
  const {connected, model, battery, charging} = state.glasses
  return (
    <p className="line">
      <Icon name="glasses" size={22} />
      {connected ? (
        <span>
          {model || "Glasses"} connected
          {battery !== null && `, ${Math.round(battery)}%${charging ? " and charging" : ""}`}
        </span>
      ) : (
        <span>No glasses connected. You can run a job from the phone.</span>
      )}
    </p>
  )
}

export function Home({state, go}: {state: AppState; go: (route: Route) => void}) {
  const {job, step} = state
  const open = job && job.phase !== "done"
  const past = state.jobs.filter(({id}) => !(open && id === job.id))
  return (
    <>
      <MiniappHeader
        title="Remote Maintainer"
        right={
          <button type="button" className="bare" aria-label="Settings" onClick={() => go("settings")}>
            <Icon name="gear" />
          </button>
        }
      />
      <main className="page">
        <GlassesLine state={state} />

        {open && (
          <button type="button" className="field do resume" onClick={() => go("job")}>
            <span className="label">{job.paused ? "Paused" : "Job open"}</span>
            <strong>{job.title}</strong>
            <span>
              {[job.bumper, step?.label].filter(Boolean).join(", ")}
              <Icon name="chevron" />
            </span>
          </button>
        )}

        <h2>{open ? "Procedures" : "Start a job"}</h2>
        <ul className="rows">
          {state.procedures.map((procedure) => (
            <li key={procedure.id}>
              <button type="button" onClick={() => go(`setup:${procedure.id}`)}>
                <span>
                  <strong>{procedure.title}</strong>
                  <small>{procedure.equipment}</small>
                  {procedure.example && <small className="tag">Example, not from a manual</small>}
                </span>
                <Icon name="chevron" size={20} />
              </button>
            </li>
          ))}
        </ul>

        <h2>Past jobs</h2>
        {past.length === 0 ? (
          <p className="muted">Finished jobs show up here, ready to send.</p>
        ) : (
          <ul className="rows">
            {past.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => go(`record:${item.id}`)}>
                  <span>
                    <strong>{item.bumper ? `${item.title}, ${item.bumper}` : item.title}</strong>
                    <small>
                      {dateTime(item.startedAt)}
                      {item.photos > 0 && `, ${item.photos} photo${item.photos === 1 ? "" : "s"}`}
                    </small>
                    <small>{item.outcome ? OUTCOME_TEXT[item.outcome] : "Not finished"}</small>
                  </span>
                  <Icon name="chevron" size={20} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  )
}
