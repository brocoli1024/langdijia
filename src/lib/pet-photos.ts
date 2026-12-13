/** Resolve legacy seed URLs at read time so existing databases need no reset. */
export function petPhotos(json: string): string[] {
  const photos = JSON.parse(json) as string[];
  if (!photos.length) return ["/art/companions.svg"];
  const seed = /^\/pets\/pet-(\d{3})-0\.svg$/.exec(photos[0] ?? "");
  if (
    !seed ||
    Number(seed[1]) < 1 ||
    Number(seed[1]) > 220 ||
    !photos.every((url, i) => url === "/pets/pet-" + seed[1] + "-" + i + ".svg")
  )
    return photos;
  return ["/pets/portraits/pet-" + seed[1] + ".webp"];
}
