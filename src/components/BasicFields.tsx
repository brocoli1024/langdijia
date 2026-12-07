"use client";
import { useState } from "react";
import { basicFields } from "@/lib/member-basic";
import { minimumPeople } from "@/features/forms/validation";
export function BasicFields({
  en,
  initial = {},
}: {
  en: boolean;
  initial?: Record<string, string>;
}) {
  const [values, set] = useState(initial),
    min = minimumPeople(values),
    t = (z: string, e: string) => (en ? e : z);
  return (
    <div
      onChange={(event) => {
        const el = event.target;
        if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement)
          set((old) => ({ ...old, [el.name]: el.value }));
      }}
    >
      {basicFields.map((f) => (
        <label key={f.key}>
          {t(...f.label)}
          {f.values ? (
            <select required name={f.key} defaultValue={initial[f.key] ?? ""}>
              <option value="">{t("請選擇", "Select")}</option>
              {f.values.map((v, i) => (
                <option key={i} value={i}>
                  {t(...v)}
                </option>
              ))}
            </select>
          ) : (
            <input
              required
              name={f.key}
              defaultValue={initial[f.key]}
              type={f.input === "textarea" ? "text" : f.input}
              min={f.key === "people" ? min : 0}
              max={100}
              maxLength={f.key === "phone" ? 24 : 120}
              aria-describedby={
                f.key === "people" ? "household-hint" : undefined
              }
            />
          )}
          {f.key === "people" && (
            <small id="household-hint" aria-live="polite">
              {t(
                "依所選成員，含自己至少 " + min + " 人。",
                "Include yourself. Minimum household size is " + min + ".",
              )}
            </small>
          )}
        </label>
      ))}
    </div>
  );
}
