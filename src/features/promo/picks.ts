import films from "./films.json";
export const library = films.map(([id, zh, en, story, english]) => ({
  id,
  zh,
  en,
  story,
  english,
}));
export function picks(now = new Date()) {
  const day = Math.floor((now.getTime() + 28800000) / 86400000);
  // Choose from outside this Monday–Sunday block so the two slots never overlap.
  const monday = day - ((day + 3) % 7);
  return [
    library[day % library.length],
    library[(monday + 14) % library.length],
  ];
}
