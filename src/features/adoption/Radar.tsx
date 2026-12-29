"use client";
import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
} from "recharts";
import { label } from "./labels";
import type { Lang } from "../forms/fields";
export function RadarPlot({
  values,
  lang,
}: {
  values: Record<string, number>;
  lang: Lang;
}) {
  const maxima: Record<string, number> = {
    environment: 20,
    economy: 20,
    companionship: 20,
    knowledge: 15,
    commitment: 15,
    contingency: 10,
    permission: 15,
    family: 15,
    welfare: 15,
    continuity: 10,
    preparation: 10,
  };
  const hasNewCompanionship = "economy" in values || "knowledge" in values;
  const resolvedMaxima: Record<string, number> = {
    ...maxima,
    companionship: hasNewCompanionship ? 20 : 15,
  };
  const entries = Object.entries(values).filter(([k]) => k in resolvedMaxima);
  if (entries.length === 0) {
    return (
      <p>
        {lang === "en"
          ? "Objective care dimensions unavailable."
          : "無法評估客觀照護條件分項。"}
      </p>
    );
  }
  const data = entries.map(([k, v]) => ({
    dimension: label(k, lang),
    value: (100 * v) / resolvedMaxima[k],
  }));
  return (
    <>
      <div style={{ width: "100%", height: 270 }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="64%">
            <PolarGrid />
            <PolarAngleAxis dataKey="dimension" />
            <PolarRadiusAxis domain={[0, 100]} tick={false} />
            <Radar
              dataKey="value"
              stroke="#345b47"
              fill="#8fb299"
              fillOpacity={0.6}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <ul>
        {entries.map(([k, v]) => (
          <li key={k}>
            {label(k, lang)} · {v}/{resolvedMaxima[k]}
          </li>
        ))}
      </ul>
    </>
  );
}
