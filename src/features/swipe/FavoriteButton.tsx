"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SwipeText } from "./messages";
export default function FavoriteButton({
  petId,
  initial = false,
  t,
  refresh = false,
}: {
  petId: string;
  initial?: boolean;
  t: SwipeText;
  refresh?: boolean;
}) {
  const [saved, set] = useState(initial),
    [busy, wait] = useState(false),
    [err, error] = useState(false);
  const router = useRouter();
  return (
    <>
      <button
        type="button"
        className="secondary"
        aria-pressed={saved}
        disabled={busy}
        onClick={async () => {
          wait(true);
          error(false);
          try {
            const r = await fetch("/api/favorites", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ petId, save: !saved }),
            });
            if (!r.ok) throw Error();
            set(!saved);
            if (refresh) router.refresh();
          } catch {
            error(true);
          } finally {
            wait(false);
          }
        }}
      >
        {saved ? (refresh ? t.remove : t.saved) : t.save}
      </button>
      {err && <span role="alert">{t.error}</span>}
    </>
  );
}
