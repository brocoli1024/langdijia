import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { renderPetAvatar } from "../src/server/pet-avatar";
export async function avatar(
  id: string,
  species: string,
  coat: string,
  pattern: string,
  index: number,
) {
  const dir = resolve("public", "pets");
  await mkdir(dir, { recursive: true });
  const urls = [];
  for (let view = 0; view < 2; view++) {
    const filename = id + "-" + view + ".svg";
    const svg = renderPetAvatar(species, coat, pattern, index, view);
    await writeFile(resolve(dir, filename), svg);
    urls.push("/pets/" + filename);
  }
  return urls;
}
