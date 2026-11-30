"use client";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useRouter } from "next/navigation";
import { applicationGroups, tr, type Answers, type Lang } from "./fields";
import { lifestyleGroups } from "./lifestyle";
import { saveApplication, attachPhoto } from "../adoption/actions";
import { runMatch } from "../matching/actions";
import { adoptionSchema, clean } from "./validation";
import { Alternatives } from "./Alternatives";
import "./forms.css";
export function Wizard({
  lang,
  petId,
  initial = {},
  start = 0,
}: {
  lang: Lang;
  petId?: string;
  initial?: Answers;
  start?: number;
}) {
  const t = (z: string, e: string) => (lang === "en" ? e : z);
  const groups = petId ? applicationGroups : lifestyleGroups;
  const [step, setStep] = useState(start),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [screened, setScreened] = useState(false),
    [dirty, setDirty] = useState(false);
  const router = useRouter();
  const { register, control, getValues, setValue } = useForm<Answers>({
    defaultValues: { ...(petId ? {} : { appearance: "1" }), ...initial },
  });
  const values = useWatch({ control });
  const form = useRef<HTMLFormElement>(null);
  const autosaves = useRef(Promise.resolve(true));
  const stopping = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const kind = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (!petId || !dirty) return;
    const timer = setTimeout(() => {
      if (stopping.current) return;
      const snapshot = clean(getValues());
      autosaves.current = autosaves.current
        .catch(() => false)
        .then(() => saveApplication(petId, snapshot, step))
        .catch(() => false);
    }, 450);
    return () => clearTimeout(timer);
  }, [values, step, petId, dirty, getValues]);
  async function save(submit = false) {
    if (!petId) return false;
    await autosaves.current;
    return saveApplication(petId, clean(getValues()), step, submit);
  }
  async function next() {
    setNotice("");
    const data = clean(getValues());
    if (petId && !form.current?.reportValidity()) return;
    if (
      petId &&
      step === 0 &&
      ["adult", "housing", "updates"].some((k) => data[k] !== "1")
    ) {
      setScreened(true);
      return;
    }
    if (step < groups.length - 1) {
      setStep(step + 1);
      setDirty(true);
      return;
    }
    setBusy(true);
    stopping.current = true;
    try {
      if (petId) {
        if (!adoptionSchema.safeParse(data).success) {
          setNotice(
            t(
              "請檢查必填資料、時數與簽名。",
              "Check required answers, hours, and signature.",
            ),
          );
          return;
        }
        if (!(await save(true))) {
          setNotice(
            t(
              "暫時無法送件，請確認毛孩狀態。",
              "Unable to submit. Check the pet’s availability.",
            ),
          );
          return;
        }
        router.replace("/me/applications");
      } else router.push("/match/result/" + (await runMatch(data)));
    } catch {
      setNotice(
        t("儲存失敗，請再試一次。", "Could not save. Please try again."),
      );
    } finally {
      setBusy(false);
      stopping.current = false;
    }
  }
  async function upload() {
    const f = file.current?.files?.[0];
    if (!petId || !f) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", f);
      fd.set("kind", kind.current?.value ?? "HOME_PHOTO");
      const ok = (await save()) && (await attachPhoto(petId, fd));
      setNotice(
        ok
          ? t("已上傳附件", "Attachment uploaded")
          : t(
              "請使用 4 MB 以下的 JPG、PNG 或 WebP 圖片，最多六張。",
              "Use JPG, PNG or WebP up to 4 MB, six images maximum.",
            ),
      );
      if (ok && file.current) file.current.value = "";
    } finally {
      setBusy(false);
    }
  }
  if (screened)
    return (
      <section className="flow-panel">
        <h2>{t("還有其他方式陪伴毛孩", "More ways to support a companion")}</h2>
        <p>
          {t(
            "申請需符合三項條件。你可以先從以下方式參與。",
            "All three conditions are needed to apply. Explore these ways to take part.",
          )}
        </p>
        <Alternatives lang={lang} />
        <button onClick={() => setScreened(false)}>
          {t("修改答案", "Edit answers")}
        </button>
      </section>
    );
  const current = groups[step];
  return (
    <section className="flow-panel">
      <div className="flow-steps">
        <span>
          {t("步驟", "Step")} {step + 1} / {groups.length}
        </span>
        <progress
          value={step + 1}
          max={groups.length}
          aria-label={t("填寫進度", "Progress")}
        />
      </div>
      <h2>{tr(current.title, lang)}</h2>
      <form
        ref={form}
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          void next();
        }}
      >
        {petId && step === 8 && (
          <details open>
            <summary>{t("申請摘要", "Application summary")}</summary>
            <dl className="flow-summary">
              {applicationGroups
                .slice(0, 8)
                .flatMap((g) => g.fields)
                .map((f) => (
                  <div key={f.key}>
                    <dt>{tr(f.label, lang)}</dt>
                    <dd>{formatAnswer(f, getValues(f.key), lang)}</dd>
                  </div>
                ))}
            </dl>
          </details>
        )}
        <div className="flow-fields">
          {current.fields.map((f) => (
            <label key={f.key}>
              {f.input === "checkbox" ? (
                <>
                  <input
                    type="checkbox"
                    name={f.key}
                    checked={values[f.key] === "1"}
                    required={!!petId && !f.optional}
                    onChange={(e) => {
                      setValue(f.key, e.target.checked ? "1" : "0");
                      setDirty(true);
                    }}
                  />
                  {tr(f.label, lang)}
                </>
              ) : (
                <>
                  {tr(f.label, lang)}
                  {f.values ? (
                    <select
                      {...register(f.key)}
                      required={!!petId && !f.optional}
                    >
                      <option value="">
                        {t("請選擇", "Choose an option")}
                      </option>
                      {f.values.map((v, i) => (
                        <option key={i} value={i}>
                          {tr(v, lang)}
                        </option>
                      ))}
                    </select>
                  ) : f.input === "textarea" ? (
                    <textarea
                      {...register(f.key)}
                      required={!!petId && !f.optional}
                      maxLength={1500}
                    />
                  ) : (
                    <input
                      {...register(f.key)}
                      type={f.input}
                      required={!!petId && !f.optional}
                      min={f.key === "people" ? 1 : 0}
                      max={["alone", "home"].includes(f.key) ? 24 : 100}
                      maxLength={f.input === "tel" ? 24 : 120}
                    />
                  )}
                </>
              )}
            </label>
          ))}
        </div>
        {petId && step === 4 && (
          <fieldset>
            <legend>
              {t(
                "環境照片與房東同意書（選填）",
                "Home photos and landlord permission (optional)",
              )}
            </legend>
            <select aria-label={t("附件種類", "Attachment type")} ref={kind}>
              <option value="HOME_PHOTO">{t("住家照片", "Home photo")}</option>
              <option value="LANDLORD_CONSENT">
                {t("房東同意書", "Landlord consent")}
              </option>
            </select>
            <input
              ref={file}
              type="file"
              aria-label={t("選擇圖片", "Choose image")}
              accept="image/jpeg,image/png,image/webp"
            />
            <button disabled={busy} type="button" onClick={upload}>
              {t("上傳", "Upload")}
            </button>
          </fieldset>
        )}
        <p role="status" aria-live="polite">
          {notice}
        </p>
        <div className="flow-actions">
          {step > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setNotice("");
                setStep(step - 1);
              }}
            >
              {t("上一步", "Back")}
            </button>
          )}
          {petId && (
            <button
              type="button"
              disabled={busy}
              onClick={async () =>
                setNotice(
                  (await save())
                    ? t("草稿已儲存", "Draft saved")
                    : t("無法儲存", "Unable to save"),
                )
              }
            >
              {t("儲存草稿", "Save draft")}
            </button>
          )}
          {!petId && step < groups.length - 1 && (
            <button type="button" onClick={() => setStep(step + 1)}>
              {t("略過此組", "Skip group")}
            </button>
          )}
          <button className="flow-primary" disabled={busy} type="submit">
            {step < groups.length - 1
              ? t("下一步", "Continue")
              : petId
                ? t("送出申請", "Submit application")
                : t("查看配對", "See matches")}
          </button>
        </div>
      </form>
    </section>
  );
}
import type { Field } from "./fields";
function formatAnswer(f: Field, v: string | undefined, l: Lang) {
  if (f.input === "checkbox")
    return v === "1" ? tr(["是", "Yes"], l) : tr(["否", "No"], l);
  if (v === undefined || v === "") return "—";
  return f.values?.[Number(v)] ? tr(f.values[Number(v)], l) : v;
}

