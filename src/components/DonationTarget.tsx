"use client";
import { useState } from "react";
type Props = {
  pets: { id: string; name: string; breed: string }[];
  shelters: { id: string; name: string }[];
  favorites: string[];
  initial?: string;
  en: boolean;
};
export function DonationTarget({
  pets,
  shelters,
  favorites,
  initial,
  en,
}: Props) {
  const [search, setSearch] = useState(""),
    [liked, setLiked] = useState(false),
    [target, setTarget] = useState(initial ? "PET:" + initial : "GENERAL");
  const list = pets.filter(
    (p) =>
      (!liked || favorites.includes(p.id)) &&
      (p.name + p.breed)
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  );
  return (
    <>
      <label>
        {en ? "Search pets by name or breed" : "依毛孩名字或品種搜尋"}
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setTarget("GENERAL");
          }}
        />
      </label>
      {favorites.length > 0 && (
        <label>
          <input
            type="checkbox"
            checked={liked}
            onChange={(e) => {
              setLiked(e.target.checked);
              setTarget("GENERAL");
            }}
          />
          {en ? "Only my favorites" : "只看我喜歡的毛孩"}
        </label>
      )}
      <label>
        {en ? "Recipient" : "捐款對象"}
        <select
          name="target"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="GENERAL">
            {en ? "All shelters, by animal count" : "全站依動物數分配"}
          </option>
          <optgroup label={en ? "Shelters" : "收容所"}>
            {shelters.map((s) => (
              <option key={s.id} value={"SHELTER:" + s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={en ? "Pets" : "毛孩"}>
            {list.map((p) => (
              <option key={p.id} value={"PET:" + p.id}>
                {p.name} · {p.breed}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    </>
  );
}
