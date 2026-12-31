/**
 * Background entry. The Mentra App keeps this running while the miniapp is on, with or without its screen open, so a
 * job carries on with the phone in a pocket.
 */

import {registerMiniapp} from "@mentra/miniapp/background"
import type {Channels} from "../shared/channels"
import {Controller} from "./controller"

registerMiniapp<Channels>(async (session) => {
  await new Controller(session).start()
})
