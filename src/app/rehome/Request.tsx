"use client";
import { useState, useActionState } from "react";
import { groups, translate, type Data } from "@/lib/rehoming";
import { submit } from "./actions";
export default function Request({
  en,
  initial,
}: {
  en: boolean;
  initial: Data;
}) {
  const [chip, setChip] = useState(""),
    [values, set] = useState(initial),
    [error, action, pending] = useActionState(submit, "");
  const t = (s: string) => translate(s, en);
  return (
    <form action={action}>
      <p>
        {t(
          "＊為必填。示範網站請使用虛構資料。審核通過後，電話、參觀時間、照片及影片會公開。詳細地址預設保密。|Required fields are marked *. Use fictional details. Phone, visiting hours and media become public on approval. Street address is private by default.",
        )}
      </p>
      {groups.map((g, i) => (
        <fieldset key={g.title}>
          <legend>
            0{i + 1}　{t(g.title)}
          </legend>
          {g.fields.map((f) => {
            const k = f.key,
              label = t(f.label),
              required = f.required || k === "chipNumber";
            if (k === "chipNumber" && chip !== "known") return null;
            if (k === "rehomeIdentity")
              return (
                <fieldset key={k} className="rehome-radio-group">
                  <legend>{label} *</legend>
                  <p className="rehome-field-hint">
                    {t(
                      "僅供審核與公開刊登分類標示，不會變更帳戶權限。審核通過後，愛爸愛媽會歸類為「愛爸愛媽」、協會歸類為「協會」、一般民眾歸類為「一般民眾」。|For review and public listing category only; does not change account permissions. On approval, entries appear as Independent rescuer, Association, or General public.",
                    )}
                  </p>
                  {Object.entries(f.choices!).map(([v, s]) => (
                    <label className="tick" key={v}>
                      <input
                        type="radio"
                        name={k}
                        value={v}
                        required
                        checked={values[k] === v}
                        onChange={() => set({ ...values, [k]: v })}
                      />
                      {t(s)}
                    </label>
                  ))}
                </fieldset>
              );
            if (k === "chip")
              return (
                <fieldset key={k}>
                  <legend>{label} *</legend>
                  {Object.entries(f.choices!).map(([v, s]) => (
                    <label className="tick" key={v}>
                      <input
                        type="radio"
                        name={k}
                        value={v}
                        required
                        checked={chip === v}
                        onChange={() => setChip(v)}
                      />
                      {t(s)}
                    </label>
                  ))}
                </fieldset>
              );
            if (k === "publish")
              return (
                <label key={k} className="tick">
                  <input
                    type="checkbox"
                    name={k}
                    checked={values[k] === "on"}
                    onChange={(e) =>
                      set({ ...values, [k]: e.target.checked ? "on" : "" })
                    }
                  />
                  {label}
                </label>
              );
            const attrs = {
              name: k,
              required,
              maxLength: f.max,
              value: values[k] || "",
              onChange: (e: { target: { value: string } }) =>
                set({ ...values, [k]: e.target.value }),
            };
            return (
              <label key={k}>
                {label}
                {required ? " *" : ""}
                {f.choices ? (
                  <select {...attrs}>
                    <option value="">{t("未提供|Not specified")}</option>
                    {Object.entries(f.choices).map(([v, s]) => (
                      <option key={v} value={v}>
                        {t(s)}
                      </option>
                    ))}
                  </select>
                ) : (f.max || 0) > 255 ? (
                  <textarea {...attrs} rows={4} />
                ) : (
                  <input
                    {...attrs}
                    type={k === "phone" ? "tel" : "text"}
                    pattern={k === "months" ? "[0-9]{1,3}" : undefined}
                  />
                )}
                {f.max && (
                  <small>
                    {attrs.value.length}/{f.max}
                  </small>
                )}
              </label>
            );
          })}
        </fieldset>
      ))}
      <fieldset>
        <legend>04　{t("照片與影片|Photos and video")}</legend>
        <label>
          {t("動物照片（1–5 張，每張最多 4 MB）|Photos (1–5, up to 4 MB each)")}{" "}
          *
          <input
            type="file"
            name="photos"
            multiple
            required
            accept="image/jpeg,image/png,image/webp"
          />
        </label>
        <label>
          {t("影片（選填，MP4，最多 16 MB）|Optional MP4 up to 16 MB")}
          <input type="file" name="video" accept="video/mp4" />
        </label>
        <label className="tick">
          <input required type="checkbox" name="consent" />
          {t(
            "我有權送養並同意審核通過後公開上述刊登資料。|I am authorised to rehome this pet and consent to publication after review.",
          )}
        </label>
      </fieldset>
      {error && <p role="alert">{t(error)}</p>}
      <button disabled={pending}>
        {pending
          ? t("送出中…|Submitting…")
          : t("送出申請，等待審核|Submit for review")}
      </button>
    </form>
  );
}
