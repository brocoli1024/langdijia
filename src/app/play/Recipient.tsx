"use client";
import Image from "next/image";
import Link from "next/link";
import { useState, useRef } from "react";
import "./recipient.css";
type Pet = { id: string; name: string; detail: string; photo: string };
export function Recipient({
  pets,
  current,
  label,
  en,
}: {
  pets: Pet[];
  current?: string;
  label: string;
  en: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const selected = pets.find((p) => p.id === current);
  const words = query.trim().toLowerCase().split(/\s+/);
  const results = pets.filter((p) =>
    words.every((w) =>
      (p.name + " " + p.detail + " " + p.id).toLowerCase().includes(w),
    ),
  );
  function row(p: Pet) {
    return (
      <>
        <Image unoptimized src={p.photo} width={72} height={72} alt="" />
        <span>
          <strong>{p.name}</strong>
          <small>
            {p.detail}
            {p.photo.startsWith("/pets/portraits/") &&
              (en ? " · Illustrative photo" : " · 示意照")}
          </small>
        </span>
      </>
    );
  }
  return (
    <section className="recipient" id="recipient">
      <h2>{label}</h2>
      <details open={!selected || undefined}>
        <summary className="recipient-current" data-id={current ?? ""}>
          {selected && row(selected)}
          <b>
            {selected
              ? en
                ? "Change ▾"
                : "更換毛孩 ▾"
              : en
                ? "Choose a pet ▾"
                : "選擇毛孩 ▾"}
          </b>
        </summary>
        <label>
          {en
            ? "Search by name, breed, city or ID"
            : "搜尋名字、品種、縣市或編號"}
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              list.current?.scrollTo(0, 0);
            }}
          />
        </label>
        <p aria-live="polite">
          {results.length
            ? en
              ? results.length + " pets · Select to switch immediately"
              : "共 " + results.length + " 隻，點選後立即切換應援對象"
            : en
              ? "No matches. Try another search."
              : "找不到符合的毛孩，請換個關鍵字。"}
        </p>
        <div ref={list} className="recipient-options">
          {results.map((p) => (
            <Link
              key={p.id}
              prefetch={false}
              href={"/play?petId=" + encodeURIComponent(p.id) + "#recipient"}
              aria-current={current === p.id ? "true" : undefined}
            >
              {row(p)}
              {current === p.id && <b>✓</b>}
            </Link>
          ))}
        </div>
      </details>
    </section>
  );
}
