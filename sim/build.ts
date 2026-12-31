/** Builds the simulator into one web page: bun run sim */
import {reactSingletonPlugin} from "@mentra/miniapp-cli/build-helpers"

const result = await Bun.build({
  entrypoints: ["./sim/host.tsx"],
  target: "browser",
  format: "iife",
  plugins: [reactSingletonPlugin(import.meta.url)],
  minify: true,
  define: {"process.env.NODE_ENV": '"production"'},
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
const script = (await result.outputs[0]!.text()).replace(/<\/script/gi, "<\\/script")
const css = await Bun.file("./src/ui/styles.css").text()
const page = (await Bun.file("./sim/template.html").text())
  .replace("/*APP_CSS*/", () => css)
  .replace("/*APP_JS*/", () => script)
await Bun.write("./sim/dist/index.html", page)
console.log(`sim/dist/index.html, ${Math.round(page.length / 1024)} KB`)
