import {useEffect, useState} from "react"
import {MiniappHeader} from "@mentra/miniapp/ui"
import type {AppState, JobRecord} from "../shared/channels"
import {dateTime, OUTCOME_TEXT} from "../shared/format"
import {Log} from "./JobScreen"
import {Icon} from "./icons"

export function ShareButton({id, label}: {id: string; label: string}) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState("")
  const share = async () => {
    setBusy(true)
    setProblem("")
    try {
      const result = await mentra.request("share-job", {id})
      if (!result.ok) setProblem(result.message)
    } catch {
      setProblem("The record could not be made. Try again.")
    }
    setBusy(false)
  }
  return (
    <>
      <button type="button" className="main" disabled={busy} onClick={() => void share()}>
        <Icon name="share" size={22} /> {busy ? "Making the record" : label}
      </button>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </>
  )
}

export function Record({state, id}: {state: AppState; id: string}) {
  const [record, setRecord] = useState<JobRecord | null | undefined>(undefined)
  const [deleting, setDeleting] = useState(false)
  const [problem, setProblem] = useState("")
  const known = state.jobs.some((job) => job.id === id)

  useEffect(() => {
    let current = true
    mentra.request("job", {id}).then(
      (value) => current && setRecord(value),
      () => current && setRecord(null),
    )
    return () => {
      current = false
    }
  }, [id])

  const remove = async () => {
    if (!deleting) return setDeleting(true)
    const result = await mentra.request("delete-job", {id})
    if (result.ok) history.back()
    else setProblem(result.message)
  }

  return (
    <>
      <MiniappHeader title="Job record" onBack={() => history.back()} />
      {record === null || (!known && record === undefined) ? (
        <main className="page"><p>This job is no longer on this phone.</p></main>
      ) : record ? (
        <>
          <main className="page">
            <h1>{record.job.title}</h1>
            <dl>
              <dt>Result</dt><dd>{record.job.outcome ? OUTCOME_TEXT[record.job.outcome] : "Not finished"}</dd>
              <dt>Bumper number</dt><dd>{record.job.bumper || "Not given"}</dd>
              <dt>Serial number</dt><dd>{record.job.serial || "Not given"}</dd>
              <dt>Started</dt><dd>{dateTime(record.job.startedAt)}</dd>
              <dt>Steps from</dt><dd>{record.job.source}</dd>
            </dl>
            <ShareButton id={id} label="Send the job record" />
            <button type="button" className="plain wide" onClick={() => void remove()}>
              {deleting ? "Tap again to delete the job and its photos" : "Delete from this phone"}
            </button>
            {problem && <p className="problem" role="alert">{problem}</p>}
          </main>
          <Log job={record.job} photos={record.photos} />
        </>
      ) : null}
    </>
  )
}
