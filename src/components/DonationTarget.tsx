"use client";
import { display } from "@/lib/display";
import { useState } from "react";
type Props = {
  pets: { id: string; name: string; breed: string }[];
  shelters: { id: string; name: string }[];
  favorites: string[];
  initial?: string;
  en: boolean;
  children: React.ReactNode;
};
export function DonationTarget({
  pets,
  shelters,
  favorites,
  initial,
  en,
  children,
}: Props) {
  const [search, setSearch] = useState(""),
    [liked, setLiked] = useState(false),
    [target, setTarget] = useState(
      initial === undefined ? "GENERAL" : "PET:" + initial,
    );
  const general = en ? "All shelters, by animal count" : "全站依動物數分配";
  const pet = pets.find((p) => "PET:" + p.id === target);
  const shelter = shelters.find((s) => "SHELTER:" + s.id === target);
  const petLabel = (p: Props["pets"][number]) =>
    display(p.name, en) + " · " + display(p.breed, en);
  const recipient =
    target === "GENERAL"
      ? general
      : pet
        ? petLabel(pet)
        : shelter && display(shelter.name, en);
  const list = pets.filter(
    (p) =>
      (!liked || favorites.includes(p.id)) &&
      (
        p.name +
        " " +
        p.breed +
        " " +
        display(p.name, true) +
        " " +
        display(p.breed, true)
      )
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
            }}
          />
          {en ? "Only my favorites" : "只看我喜歡的毛孩"}
        </label>
      )}
      <label>
        {en ? "Recipient" : "捐款對象"}
        <select
          name="target"
          required
          value={recipient ? target : ""}
          onChange={(e) => setTarget(e.target.value)}
        >
          {!recipient && (
            <option disabled value="">
              {en ? "Choose a recipient" : "請重新選擇捐款對象"}
            </option>
          )}
          {pet && !list.includes(pet) && (
            <optgroup label={en ? "Current selection" : "目前選擇"}>
              <option value={target}>{recipient}</option>
            </optgroup>
          )}
          <option value="GENERAL">{general}</option>
          <optgroup label={en ? "Shelters" : "收容所"}>
            {shelters.map((s) => (
              <option key={s.id} value={"SHELTER:" + s.id}>
                {display(s.name, en)}
              </option>
            ))}
          </optgroup>
          <optgroup label={en ? "Pets" : "毛孩"}>
            {list.map((p) => (
              <option key={p.id} value={"PET:" + p.id}>
                {petLabel(p)}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {!list.length && (
        <p>{en ? "No pets match this filter." : "沒有符合篩選條件的毛孩。"}</p>
      )}
      {children}
      <p aria-live="polite">
        {recipient ? (
          <>
            {en ? "Donation to " : "本次捐款對象　"}
            <strong>{recipient}</strong>
          </>
        ) : en ? (
          "Choose a valid recipient before continuing."
        ) : (
          "請先重新選擇有效的捐款對象。"
        )}
      </p>
    </>
  );
}
