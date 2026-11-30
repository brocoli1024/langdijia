"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import type { SwipeText } from "./messages";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
} from "recharts";
type Series = { name: string; value: number }[];
export default function Analysis({
  t,
  enabled,
  colors,
  breeds,
  traits,
}: {
  t: SwipeText;
  enabled: boolean;
  colors: Series;
  breeds: Series;
  traits: Series;
}) {
  const router = useRouter(),
    [ask, setAsk] = useState(false),
    [msg, setMsg] = useState(""),
    [busy, wait] = useState(false);
  async function change(action: "delete" | "reset" | "personalization") {
    wait(true);
    try {
      const del = action === "delete";
      const r = await fetch("/api/me/" + (del ? "swipes" : "preferences"), {
        method: del ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: del ? undefined : JSON.stringify({ action, enabled: !enabled }),
      });
      if (!r.ok) throw Error();
      setMsg(t.deleted);
      setAsk(false);
      router.refresh();
    } catch {
      setMsg(t.error);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {colors.length ? (
        <>
          {[
            [t.colors, colors],
            [t.breeds, breeds],
          ].map(([label, data]) => (
            <figure key={String(label)}>
              <figcaption>{String(label)}</figcaption>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={data as Series}>
                  <XAxis dataKey="name" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar
                    dataKey="value"
                    fill="var(--leaf)"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
              <p>
                {(data as Series)
                  .map((v) => v.name + " " + v.value)
                  .join(" / ")}
              </p>
            </figure>
          ))}
          <figure>
            <figcaption>{t.traits}</figcaption>
            <ResponsiveContainer width="100%" height={210}>
              <RadarChart data={traits}>
                <PolarGrid />
                <PolarAngleAxis dataKey="name" />
                <PolarRadiusAxis domain={[0, 5]} />
                <Radar
                  dataKey="value"
                  fill="var(--leaf)"
                  fillOpacity={0.35}
                  stroke="var(--leaf)"
                />
              </RadarChart>
            </ResponsiveContainer>
            <p>
              {traits.map((v) => v.name + " " + v.value + "/5").join(" / ")}
            </p>
          </figure>
        </>
      ) : (
        <p>
          {t.emptyPref} <Link href="/discover">{t.discover}</Link>
        </p>
      )}
      <nav>
        <button disabled={busy} onClick={() => change("reset")}>
          {t.reset}
        </button>
        <button disabled={busy} onClick={() => change("personalization")}>
          {enabled ? t.off : t.on}
        </button>
        <button disabled={busy} onClick={() => setAsk(true)}>
          {t.del}
        </button>
      </nav>
      {ask && (
        <div role="group">
          <p>{t.confirm}</p>
          <button className="secondary" onClick={() => setAsk(false)}>
            {t.cancel}
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => change("delete")}
          >
            {t.del}
          </button>
        </div>
      )}
      <p aria-live="polite">{msg}</p>
    </>
  );
}
