import {useEffect, useRef, useState, type ReactNode} from "react"
import {MiniappHeader, useHistoryState, useSafeArea} from "@mentra/miniapp/ui"
import type {AppState} from "../shared/channels"
import {Home} from "./Home"
import {JobScreen} from "./JobScreen"
import {Record} from "./Record"
import {SettingsScreen} from "./SettingsScreen"
import {Setup} from "./Setup"

/** "home", "job", "settings", "setup:<procedure id>" or "record:<job id>". */
export type Route = string

export function App() {
  const {insets} = useSafeArea()
  const [state, setState] = useState<AppState | null>(null)
  const [route, setRoute] = useHistoryState<Route>("route", "home")
  const opened = useRef(false)

  useEffect(() => mentra.on("state", setState), [])

  // Opening the phone in the middle of a job goes straight to it.
  useEffect(() => {
    if (!state || opened.current) return
    opened.current = true
    if (state.job && state.job.phase !== "done" && route === "home") setRoute("job")
  }, [state, route, setRoute])

  const [name, id] = [route.split(":")[0]!, route.slice(route.indexOf(":") + 1)]
  // Braces on purpose: newer browsers return a promise from scrollTo, and React would try to call it.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])

  let screen: ReactNode = null
  if (state) {
    if (name === "job" && state.job) screen = <JobScreen state={state} go={setRoute} />
    else if (name === "settings") screen = <SettingsScreen state={state} />
    else if (name === "setup") screen = <Setup state={state} id={id} go={setRoute} />
    else if (name === "record") screen = <Record state={state} id={id} />
    else screen = <Home state={state} go={setRoute} />
  }

  return (
    <div
      className="app"
      style={{paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right}}>
      {screen ?? <MiniappHeader title="Remote Maintainer" />}
    </div>
  )
}
