const shapes = {
  rain: '<path d="M-70 0Q-45 -100 0 -63Q65 -70 70 0Z" fill="#abc5d6"/>',
  moon: '<path d="M0 -65A65 65 0 1 0 65 0Q-20 15 0 -65"/>',
  boat: '<path d="M-90 0H90L50 43H-50ZM-48 0L0 -58L48 0Z"/>',
  kite: '<path d="M0 60q60 60 0 104" fill="none" stroke="white" stroke-width="4"/><path d="M0 -75L52 -24L0 65L-52 -24Z" fill="#ef7253"/><path d="M0 -75L52 -24H0L-52 -24L0 65Z"/>',
  snow: '<path d="M0 -60V60M-52 -30L52 30M52 -30L-52 30" stroke="white" stroke-width="10"/>',
  letter:
    '<rect x="-70" y="-44" width="140" height="88"/><path d="M-70 -44L0 12L70 -44" stroke="#b57343" fill="none" stroke-width="4"/>',
  sun: '<circle r="52" fill="#ffce52"/><circle r="68" fill="none" stroke="#ffed90" stroke-dasharray="6 14" stroke-width="17"/>',
  butterfly:
    '<path d="M0 0C-120 -130 -65 90 0 15C70 90 120 -130 0 0" fill="#ec818a"/>',
  bell: '<path d="M-55 30Q-40 18 -37 -20A37 37 0 0 1 37 -20Q40 18 55 30Z"/><circle cy="38" r="11"/>',
  cloud: '<ellipse rx="75" ry="32"/><circle cy="-20" r="37"/>',
  scarf:
    '<path d="M-120 0Q0 45 125 0" stroke="#dc6555" stroke-width="40" fill="none"/>',
  plane:
    '<path d="M-95 -47L90 0L-52 47L-30 7Z"/><path d="M-52 47L-30 7L90 0Z" fill="#bcbbb7"/>',
  apple:
    '<circle r="42" fill="#ce4936"/><ellipse cx="14" cy="-48" rx="21" ry="10" fill="#477852"/>',
  lantern:
    '<path d="M0 -150V0" stroke="#443942" stroke-width="4"/><ellipse rx="53" ry="62" fill="#f47750"/><ellipse rx="20" ry="56"/>',
  bubble:
    '<circle r="56" fill="#ffffff44" stroke="white" stroke-width="3"/><circle cx="-22" cy="-25" r="10"/>',
  book: '<path d="M0 -26Q-30 -53 -82 -40V43Q-30 30 0 54Q30 30 82 43V-40Q30 -53 0 -26"/><path d="M0 -25V49" stroke="#b38464" stroke-width="3"/>',
  comet: '<path d="M-215 -70L0 -17V17Z"/><circle r="25"/>',
  flower:
    Array.from(
      { length: 7 },
      (_, i) =>
        '<ellipse cy="-33" rx="17" ry="30" fill="#f88b98" transform="rotate(' +
        i * 51.43 +
        ')"/>',
    ).join("") + '<circle r="21"/>',
  umbrella:
    '<path d="M0 0V217" stroke="#644536" stroke-width="7"/><path d="M-197 0Q0 -162 197 0Z" fill="#ef7450"/>',
  heart:
    '<path d="M0 48L-45 2C-80 -43 -19 -67 0 -28C19 -67 80 -43 45 2Z" fill="#ef776b"/>',
};
export function scene(id, t, i, cat, c) {
  const k = Math.min(1, t / 11),
    w = Math.sin(t * 2),
    night = ["moon", "lantern", "comet", "bell", "book"].includes(id),
    wet = ["rain", "umbrella", "snow"].includes(id),
    pair = [
      "rain",
      "snow",
      "butterfly",
      "scarf",
      "comet",
      "flower",
      "umbrella",
      "heart",
    ].includes(id),
    ground = ["boat", "apple", "book", "scarf", "letter", "flower"].includes(
      id,
    );
  const sky = night
    ? "#36445e"
    : wet
      ? "#91afbf"
      : ["#f9cdad", "#abd5ca", "#c1cce4"][i % 3];
  const x = pair ? 110 + 226 * k : 140 + 292 * k,
    y = 365 - (k < 1 ? 7 * Math.abs(Math.sin(t * 5)) : 0);
  const px =
    id === "umbrella"
      ? 420
      : id === "scarf"
        ? 415
        : ["plane", "comet", "kite", "boat", "apple"].includes(id)
          ? 160 + 490 * k
          : 530 + 26 * w;
  const py = id === "umbrella" ? 146 : ground ? 320 : 104 + 14 * w;
  const weather = Array.from(
    { length: 72 },
    (_, j) =>
      '<circle cx="' +
      ((j * 137) % 800) +
      '" cy="' +
      ((j * 47 + t * (wet ? 104 : 0)) % 310) +
      '" r="' +
      (wet ? 3 : 1.6) +
      '" fill="white"/>',
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="${sky}"/><path d="M0 244Q180 84 400 237T800 160V450H0" fill="${night ? "#495969" : "#84a693"}"/><path d="M0 290H800V450H0Z" fill="${id === "snow" ? "#effaff" : id === "boat" ? "#73bac6" : "#e9c59c"}"/>${wet || night ? weather : ""}${pair ? cat(550 - 65 * k, 365, 0.81, "#85868e", t + 1, t > 12) : ""}${cat(x, y, 1, c, t, (t > 12 && pair) || (id === "book" && t > 7))}<g fill="#fff0b5" transform="translate(${px} ${py}) rotate(${id === "apple" ? 360 * k : 4 * w}) scale(${id === "bubble" && t > 10 ? 0 : id === "flower" ? 0.2 + 0.8 * k : 1})">${shapes[id]}</g></svg>`;
}
