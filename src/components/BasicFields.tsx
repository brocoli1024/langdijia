"use client";
import { useEffect, useRef, useState } from "react";
import {
  basicFields,
  formatPetsSummary,
  MAX_PETS_LENGTH,
  parsePetsSummary,
  PET_COHABITATION_OPTIONS,
  PET_COUNT_OPTIONS,
  PET_NEUTER_OPTIONS,
  PET_SPECIES_OPTIONS,
  PET_VACCINE_OPTIONS,
  resolveTwCity,
  resolveTwDistrict,
  TW_CITIES,
  TW_DISTRICTS,
  type PetCohabitationKey,
  type PetNeuterKey,
  type PetSpeciesKey,
  type PetVaccineKey,
} from "@/lib/member-basic";
import { minimumPeople } from "@/features/forms/validation";
import styles from "./BasicFields.module.css";

export function BasicFields({
  en,
  initial = {},
  disableAutoComplete = false,
}: {
  en: boolean;
  initial?: Record<string, string>;
  disableAutoComplete?: boolean;
}) {
  const [values, setValues] = useState(initial);
  const [city, setCity] = useState(() => resolveTwCity(initial.city));
  const [district, setDistrict] = useState(() =>
    resolveTwDistrict(initial.city, initial.district),
  );
  const [initialPets] = useState(() => parsePetsSummary(initial.pets));
  const [petsCount, setPetsCount] = useState(() => {
    if (initialPets.hasPets === "no") return "0";
    if (initialPets.count) return initialPets.count;
    return "";
  });
  const [petsSpecies, setPetsSpecies] = useState<PetSpeciesKey[]>(
    initialPets.species,
  );
  const [petsVaccine, setPetsVaccine] = useState<"" | PetVaccineKey>(
    initialPets.vaccine,
  );
  const [petsNeuter, setPetsNeuter] = useState<"" | PetNeuterKey>(
    initialPets.neuter,
  );
  const [petsCohabitation, setPetsCohabitation] = useState<
    "" | PetCohabitationKey
  >(initialPets.cohabitation ?? "");
  const [petsLegacy, setPetsLegacy] = useState(initialPets.legacyNote);
  const petsLegacyRef = useRef<HTMLInputElement>(null);

  const countNum = /^\d+$/.test(petsCount) ? Number(petsCount) : -1;
  const hasPets: "" | "no" | "yes" =
    countNum === 0 ? "no" : countNum > 0 ? "yes" : initialPets.hasPets === "yes" ? "yes" : "";
  const min = minimumPeople(values);
  const districts = city ? (TW_DISTRICTS[city] ?? []) : [];
  const showLegacyNote = initialPets.legacyNote.length > 0;
  const hasStructuredPets =
    hasPets === "yes" &&
    /^[1-9]\d?$/.test(petsCount.trim()) &&
    petsSpecies.length > 0 &&
    petsVaccine !== "" &&
    petsNeuter !== "";
  const petsSummaryLength = hasStructuredPets
    ? formatPetsSummary({
        count: petsCount.trim(),
        species: petsSpecies,
        vaccine: petsVaccine,
        neuter: petsNeuter,
        ...(petsCohabitation ? { cohabitation: petsCohabitation } : {}),
        legacyNote: petsLegacy,
      }).length
    : petsLegacy.trim().length;
  const petsOverLimit =
    hasPets === "yes" && showLegacyNote && petsSummaryLength > MAX_PETS_LENGTH;
  const petsExcess = Math.max(0, petsSummaryLength - MAX_PETS_LENGTH);
  const t = (z: string, e: string) => (en ? e : z);

  useEffect(() => {
    if (hasPets !== "yes") return;
    const input = petsLegacyRef.current;
    if (!input) return;
    if (petsOverLimit) {
      input.setCustomValidity(
        en
          ? `Pet summary with note exceeds ${MAX_PETS_LENGTH} characters (${petsSummaryLength}/${MAX_PETS_LENGTH}). Shorten the note by ${petsExcess} characters.`
          : `寵物摘要含備註超過 ${MAX_PETS_LENGTH} 字上限（目前 ${petsSummaryLength}/${MAX_PETS_LENGTH} 字），請減少 ${petsExcess} 字後再送出。`,
      );
    } else {
      input.setCustomValidity("");
    }
  }, [en, hasPets, petsOverLimit, petsSummaryLength, petsExcess]);

  const toggleSpecies = (key: PetSpeciesKey) => {
    setPetsSpecies((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  return (
    <div
      className={styles.stack}
      onChange={(event) => {
        const el = event.target;
        if (
          (el instanceof HTMLInputElement ||
            el instanceof HTMLSelectElement) &&
          el.name
        ) {
          setValues((old) => ({ ...old, [el.name]: el.value }));
        }
      }}
    >
      {basicFields.map((f) => {
        if (f.key === "city") {
          return (
            <label key={f.key}>
              {t(...f.label)}
              <select
                required
                name="city"
                value={city}
                autoComplete={disableAutoComplete ? "off" : "address-level1"}
                onChange={(e) => {
                  setCity(e.target.value);
                  setDistrict("");
                }}
              >
                <option value="">{t("請選擇縣市", "Select city")}</option>
                {TW_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          );
        }

        if (f.key === "district") {
          return (
            <label key={f.key}>
              {t(...f.label)}
              <select
                required
                name="district"
                value={district}
                disabled={districts.length === 0}
                className={
                  districts.length === 0 ? styles.selectDisabled : undefined
                }
                autoComplete={disableAutoComplete ? "off" : "address-level2"}
                onChange={(e) => setDistrict(e.target.value)}
              >
                <option value="">
                  {districts.length > 0
                    ? t("請選擇行政區", "Select district")
                    : t("請先選擇縣市", "Select city first")}
                </option>
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          );
        }

        if (f.key === "pets") {
          return (
            <fieldset key={f.key} className={styles.petsBox}>
              <legend className={styles.legend}>
                {t("現有寵物狀況", "Current pets")}
              </legend>
              <input type="hidden" name="petsHas" value={hasPets} />
              <label>
                {t("現有寵物數量（0–99 隻）", "Number of current pets (0–99)")}
                <select
                  name="petsCount"
                  required
                  autoComplete={disableAutoComplete ? "off" : undefined}
                  value={petsCount}
                  onChange={(e) => {
                    const nextCount = e.target.value;
                    setPetsCount(nextCount);
                    if (nextCount === "0" || nextCount === "") {
                      setPetsSpecies([]);
                      setPetsVaccine("");
                      setPetsNeuter("");
                      setPetsCohabitation("");
                    }
                  }}
                >
                  <option value="">{t("請選擇數量", "Select count")}</option>
                  {PET_COUNT_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n === "0"
                        ? t("0（無現有寵物）", "0 (No current pets)")
                        : en
                          ? `${n}`
                          : `${n} 隻`}
                    </option>
                  ))}
                </select>
              </label>

              {hasPets === "yes" && (
                <div className={styles.petsDetails}>
                  <fieldset className={styles.subGroup}>
                    <legend className={styles.subLegend}>
                      {t(
                        "寵物種類（可複選）",
                        "Pet species (select all that apply)",
                      )}
                    </legend>
                    <input
                      type="hidden"
                      name="petsSpecies"
                      value={petsSpecies.join(",")}
                    />
                    <div className={styles.choiceGroup}>
                      {PET_SPECIES_OPTIONS.map((option, index) => (
                        <label key={option.key} className={styles.choice}>
                          <input
                            type="checkbox"
                            checked={petsSpecies.includes(option.key)}
                            required={index === 0 && petsSpecies.length === 0}
                            onChange={() => toggleSpecies(option.key)}
                          />
                          <span>{t(...option.label)}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <label>
                    {t("疫苗施打狀態", "Vaccination status")}
                    <select
                      name="petsVaccine"
                      required
                      autoComplete={disableAutoComplete ? "off" : undefined}
                      value={petsVaccine}
                      onChange={(e) =>
                        setPetsVaccine(e.target.value as "" | PetVaccineKey)
                      }
                    >
                      <option value="">{t("請選擇", "Select")}</option>
                      {PET_VACCINE_OPTIONS.map((option) => (
                        <option key={option.key} value={option.key}>
                          {t(...option.label)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    {t("絕育狀態", "Neutering status")}
                    <select
                      name="petsNeuter"
                      required
                      autoComplete={disableAutoComplete ? "off" : undefined}
                      value={petsNeuter}
                      onChange={(e) =>
                        setPetsNeuter(e.target.value as "" | PetNeuterKey)
                      }
                    >
                      <option value="">{t("請選擇", "Select")}</option>
                      {PET_NEUTER_OPTIONS.map((option) => (
                        <option key={option.key} value={option.key}>
                          {t(...option.label)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    {t("共處經驗", "Cohabitation experience")}
                    <select
                      name="petsCohabitation"
                      required
                      autoComplete={disableAutoComplete ? "off" : undefined}
                      value={petsCohabitation}
                      onChange={(e) =>
                        setPetsCohabitation(
                          e.target.value as "" | PetCohabitationKey,
                        )
                      }
                    >
                      <option value="">{t("請選擇", "Select")}</option>
                      {PET_COHABITATION_OPTIONS.map((option) => (
                        <option key={option.key} value={option.key}>
                          {t(...option.label)}
                        </option>
                      ))}
                    </select>
                  </label>

                  {showLegacyNote && (
                    <label>
                      {t(
                        "既有寵物紀錄備註（選填）",
                        "Existing pet note (optional)",
                      )}
                      <input
                        ref={petsLegacyRef}
                        type="text"
                        name="petsLegacy"
                        autoComplete={disableAutoComplete ? "off" : undefined}
                        value={petsLegacy}
                        aria-invalid={petsOverLimit || undefined}
                        aria-describedby={
                          petsOverLimit
                            ? "pets-legacy-error pets-legacy-hint"
                            : "pets-legacy-hint"
                        }
                        onChange={(e) => setPetsLegacy(e.target.value)}
                      />
                      {petsOverLimit && (
                        <small
                          id="pets-legacy-error"
                          role="alert"
                          className={styles.hint}
                          style={{ color: "var(--accent)", fontWeight: 600 }}
                        >
                          {t(
                            `寵物摘要含備註超過 ${MAX_PETS_LENGTH} 字上限（目前 ${petsSummaryLength}/${MAX_PETS_LENGTH} 字），請減少 ${petsExcess} 字後再送出。`,
                            `Pet summary with note exceeds ${MAX_PETS_LENGTH} characters (${petsSummaryLength}/${MAX_PETS_LENGTH}). Shorten the note by ${petsExcess} characters.`,
                          )}
                        </small>
                      )}
                      <small id="pets-legacy-hint" className={styles.hint}>
                        {t(
                          "已保留原先填寫的文字，請補選上方數量與欄位以更新格式。",
                          "Your previous text is preserved. Complete the count and fields above to update.",
                        )}
                      </small>
                    </label>
                  )}
                </div>
              )}
            </fieldset>
          );
        }

        return (
          <label key={f.key}>
            {t(...f.label)}
            {f.values ? (
              <select
                required
                name={f.key}
                defaultValue={initial[f.key] ?? ""}
                autoComplete={disableAutoComplete ? "off" : undefined}
              >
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
                inputMode={
                  f.key === "phone"
                    ? "tel"
                    : f.input === "number"
                      ? "numeric"
                      : undefined
                }
                autoComplete={
                  disableAutoComplete
                    ? "off"
                    : f.key === "phone"
                      ? "tel"
                      : undefined
                }
                min={f.key === "people" ? min : 0}
                max={100}
                maxLength={f.key === "phone" ? 24 : 120}
                aria-describedby={
                  f.key === "people" ? "household-hint" : undefined
                }
              />
            )}
            {f.key === "people" && (
              <small
                id="household-hint"
                aria-live="polite"
                className={styles.hint}
              >
                {t(
                  "依所選成員，含自己至少 " + min + " 人。",
                  "Include yourself. Minimum household size is " + min + ".",
                )}
              </small>
            )}
          </label>
        );
      })}
    </div>
  );
}
