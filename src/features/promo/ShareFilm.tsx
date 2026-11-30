"use client";
import { useState } from "react";
export function ShareFilm({
  label,
  copied,
  error,
  title,
}: {
  label: string;
  copied: string;
  error: string;
  title: string;
}) {
  const [status, setStatus] = useState("");
  async function share() {
    const url = new URL("/promo", window.location.origin).href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else {
        await navigator.clipboard.writeText(url);
        setStatus(copied);
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setStatus(error);
    }
  }
  return (
    <>
      <button type="button" onClick={share} className="secondary">
        {label}
      </button>
      <span role="status">{status}</span>
    </>
  );
}
