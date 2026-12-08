import { scene } from "./story-scenes.mjs";
import sharp from "sharp";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
const films = JSON.parse(
  fs.readFileSync("src/features/promo/films.json", "utf8"),
);
const dir = "public/videos/stories";
fs.mkdirSync(dir, { recursive: true });
const props = [
  '<circle r="33" fill="#e65a40"/><path d="M-30 -10Q0 20 30 -10" stroke="white" fill="none" stroke-width="8"/>',
  '<path d="M-22 -65H22V18Q22 40 -42 35Q-75 15 -22 0Z" fill="#db6d69"/><path d="M-22 -50H22" stroke="white" stroke-width="9"/>',
  '<path d="M-92 -60H92V65H-92Z" fill="#bd7944"/><path d="M-92 -60H92L120 -20H-65Z" fill="#efb96b"/>',
  '<path d="M0 -42L10 -10L43 0L10 10L0 42L-10 10L-43 0L-10 -10Z" fill="#fff599"/>',
  '<circle r="36" fill="#d85d78"/><path d="M-30 -16Q0 -10 22 26M-20 -28Q10 -15 32 12M-28 20Q-10 0 25 -23M0 32Q40 50 95 20" stroke="#ffbec2" stroke-width="4" fill="none"/>',
  '<path d="M-40 20Q-40 -45 42 -26Q26 32 -40 20" fill="#61834b"/><path d="M-50 28L22 -15" stroke="#344d3a" stroke-width="4"/>',
  '<path d="M-32 0Q0 -45 40 0Q0 45 -32 0L-60 23V-23Z" fill="#5196a4"/><circle cx="18" cy="-4" r="4"/>',
];
function cat(x, y, s, c, t, sleep = false) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><ellipse rx="99" ry="13" fill="#58391f" opacity=".14"/><path d="M-44 -32Q-143 -20 -116 ${-106 + 20 * Math.sin(t * 3)}" stroke="${c}" stroke-width="29" fill="none" stroke-linecap="round"/><ellipse cy="-61" rx="67" ry="68" fill="${c}"/><ellipse cy="-41" rx="34" ry="40" fill="#fff3dd"/><g transform="translate(0 ${Math.sin(t * 4) * 3}) rotate(${sleep ? 12 : 5 * Math.sin(t * 2)} 0 -136)"><path d="M-74 -140L-61 -221L-19 -185Q0 -190 21 -185L66 -220L76 -140Q90 -76 0 -76Q-88 -76 -74 -140" fill="${c}"/><path d="M-57 -201L-36 -181L-61 -170M60 -201L40 -181L63 -170" fill="#f39386"/><path d="M-17 -181l4 16M0 -184v20M17 -181l-4 16" stroke="#402f29" stroke-width="6" opacity=".45" stroke-linecap="round"/>${[-30, 30].map((a) => (sleep || t % 3 < 0.15 ? `<path d="M${a - 10} -136q10 10 20 0" stroke="#291f21" stroke-width="4" fill="none"/>` : `<ellipse cx="${a}" cy="-137" rx="10" ry="13" fill="#261e20"/><circle cx="${a + 3}" cy="-142" r="3" fill="white"/>`)).join("")}<ellipse cy="-111" rx="25" ry="15" fill="#fff3dd"/><path d="M-6 -119H6L0 -112Z" fill="#904439"/><path d="M-12 -110Q-5 -103 0 -112Q6 -103 12 -110M-46 -118l-42 -6M-46 -111l-40 6M46 -118l42 -6M46 -111l40 6" fill="none" stroke="#493733" stroke-width="2.5"/></g><ellipse cx="-35" cy="-7" rx="23" ry="12" fill="#fff3dd"/><ellipse cx="35" cy="-7" rx="23" ry="12" fill="#fff3dd"/></g>`;
}
for (const [i, [id, , , zh, en]] of films.entries()) {
  if (process.argv.includes("--new") && i < 10) continue;
  const base = dir + "/" + id;
  for (const [lang, lines] of [
    ["zh-TW", zh],
    ["en", en],
  ])
    fs.writeFileSync(
      base + "." + lang + ".vtt",
      "WEBVTT\n\n" +
        lines
          .split("|")
          .map(
            (line, j) =>
              "00:00:" +
              String(j * 5).padStart(2, "0") +
              ".000 --> 00:00:" +
              String(j * 5 + 5).padStart(2, "0") +
              ".000\n" +
              line +
              "\n",
          )
          .join("\n"),
    );
  const ff = spawn(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      "12",
      "-f",
      "image2pipe",
      "-i",
      "-",
      "-c:v",
      "libx264",
      "-threads",
      "2",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      base + ".mp4",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const done = once(ff, "exit");
  for (let n = 0; n < 180; n++) {
    const t = n / 12,
      k = Math.min(1, t / 12),
      wave = Math.sin(t * 2),
      c = ["#ee943e", "#747379", "#ecd5aa", "#da843b", "#a77a64"][i % 5],
      bg = ["#aed7ce", "#f5c4ab", "#d1c8e1", "#64768e"][i % 4];
    const x = i === 7 ? 125 + 510 * k : i === 9 ? 190 + 155 * k : 170 + 300 * k;
    const px =
      i === 0
        ? 560 - 320 * k
        : i === 4
          ? 520 + 90 * wave
          : i === 5
            ? 540 + 65 * wave
            : 520;
    const py =
      i === 3
        ? 115 + 60 * wave
        : i === 5
          ? 145 + 32 * wave
          : i === 1
            ? 318 - 70 * k
            : 307;
    const svg =
      i >= 10
        ? scene(id, t, i, cat, c)
        : `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="${bg}"/><rect x="404" y="24" width="306" height="230" rx="100" fill="#ffefd1"/><circle cx="590" cy="96" r="45" fill="#ffbc63"/><path d="M404 188Q510 96 600 182T710 152V254H404Z" fill="#86ac92"/><path d="M554 24V254M404 153H710" stroke="${bg}" stroke-width="12"/><path d="M0 257H800V450H0Z" fill="#f6dfba"/><ellipse cx="395" cy="334" rx="334" ry="63" fill="#cf795a"/><ellipse cx="395" cy="334" rx="307" ry="50" fill="none" stroke="#f4ad85" stroke-width="3"/>${i === 8 ? '<rect x="78" y="170" width="642" height="192" rx="45" fill="#51796d"/><path d="M600 115Q540 135 570 277L515 332H690V116Z" fill="#374456"/><circle cx="600" cy="105" r="46" fill="#b57255"/>' : ""}${i === 7 ? cat(340 + 115 * k, 326, 1.1, "#d48044", t) : i === 9 ? cat(650 - 165 * k, 339, 0.65, "#848791", t) : ""}${cat(x, 341 - (k < 1 ? Math.abs(Math.sin(t * 5)) * 9 : 0), i === 7 ? 0.72 : 1, c, t, t > 12 && [1, 5, 8, 9].includes(i))}${i < 7 ? `<g transform="translate(${px} ${py}) rotate(${[0, 4].includes(i) ? t * 90 : wave * 7})">${props[i]}</g>` : ""}</svg>`;
    const frame = await sharp(Buffer.from(svg)).png().toBuffer();
    if (n === 45)
      await sharp(frame)
        .webp()
        .toFile(base + ".webp");
    if (!ff.stdin.write(frame)) await once(ff.stdin, "drain");
  }
  ff.stdin.end();
  if ((await done)[0]) throw Error(id);
  console.log(id);
}
