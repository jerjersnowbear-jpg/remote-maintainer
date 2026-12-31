/** Line icons, drawn here so the screens need no network. */
const PATHS = {
  back: "M14 5l-7 7 7 7",
  repeat: "M5 12a7 7 0 0 1 12-5l2 2M19 4v5h-5M19 12a7 7 0 0 1-12 5l-2-2M5 20v-5h5",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z",
  note: "M5 4h14v11l-5 5H5zM19 15h-5v5M8.5 9h7M8.5 12.5h4",
  phone: "M6 4h3.5l1.6 4.3-2.2 1.6a12 12 0 0 0 5.2 5.2l1.6-2.2L20 14.5V18a2 2 0 0 1-2.2 2A15.8 15.8 0 0 1 4 6.2 2 2 0 0 1 6 4z",
  mic: "M12 4a2.7 2.7 0 0 1 2.7 2.7v5a2.7 2.7 0 0 1-5.4 0v-5A2.7 2.7 0 0 1 12 4zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3",
  micOff: "M9.3 9v2.7a2.7 2.7 0 0 0 4.2 2.2M14.7 10V6.7a2.7 2.7 0 0 0-5.1-1.2M6.5 11.5a5.5 5.5 0 0 0 9 4.2M17.5 11.5c0 .7-.1 1.3-.3 1.9M12 17v3M5 4l14 16",
  speaker: "M5 9.5h3l4-3.5v12l-4-3.5H5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11",
  gear: "M4 8h7M17 8h3M14 5.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4zM4 16h3M13 16h7M10 13.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4z",
  glasses: "M3 9h18M3.5 9v3.5a3.5 3.5 0 0 0 7 0V9M13.5 9v3.5a3.5 3.5 0 0 0 7 0V9M10.5 10.5h3",
  scan: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7",
  share: "M12 15V4M8 7.5L12 3.5l4 4M6 11v8.5h12V11",
  chevron: "M9 5l7 7-7 7",
  pause: "M9 5v14M15 5v14",
  play: "M7 5l12 7-12 7z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  warning: "M12 4L2.8 20h18.4zM12 10v4.5M12 17v.5",
} as const

export type IconName = keyof typeof PATHS

export function Icon({name, size = 24}: {name: IconName; size?: number}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3.2 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
