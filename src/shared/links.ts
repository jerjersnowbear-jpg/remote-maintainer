/** Teams link checks shared by the settings screen and the caller. */

const HOSTS = [/^teams\.microsoft\.com$/, /^teams\.live\.com$/, /^(?:[a-z0-9-]+\.)?teams\.microsoft\.us$/]

/** Null when the text is a Teams link, else what is wrong with it. */
export function teamsLinkProblem(text: string): string | null {
  const link = text.trim()
  if (!link) return null
  const match = link.match(/^https:\/\/([a-z0-9.-]+)(\/\S*)$/i)
  if (!match) return "Paste the whole link, starting with https."
  if (!HOSTS.some((host) => host.test(match[1]!.toLowerCase()))) return "This is not a Microsoft Teams link."
  if (match[2] === "/") return "This link does not name a meeting."
  return null
}

/** Teams for government runs on its own servers. */
export function isGovernmentLink(text: string): boolean {
  return /^https:\/\/(?:[a-z0-9-]+\.)?teams\.microsoft\.us\//i.test(text.trim())
}
