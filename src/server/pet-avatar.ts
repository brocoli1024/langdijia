const colors: Record<string, string> = {
  橘色: "#d48c4c",
  黑色: "#424544",
  白色: "#fff5df",
  奶油: "#efd4aa",
  棕色: "#a87962",
  灰色: "#9ca8a8",
};
export function renderPetAvatar(
  species: string,
  coat: string,
  pattern: string,
  index: number,
  view: number,
) {
  const cat = species === "CAT";
  const fur = colors[coat] ?? colors["奶油"];
  const ink = "#40372e";
  const drop = !cat && index % 3 !== 0;
  const ear = drop
    ? '<path d="M86 116Q50 100 55 178Q70 193 108 143M172 118Q216 97 204 177Q195 192 162 142"/>'
    : '<path d="M78 125L77 65Q83 54 111 103M147 102Q176 55 182 65L181 129"/>';
  const stripes =
    pattern === "虎斑"
      ? '<path d="M109 100l7 17m12-20v19m18-16-7 17" fill="none" stroke="#795338" stroke-width="6"/>'
      : pattern !== "純色"
        ? '<path d="M93 110q-22 17-9 39t31 3q13-13 7-29t-29-13" fill="#ccaa88"/>'
        : "";
  const bg = ["#eef0dc", "#f7ddc6", "#dce8e0", "#ecdcd0", "#f4e8c8"][index % 5];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 234"><rect width="256" height="234" fill="${bg}"/><circle cx="40" cy="40" r="62" fill="#fff" opacity=".18"/><g transform="translate(${view ? 8 : 0} ${view ? 5 : 0}) rotate(${view ? -5 : (index % 7) - 3} 128 150)"><g fill="${fur}" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round">${ear}<path d="M80 234q2-58 49-58t50 58"/><path d="M68 144q1-49 58-51 62-2 64 49 4 44-58 49-65 0-64-47Z"/></g>${stripes}<g fill="${coat === "黑色" ? "#f4d594" : ink}"><ellipse cx="101" cy="142" rx="5" ry="6"/><ellipse cx="157" cy="142" rx="5" ry="6"/></g><ellipse cx="128" cy="161" rx="${cat ? 22 : 29}" ry="16" fill="#f7e5cc"/><path d="M121 153q7-4 15 0l-7 8Z" fill="${ink}"/><path d="M129 160q-1 11-11 5m11-5q1 11 11 5" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>${cat ? '<path d="m91 158-31-5m30 13-30 5m107-12 31-7m-31 14 31 5" fill="none" stroke="#78695b" stroke-width="2"/>' : ""}<path d="M97 191q30 14 62-1l-27 26Z" fill="${index % 2 ? "#a64c36" : "#497266"}"/></g></svg>`;
  return svg;
}
