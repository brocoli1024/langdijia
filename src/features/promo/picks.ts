import films from "./films.json";
export function picks(now = new Date()) {
  const day = Math.floor((now.getTime() + 28800000) / 86400000);
  const week = Math.floor((day + 3) / 7);
  const daily = films.slice(0, 7),
    weekly = films.slice(7);
  return [daily[day % daily.length], weekly[week % weekly.length]].map(
    ([id, zh, en, story, english]) => ({ id, zh, en, story, english }),
  );
}
