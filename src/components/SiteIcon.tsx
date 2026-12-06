const paths = {
  paw: "M4 12c-2-3 0-6 2-5s3 5 1 6q-2 1-3-1Zm5-6q-1-5 2-5t2 6q-3 3-4-1Zm6 0q1-5 4-4t0 6q-3 2-4-2Zm4 5q3-4 5-2t-1 5q-4 2-4-3ZM6 19q2-4 5-7 3-2 6 2l3 5q1 4-4 3-3-2-6 0-6 2-4-3Z",
  heart:
    "M20.6 4.8c-2.3-2.2-6-1.7-8.6 1.4C9.3 3 5.7 2.7 3.4 4.8c-2.8 2.7-2.3 6.4 0 9l8.6 7.1 8.6-7.1c2.4-2.6 2.6-6.4 0-9Z",
  match:
    "m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3ZM20 15l.8 2.2L23 18l-2.2.8L20 21l-.8-2.2L17 18l2.2-.8Z",
  supplies:
    "M3 7.5 12 3l9 4.5v10L12 22l-9-4.5z M3 7.5l9 4.5 9-4.5M12 12v10M7.5 5.25l9 4.5v4",
  donation:
    "M2 14h4l4-3h5q3 0 1 3l-4 1m-7 3 5 2q2 1 4 0l8-6q1-2-1-3l-5 3M15 6q-3-4-5-1-2 2 5 6 7-5 4-7-2-1-4 2Z",
  play: "M3 13h18l-2 7H5l-2-7Zm3-4q0-4 3-4 3-5 6-1 4-1 4 5",
  guide: "M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1V4Zm9 1v15",
  film: "M3 6h18v14H3V6Zm0 4h18M7 6l3 4m3-4 3 4m-6 3 4 2-4 2v-4Z",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  user: "M8 8a4 4 0 1 0 8 0 4 4 0 0 0-8 0Zm-4 13q0-7 8-7t8 7",
  globe: "M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0Zm0 0h18m-9-9q-7 9 0 18 7-9 0-18Z",
  down: "m6 9 6 6 6-6",
  home: "m2 11 10-8 10 8m-17-1v11h14V10",
};
export type SiteIconName = keyof typeof paths;
export function SiteIcon({
  name,
  size = 20,
}: {
  name: SiteIconName;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 25 25"
      fill={name === "paw" ? "currentColor" : "none"}
      stroke={name === "paw" ? "none" : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
