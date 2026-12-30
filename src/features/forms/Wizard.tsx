"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useRouter } from "next/navigation";
import {
  applicationGroups,
  STRUCTURED_PET_HELPER_KEYS,
  tr,
  type Answers,
  type Lang,
} from "./fields";
import {
  careSkillKeys,
  lifestyleGroups,
  requiredLifestyleKeys,
} from "./lifestyle";
import {
  MATCH_DRAFT_VERSION,
  buildLifestyleSubmission,
  clearMatchDraft,
  readMatchDraft,
  stripLegacyLifestyleKeys,
  writeMatchDraft,
} from "@/lib/matching/answers";
import {
  formatPetsSummary,
  parsePetsSummary,
  PET_COHABITATION_OPTIONS,
  PET_COUNT_OPTIONS,
  PET_NEUTER_OPTIONS,
  PET_SPECIES_OPTIONS,
  PET_VACCINE_OPTIONS,
  type PetCohabitationKey,
  type PetNeuterKey,
  type PetSpeciesKey,
  type PetVaccineKey,
} from "@/lib/member-basic";
import {
  crossHintText,
  evaluateCrossContradictions,
} from "@/lib/adoption/scenarios";

import { MATCH_CLIENT_TIMEOUT_MS } from "@/lib/matching/sources";
import {
  saveApplication,
  attachPhoto,
  changeAttachment,
  type AttachPhotoError,
  type AttachPhotoResult,
} from "../adoption/actions";

import {
  adoptionSchema,
  lifestyleSchema,
  minimumPeople,
  clean,
} from "./validation";
import { Alternatives } from "./Alternatives";
import "./forms.css";
const noopSubscribe = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;
export function Wizard({
  lang,
  petId,
  attempt,
  matchOptions,
  matchUserId,
  matchSourceKey,
  matchMode = "rules",
  attachments = [],
  initial = {},
  initialIgnorePreferences = false,
  start = 0,
}: {
  lang: Lang;
  petId?: string;
  attempt?: string;
  matchOptions?: string;
  matchUserId?: string;
  matchSourceKey?: string;
  matchMode?: "llm" | "rules";
  attachments?: { id: string; kind: string }[];
  initial?: Answers;
  initialIgnorePreferences?: boolean;
  start?: number;
}) {
  const t = (z: string, e: string) => (lang === "en" ? e : z);
  const groups = petId ? applicationGroups : lifestyleGroups;
  const matchDraftEnabled = Boolean(!petId && matchUserId && matchSourceKey);
  const [step, setStep] = useState(start),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [screened, setScreened] = useState(false),
    [dirty, setDirty] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [ignore, setIgnore] = useState(initialIgnorePreferences);
  const [detailsOpen, setDetailsOpen] = useState(initialIgnorePreferences);
  const [matchDraftNotice, setMatchDraftNotice] = useState("");
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const inFlight = useRef(false);
  const draftHydrated = useRef(!matchDraftEnabled);
  const [draftReady, setDraftReady] = useState(!matchDraftEnabled);
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    getClientHydrated,
    getServerHydrated,
  );
  const adoptionReady = !petId || hydrated;
  const router = useRouter();
  const safeInitial = petId ? initial : stripLegacyLifestyleKeys(initial);
  const parsedInitPets = parsePetsSummary(safeInitial.pets);
  const initPetsCount =
    safeInitial.petsCount !== undefined && safeInitial.petsCount !== ""
      ? safeInitial.petsCount
      : parsedInitPets.hasPets === "no"
        ? "0"
        : parsedInitPets.count || "";
  const defaultValues: Answers = petId
    ? {
        ...safeInitial,
        ...(initPetsCount === "0"
          ? { petsCount: "0", pets: "無" }
          : {}),
      }
    : {
        ...(safeInitial.appearance === undefined ? { appearance: "1" } : {}),
        ...safeInitial,
      };
  const initialDefaultsRef = useRef<Answers>(defaultValues);
  const { register, control, getValues, setValue, reset } = useForm<Answers>({
    defaultValues,
  });
  const values = useWatch({ control });
  const [parsedInitialPets] = useState(() => parsePetsSummary(initial.pets));
  const [wizardPetsCount, setWizardPetsCount] = useState(() => {
    if (initial.petsCount !== undefined && initial.petsCount !== "") {
      return initial.petsCount;
    }
    if (parsedInitialPets.hasPets === "no") return "0";
    if (parsedInitialPets.count) return parsedInitialPets.count;
    return "";
  });
  const [wizardPetsSpecies, setWizardPetsSpecies] = useState<PetSpeciesKey[]>(
    () => {
      if (initial.petsSpecies) {
        return initial.petsSpecies
          .split(",")
          .filter(Boolean) as PetSpeciesKey[];
      }
      return parsedInitialPets.species;
    },
  );
  const [wizardPetsVaccine, setWizardPetsVaccine] = useState<
    "" | PetVaccineKey
  >(() => (initial.petsVaccine as PetVaccineKey) || parsedInitialPets.vaccine);
  const [wizardPetsNeuter, setWizardPetsNeuter] = useState<"" | PetNeuterKey>(
    () => (initial.petsNeuter as PetNeuterKey) || parsedInitialPets.neuter,
  );
  const [wizardPetsCohabitation, setWizardPetsCohabitation] = useState<
    "" | PetCohabitationKey
  >(
    () =>
      (initial.petsCohabitation as PetCohabitationKey) ||
      parsedInitialPets.cohabitation ||
      "",
  );
  const [wizardPetsLegacy] = useState(parsedInitialPets.legacyNote);
  const syncStructuredPets = (next: {
    count: string;
    species: PetSpeciesKey[];
    vaccine: "" | PetVaccineKey;
    neuter: "" | PetNeuterKey;
    cohabitation: "" | PetCohabitationKey;
  }) => {
    const isZero = next.count === "0";
    const cleared = isZero
      ? {
          count: "0",
          species: [] as PetSpeciesKey[],
          vaccine: "" as const,
          neuter: "" as const,
          cohabitation: "" as const,
        }
      : next;
    setValue("petsCount", cleared.count);
    setValue("petsSpecies", cleared.species.join(","));
    setValue("petsVaccine", cleared.vaccine);
    setValue("petsNeuter", cleared.neuter);
    setValue("petsCohabitation", cleared.cohabitation);
    if (isZero) {
      setWizardPetsSpecies([]);
      setWizardPetsVaccine("");
      setWizardPetsNeuter("");
      setWizardPetsCohabitation("");
      setValue("pets", "無");
    } else if (
      /^[1-9]\d?$/.test(cleared.count) &&
      cleared.species.length > 0 &&
      cleared.vaccine &&
      cleared.neuter &&
      cleared.cohabitation
    ) {
      setValue(
        "pets",
        formatPetsSummary({
          count: cleared.count,
          species: cleared.species,
          vaccine: cleared.vaccine,
          neuter: cleared.neuter,
          cohabitation: cleared.cohabitation,
          legacyNote: wizardPetsLegacy,
        }),
      );
    } else {
      setValue("pets", "");
    }
    setDirty(true);
  };
  const crossHints = useMemo(
    () =>
      petId && dirty
        ? evaluateCrossContradictions(values as Record<string, string | undefined>)
        : [],
    [petId, dirty, values],
  );
  const form = useRef<HTMLFormElement>(null);
  const autosaves = useRef(Promise.resolve(true));
  const stopping = useRef(false);
  const [uploaded, setUploaded] = useState(attachments);
  const picker = useRef<HTMLInputElement>(null);
  const uploadBtn = useRef<HTMLButtonElement>(null);
  const kind = useRef<HTMLSelectElement>(null);
  const hasHomePhoto = uploaded.some((a) => a.kind === "HOME_PHOTO");
  const [draft, setDraft] = useState<"idle" | "pending" | "saved" | "failed">(
    "idle",
  );
  const revision = useRef(0);
  const snapshot = petId ? JSON.stringify(clean(values as Answers)) : "";
  const matchSnapshot = useMemo(
    () =>
      matchDraftEnabled
        ? JSON.stringify(buildLifestyleSubmission(values as Answers))
        : "",
    [matchDraftEnabled, values],
  );
  useEffect(() => {
    if (!matchDraftEnabled || !matchUserId || !matchSourceKey) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      let storage: Storage | null = null;
      try {
        storage = window.localStorage;
      } catch {
        draftHydrated.current = true;
        setStorageUnavailable(true);
        setDraftReady(true);
        return;
      }
      const loaded = readMatchDraft(storage, matchUserId, matchSourceKey);
      draftHydrated.current = true;
      if (loaded.status === "unavailable") {
        setStorageUnavailable(true);
        setDraftReady(true);
        return;
      }
      if (loaded.status === "invalid") {
        setMatchDraftNotice(
          lang === "en"
            ? "An outdated or invalid local draft was cleared. Loaded saved answers instead."
            : "偵測到舊版或無效的本機草稿，已自動清除並改為載入已保存答案。",
        );
        setDraftReady(true);
        return;
      }
      if (loaded.status === "ok") {
        reset({
          ...initialDefaultsRef.current,
          ...loaded.draft.answers,
        });
        setIgnore(loaded.draft.ignorePreferences);
        if (loaded.draft.ignorePreferences) setDetailsOpen(true);
        setStep(loaded.draft.step);
        setMatchDraftNotice(
          lang === "en"
            ? "Restored your unsubmitted draft and preference toggle from this browser."
            : "已還原此瀏覽器中尚未送出的問卷草稿與偏好開關。",
        );
      }
      setDraftReady(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [matchDraftEnabled, matchUserId, matchSourceKey, lang, reset]);
  useEffect(() => {
    if (!matchDraftEnabled || !matchUserId || !matchSourceKey) return;
    if (!draftHydrated.current || !dirty || stopping.current) return;
    let ok = false;
    try {
      ok = writeMatchDraft(window.localStorage, {
        version: MATCH_DRAFT_VERSION,
        userId: matchUserId,
        sourceKey: matchSourceKey,
        answers: JSON.parse(matchSnapshot) as Answers,
        ignorePreferences: ignore,
        step,
        updatedAt: Date.now(),
      });
    } catch {
      ok = false;
    }
    if (!ok) {
      const timer = setTimeout(() => setStorageUnavailable(true), 0);
      return () => clearTimeout(timer);
    }
  }, [
    matchDraftEnabled,
    matchUserId,
    matchSourceKey,
    matchSnapshot,
    ignore,
    step,
    dirty,
  ]);
  useEffect(() => {
    if (!petId || !dirty) return;
    let active = true;
    const version = ++revision.current;
    const pending = setTimeout(() => setDraft("pending"), 0);
    const timer = setTimeout(() => {
      if (stopping.current) return;

      autosaves.current = autosaves.current
        .catch(() => false)
        .then(() => saveApplication(petId, attempt, JSON.parse(snapshot), step))
        .catch(() => false)
        .then((ok) => {
          if (active && revision.current === version)
            setDraft(ok ? "saved" : "failed");
          return ok;
        });
    }, 450);
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(pending);
    };
  }, [snapshot, step, petId, dirty, attempt]);
  useEffect(() => {
    if (draft !== "pending" && draft !== "failed") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft]);
  async function save(submit = false) {
    if (!petId) return false;
    const version = revision.current;
    const data = clean(getValues());
    if (!submit) setDraft("pending");
    const queued = autosaves.current
      .then(() => saveApplication(petId, attempt, data, step, submit))
      .catch(() => false);
    autosaves.current = queued;
    const ok = await queued;
    if (!submit && version === revision.current)
      setDraft(ok ? "saved" : "failed");
    return ok;
  }
  async function next() {
    setNotice("");
    if (busy || inFlight.current) return;
    const data = petId
      ? clean(getValues())
      : buildLifestyleSubmission(getValues());
    const min = minimumPeople(data);
    if (petId && step === 3 && Number(data.people) < min) {
      setNotice(
        t(
          "依所選成員，含自己至少需 " + min + " 人。請確認人數或成員。",
          "Including you, this household needs at least " + min + " people.",
        ),
      );
      form.current?.querySelector<HTMLInputElement>('[name="people"]')?.focus();
      return;
    }
    if (!form.current?.reportValidity() || stopping.current) return;
    if (
      petId &&
      step === 0 &&
      ["adult", "housing", "updates"].some((k) => data[k] !== "1")
    ) {
      setScreened(true);
      return;
    }
    if (petId) {
      const result = adoptionSchema.safeParse(data);
      if (!result.success) {
        const keys = new Set(result.error.issues.map((issue) => issue.path[0]));
        const finalStep = step === groups.length - 1;
        const index = groups.findIndex(
          (group, i) =>
            (finalStep || i === step) &&
            group.fields.some((field) => keys.has(field.key)),
        );
        if (index >= 0) {
          const field = groups[index].fields.find((field) =>
            keys.has(field.key),
          )!;
          const message =
            field.key === "signature"
              ? t(
                  "電子簽名必須與第 3 步的姓名完全相同。",
                  "Enter the exact name from step 3.",
                )
              : field.input === "tel"
                ? t(
                    "電話需為 6 至 24 字元，可包含數字、空格、加號、括號及連字號。",
                    "Enter a phone number with 6–24 characters.",
                  )
                : field.input === "email"
                  ? t("請確認電子郵件格式。", "Check the email address.")
                  : t("請確認此欄位已正確填寫。", "Check this field.");
          setStep(index);
          setNotice(tr(field.label, lang) + " · " + message);
          requestAnimationFrame(() => {
            const element = form.current?.elements.namedItem(field.key);
            if (
              element instanceof HTMLInputElement ||
              element instanceof HTMLTextAreaElement ||
              element instanceof HTMLSelectElement
            ) {
              element.focus();
              element.scrollIntoView({ block: "center" });
              element.setCustomValidity(message);
              element.reportValidity();
              element.setCustomValidity("");
            }
          });
          return;
        }
        if (finalStep) {
          setNotice(t("請重新載入草稿。", "Reload the draft."));
          return;
        }
      }
    }
    if (
      petId &&
      (step === 4 || step === groups.length - 1) &&
      !hasHomePhoto
    ) {
      if (step !== 4) setStep(4);
      setNotice(
        t(
          "請先成功上傳至少一張住家照片（房東同意書不計入），才能繼續或送出申請。",
          "Upload at least one home photo (landlord consent does not count) before continuing or submitting.",
        ),
      );
      requestAnimationFrame(() => {
        uploadBtn.current?.focus();
        uploadBtn.current?.scrollIntoView({ block: "center" });
      });
      return;
    }
    if (petId && step === 5) {
      if (wizardPetsCount === "") {
        setNotice(
          t(
            "請先選擇現有寵物數量（0–99 隻）。",
            "Please select the number of current pets (0–99).",
          ),
        );
        form.current
          ?.querySelector<HTMLSelectElement>('[name="petsCount"]')
          ?.focus();
        return;
      }
      if (
        Number(wizardPetsCount) > 0 &&
        (wizardPetsSpecies.length === 0 ||
          !wizardPetsVaccine ||
          !wizardPetsNeuter ||
          !wizardPetsCohabitation)
      ) {
        setNotice(
          t(
            "現有寵物數量大於 0 時，請補選種類、疫苗、絕育與共處經驗。",
            "When current pets > 0, select species, vaccination, neutering, and cohabitation experience.",
          ),
        );
        return;
      }
    }
    if (step < groups.length - 1) {
      setStep(step + 1);
      setDirty(true);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    stopping.current = true;
    let navigating = false;
    try {
      if (petId) {
        if (!(await save(true))) {
          setNotice(
            t(
              "暫時無法送件，請確認毛孩狀態及已上傳至少一張住家照片。",
              "Unable to submit. Check the pet’s availability and that at least one home photo is uploaded.",
            ),
          );
          return;
        }
        navigating = true;
        router.replace("/me/applications");
      } else {
        setNeedsLogin(false);
        const showInvalid = (keys: unknown[]) => {
          const group = groups.findIndex((g) =>
            g.fields.some((f) => keys.includes(f.key)),
          );
          if (group >= 0) setStep(group);
          setNotice(
            t(
              "請確認標示為必填的題目，並從選單選擇有效答案。",
              "Check the required questions and select a valid answer.",
            ),
          );
        };
        const checked = lifestyleSchema.safeParse(data);
        if (!checked.success) {
          showInvalid(checked.error.issues.map((i) => i.path[0]));
          return;
        }
        setNotice(
          matchMode === "llm"
            ? t(
                "AI 配對中…（評分與說明最長約 1–2 分鐘，請勿重複送出）",
                "AI matching in progress… (scoring and notes may take up to 1–2 minutes; please do not submit again)",
              )
            : t(
                "規則配對中…（正在整理結果，請勿重複送出）",
                "Rules-based matching in progress… (please do not submit again)",
              ),
        );
        const controller = new AbortController();
        const timer = setTimeout(
          () => controller.abort(),
          MATCH_CLIENT_TIMEOUT_MS,
        );
        let response: Response;
        try {
          response = await fetch(
            ignore ? "/api/match?preferences=ignore" : "/api/match",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(checked.data),
              signal: controller.signal,
            },
          );
        } finally {
          clearTimeout(timer);
        }
        if (response.status === 401) {
          setNeedsLogin(true);
          setNotice(
            t(
              "登入已逾時。請在新分頁登入，再回來按「查看配對」。",
              "Your session expired. Sign in in a new tab, then return and submit again.",
            ),
          );
          return;
        }
        if (response.status === 422) {
          const invalid = await response.json();
          showInvalid(invalid.fields ?? []);
          return;
        }
        if (!response.ok) throw new Error("Match unavailable");
        const { id } = (await response.json()) as { id: string };
        if (matchDraftEnabled && matchUserId && matchSourceKey) {
          try {
            clearMatchDraft(window.localStorage, matchUserId, matchSourceKey);
          } catch {
            // Ignore cleanup errors after the server has saved the result.
          }
        }
        navigating = true;
        setNotice(
          t(
            "已自動保存配對結果，正在開啟結果頁…",
            "Saved your match automatically. Opening results…",
          ),
        );
        router.push("/match/result/" + encodeURIComponent(id) + "?saved=1");
      }
    } catch (err) {
      const timedOut =
        err instanceof Error &&
        (err.name === "AbortError" || err.name === "TimeoutError");
      setNotice(
        petId
          ? t("儲存失敗，請再試一次。", "Could not save. Please try again.")
          : timedOut
            ? t(
                "配對等待逾時，已保留你的答案，請再按一次「查看配對」重試。",
                "Matching timed out. Your answers are preserved; select See matches to retry.",
              )
            : t(
                "暫時無法取得配對結果。答案仍在此頁，請稍後再按「查看配對」。",
                "Matching is temporarily unavailable. Your answers are still here. Please try again.",
              ),
      );
    } finally {
      if (!navigating) {
        inFlight.current = false;
        setBusy(false);
      }
      stopping.current = false;
    }
  }
  async function change(id: string, file?: File) {
    if (
      busy ||
      (!file &&
        !window.confirm(t("確定刪除此附件？", "Delete this attachment?")))
    )
      return;
    if (file && file.size > 4000000) {
      setNotice(t("圖片不可超過 4 MB。", "Maximum size is 4 MB."));
      return;
    }
    const fd = file ? new FormData() : null;
    if (file) fd?.set("file", file);
    setBusy(true);
    try {
      if (!(await changeAttachment(id, fd))) throw Error();
      if (!file) setUploaded((old) => old.filter((a) => a.id !== id));
      setNotice(
        file
          ? t("已更換附件。", "Attachment replaced.")
          : t("已刪除附件。", "Attachment deleted."),
      );
    } catch {
      setNotice(
        t(
          "操作未確認，請重新整理檢查附件。",
          "Could not confirm the change. Refresh to check.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  async function upload(files: File[]) {
    if (!petId || busy || !files.length) return;
    if (files.length + uploaded.length > 6) {
      setNotice(
        t(
          "超過六張上限，請重新選擇。",
          "Select fewer files. Six attachments maximum.",
        ),
      );
      return;
    }
    const type = kind.current?.value ?? "HOME_PHOTO";
    setBusy(true);
    setNotice(t("上傳中…", "Uploading…"));
    try {
      if (!(await save())) {
        setNotice(
          t(
            "無法儲存草稿，請確認網路或重新整理頁面後再重新選擇檔案。",
            "Could not save the draft. Check your connection or refresh the page, then select your files to retry.",
          ),
        );
        return;
      }
      const failures: Record<AttachPhotoError, string[]> = {
        INVALID_IMAGE: [],
        STORAGE_FAILED: [],
        DRAFT_UNAVAILABLE: [],
        LIMIT_REACHED: [],
      };
      for (const f of files) {
        const fd = new FormData();
        fd.set("kind", type);
        fd.set("file", f);
        const result: AttachPhotoResult =
          f.size === 0 || f.size > 4000000
            ? { ok: false, error: "INVALID_IMAGE" }
            : await attachPhoto(petId, attempt, fd).catch((err) => {
                if (isNextRedirect(err)) throw err;
                return { ok: false, error: "STORAGE_FAILED" } as const;
              });
        if (result.ok) {
          setUploaded((old) => [...old, result.attachment]);
        } else {
          failures[result.error].push(f.name);
          if (
            result.error === "DRAFT_UNAVAILABLE" ||
            result.error === "LIMIT_REACHED"
          )
            break;
        }
      }
      const messages: string[] = [];
      if (failures.INVALID_IMAGE.length)
        messages.push(
          t(
            "以下檔案不是有效的 JPG、PNG 或 WebP 圖片，或超過 4 MB，請重新轉存或改選其他圖片後重試：",
            "These files are not valid JPG, PNG, or WebP images or exceed 4 MB. Re-export or choose another image and retry: ",
          ) + failures.INVALID_IMAGE.join(", "),
        );
      if (failures.STORAGE_FAILED.length)
        messages.push(
          t(
            "圖片儲存服務或網路暫時異常，請確認連線後重新選擇以下檔案重試：",
            "Image storage or network failed. Check your connection, then select these files to retry: ",
          ) + failures.STORAGE_FAILED.join(", "),
        );
      if (failures.DRAFT_UNAVAILABLE.length)
        messages.push(
          t(
            "目前草稿已無法編輯或狀態已變更，請重新整理頁面確認草稿後再重試。",
            "This draft is no longer available. Refresh the page to check your draft, then try again.",
          ),
        );
      if (failures.LIMIT_REACHED.length)
        messages.push(
          t(
            "附件已達六張上限，請先刪除不需要的附件後再重新選擇檔案。",
            "Attachment limit reached (6 maximum). Delete an existing attachment before uploading more.",
          ),
        );
      setNotice(
        messages.length
          ? messages.join(" ")
          : t("已儲存至草稿。", "Saved to draft."),
      );
    } catch (err) {
      if (isNextRedirect(err)) throw err;
      setNotice(
        t(
          "無法儲存草稿，請確認網路或重新整理頁面後再重新選擇檔案。",
          "Could not save the draft. Check your connection or refresh the page, then select your files to retry.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  if (!adoptionReady || !draftReady)
    return (
      <section className="flow-panel">
        <p className="flow-match-hint" role="status" aria-live="polite">
          {petId
            ? t(
                "正在載入領養申請表單…",
                "Loading adoption application form…",
              )
            : t("正在載入配對問卷…", "Loading matching questionnaire…")}
        </p>
        {petId && (
          <noscript className="flow-match-hint">
            {t(
              "此領養申請表單需要啟用 JavaScript 才能填寫與儲存草稿。",
              "JavaScript is required to complete this adoption application and save drafts.",
            )}
          </noscript>
        )}
      </section>
    );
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
  const skillFields = !petId
    ? current.fields.filter((f) => careSkillKeys.has(f.key))
    : [];
  const regularFields = (
    skillFields.length
      ? current.fields.filter((f) => !careSkillKeys.has(f.key))
      : current.fields
  ).filter((f) => !petId || !STRUCTURED_PET_HELPER_KEYS.has(f.key));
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
      {!petId && (
        <details
          className="flow-match-summary"
          open={detailsOpen}
          onToggle={(e) => setDetailsOpen(e.currentTarget.open)}
        >
          <summary className="flow-match-toggle">
            <span className="flow-match-title">
              {t("本次配對條件", "Filters for this match")}
            </span>
            <span className="flow-match-status">
              {ignore
                ? t("僅依問卷配對", "Questionnaire only")
                : matchOptions
                  ? t("已套用儲存偏好", "Saved preferences active")
                  : t("無儲存條件", "No saved filters")}
            </span>
          </summary>
          <div className="flow-match-body">
            <p className="flow-match-detail">
              {matchOptions ||
                t("沒有儲存的必要條件", "No saved restrictions")}
            </p>
            <label className="flow-check-row">
              <input
                type="checkbox"
                checked={ignore}
                onChange={(e) => {
                  setIgnore(e.target.checked);
                  setDirty(true);
                }}
              />
              <span>
                {t(
                  "本次只依問卷配對，忽略已儲存的篩選條件與滑卡偏好",
                  "Use questionnaire answers only. Ignore saved filters and swipe preferences.",
                )}
              </span>
            </label>
            <p className="flow-match-hint">
              {t(
                "已帶入的問卷答案仍會使用，可逐題修改。這個選項不會更動已儲存的偏好。",
                "Prefilled answers still count and can be edited. Your saved preferences stay unchanged.",
              )}
            </p>
          </div>
        </details>
      )}
      {!petId && (
        <p className="flow-match-hint">
          {storageUnavailable
            ? t(
                "此瀏覽器無法使用本機儲存，未送出的草稿無法暫存；離開頁面將不會保留變更。",
                "Browser storage is unavailable. Unsubmitted drafts cannot be saved locally and will be lost if you leave.",
              )
            : t(
                "未送出的問卷草稿與偏好開關僅依目前帳號暫存於此瀏覽器（不會同步至其他裝置）；送出後會正式保存。",
                "Unsubmitted answers and the preference toggle are saved only in this browser for the current account (not synced across devices) until you submit.",
              )}
        </p>
      )}
      {!petId && matchDraftNotice && (
        <p className="flow-notice" role="status" aria-live="polite">
          {matchDraftNotice}
        </p>
      )}
      <h2>{tr(current.title, lang)}</h2>
      <form
        ref={form}
        onChange={(event) => {
          if (!event.target.getAttribute("name")) return;
          setDirty(true);
          if (petId) setNotice("");
        }}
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
                .filter((f) => !STRUCTURED_PET_HELPER_KEYS.has(f.key))
                .map((f) => (
                  <div key={f.key}>
                    <dt>{tr(f.label, lang)}</dt>
                    <dd>{formatAnswer(f, getValues(f.key), lang)}</dd>
                  </div>
                ))}
            </dl>
          </details>
        )}
        {petId && step === groups.length - 1 && (
          <p>
            {t("請親自輸入第 3 步的姓名", "Sign using the name from step 3")}{" "}
            <strong>{values.name}</strong>
          </p>
        )}
        <div className="flow-fields">
          {regularFields.map((f) => {
            if (petId && f.key === "pets") {
              const petCountNum = /^\d+$/.test(wizardPetsCount)
                ? Number(wizardPetsCount)
                : -1;
              return (
                <fieldset key={f.key} className="flow-skill-group">
                  <legend>{t("現有寵物狀況", "Current pets")}</legend>
                  <label>
                    {t(
                      "現有寵物數量（0–99 隻）",
                      "Number of current pets (0–99)",
                    )}
                    <select
                      name="petsCount"
                      required
                      value={wizardPetsCount}
                      onChange={(e) => {
                        const nextCount = e.target.value;
                        setWizardPetsCount(nextCount);
                        syncStructuredPets({
                          count: nextCount,
                          species: wizardPetsSpecies,
                          vaccine: wizardPetsVaccine,
                          neuter: wizardPetsNeuter,
                          cohabitation: wizardPetsCohabitation,
                        });
                      }}
                    >
                      <option value="">
                        {t("請選擇數量", "Select count")}
                      </option>
                      {PET_COUNT_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n === "0"
                            ? t("0（無現有寵物）", "0 (No current pets)")
                            : lang === "en"
                              ? `${n}`
                              : `${n} 隻`}
                        </option>
                      ))}
                    </select>
                  </label>
                  {petCountNum > 0 && (
                    <div className="flow-fields">
                      <fieldset className="flow-skill-group">
                        <legend>
                          {t(
                            "寵物種類（可複選）",
                            "Pet species (select all that apply)",
                          )}
                        </legend>
                        <div className="flow-skill-grid">
                          {PET_SPECIES_OPTIONS.map((opt, index) => (
                            <label key={opt.key} className="flow-skill-option">
                              <input
                                type="checkbox"
                                checked={wizardPetsSpecies.includes(opt.key)}
                                required={
                                  index === 0 && wizardPetsSpecies.length === 0
                                }
                                onChange={() => {
                                  const nextSpecies = wizardPetsSpecies.includes(
                                    opt.key,
                                  )
                                    ? wizardPetsSpecies.filter(
                                        (item) => item !== opt.key,
                                      )
                                    : [...wizardPetsSpecies, opt.key];
                                  setWizardPetsSpecies(nextSpecies);
                                  syncStructuredPets({
                                    count: wizardPetsCount,
                                    species: nextSpecies,
                                    vaccine: wizardPetsVaccine,
                                    neuter: wizardPetsNeuter,
                                    cohabitation: wizardPetsCohabitation,
                                  });
                                }}
                              />
                              <span>{tr(opt.label, lang)}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <label>
                        {t("疫苗施打狀態", "Vaccination status")}
                        <select
                          name="petsVaccine"
                          required
                          value={wizardPetsVaccine}
                          onChange={(e) => {
                            const nextVal = e.target.value as "" | PetVaccineKey;
                            setWizardPetsVaccine(nextVal);
                            syncStructuredPets({
                              count: wizardPetsCount,
                              species: wizardPetsSpecies,
                              vaccine: nextVal,
                              neuter: wizardPetsNeuter,
                              cohabitation: wizardPetsCohabitation,
                            });
                          }}
                        >
                          <option value="">{t("請選擇", "Select")}</option>
                          {PET_VACCINE_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {tr(opt.label, lang)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {t("絕育狀態", "Neutering status")}
                        <select
                          name="petsNeuter"
                          required
                          value={wizardPetsNeuter}
                          onChange={(e) => {
                            const nextVal = e.target.value as "" | PetNeuterKey;
                            setWizardPetsNeuter(nextVal);
                            syncStructuredPets({
                              count: wizardPetsCount,
                              species: wizardPetsSpecies,
                              vaccine: wizardPetsVaccine,
                              neuter: nextVal,
                              cohabitation: wizardPetsCohabitation,
                            });
                          }}
                        >
                          <option value="">{t("請選擇", "Select")}</option>
                          {PET_NEUTER_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {tr(opt.label, lang)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {t("共處經驗", "Cohabitation experience")}
                        <select
                          name="petsCohabitation"
                          required
                          value={wizardPetsCohabitation}
                          onChange={(e) => {
                            const nextVal = e.target
                              .value as "" | PetCohabitationKey;
                            setWizardPetsCohabitation(nextVal);
                            syncStructuredPets({
                              count: wizardPetsCount,
                              species: wizardPetsSpecies,
                              vaccine: wizardPetsVaccine,
                              neuter: wizardPetsNeuter,
                              cohabitation: nextVal,
                            });
                          }}
                        >
                          <option value="">{t("請選擇", "Select")}</option>
                          {PET_COHABITATION_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {tr(opt.label, lang)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  <input type="hidden" {...register(f.key)} />
                  {wizardPetsLegacy && (
                    <p className="flow-skill-hint">
                      {t(
                        "既有寵物備註（唯讀保留）：",
                        "Previous pet note (read-only): ",
                      )}
                      <span>{wizardPetsLegacy}</span>
                    </p>
                  )}
                </fieldset>
              );
            }
            return (
            <label key={f.key}>
              {f.input === "checkbox" ? (
                <>
                  <input
                    type="checkbox"
                    name={f.key}
                    checked={values[f.key] === "1"}
                    required={
                      petId ? !f.optional : requiredLifestyleKeys.has(f.key)
                    }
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
                  {!petId && requiredLifestyleKeys.has(f.key) && (
                    <small className="flow-required">
                      {t("必填", "Required")}
                    </small>
                  )}
                  {f.values ? (
                    <select
                      name={f.key}
                      value={values[f.key] ?? ""}
                      required={
                        petId ? !f.optional : requiredLifestyleKeys.has(f.key)
                      }
                      onChange={(e) => {
                        setValue(f.key, e.target.value, {
                          shouldDirty: true,
                          shouldTouch: true,
                        });
                        setDirty(true);
                      }}
                    >
                      <option value="">
                        {t("請選擇", "Choose an option")}
                      </option>
                      {f.values.map((v, i) => (
                        <option key={i} value={String(i)}>
                          {tr(v, lang)}
                        </option>
                      ))}
                    </select>
                  ) : f.input === "textarea" ? (
                    <textarea
                      {...register(f.key)}
                      required={
                        petId ? !f.optional : requiredLifestyleKeys.has(f.key)
                      }
                      maxLength={1500}
                    />
                  ) : (
                    <input
                      {...register(f.key)}
                      type={f.input}
                      required={
                        petId ? !f.optional : requiredLifestyleKeys.has(f.key)
                      }
                      min={f.key === "people" ? 1 : 0}
                      max={["alone", "home"].includes(f.key) ? 24 : 100}
                      maxLength={f.input === "tel" ? 24 : 120}
                    />
                  )}
                </>
              )}
            </label>
            );
          })}
        </div>
        {petId && crossHints.length > 0 && (
          <aside
            className="flow-notice flow-warning"
            role="note"
            aria-live="polite"
          >
            <strong>
              {t(
                "交叉矛盾與風險提醒（僅供參考，最終由人員裁定）：",
                "Cross-field consistency & risk notes (guidance only; staff decide):",
              )}
            </strong>
            <ul>
              {crossHints.map((hint) => (
                <li key={hint.code}>{crossHintText(hint, lang)}</li>
              ))}
            </ul>
          </aside>
        )}
        {skillFields.length > 0 && (
          <fieldset className="flow-skill-group">
            <legend>
              {t(
                "你能提供哪些照顧？（選填，可複選）",
                "Which care tasks can you handle? (Optional, select all that apply)",
              )}
            </legend>
            <p className="flow-skill-hint">
              {t(
                "勾選你願意或有經驗的項目，幫助我們推薦照護需求相符的毛孩。",
                "Select any care tasks you are comfortable with so we can match pets with compatible needs.",
              )}
            </p>
            <div className="flow-skill-grid">
              {skillFields.map((f) => (
                <label key={f.key} className="flow-skill-option">
                  <input
                    type="checkbox"
                    name={f.key}
                    checked={values[f.key] === "1"}
                    onChange={(e) => {
                      setValue(f.key, e.target.checked ? "1" : "0");
                      setDirty(true);
                    }}
                  />
                  <span>{tr(f.label, lang)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {petId && step === 4 && (
          <fieldset>
            <legend>
              {t(
                "環境照片（至少 1 張必填）與房東同意書（選填）",
                "Home photos (at least 1 required) and landlord consent (optional)",
              )}
            </legend>
            <select aria-label={t("附件種類", "Attachment type")} ref={kind}>
              <option value="HOME_PHOTO">{t("住家照片", "Home photo")}</option>
              <option value="LANDLORD_CONSENT">
                {t("房東同意書", "Landlord consent")}
              </option>
            </select>
            <p>
              {t(
                "可多選，選取後自動上傳。每張限 4 MB，支援 JPG、PNG、WebP。",
                "Select one or more files to upload automatically. JPG, PNG or WebP, up to 4 MB each.",
              )}
            </p>
            <input
              hidden
              ref={picker}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void upload(files);
              }}
            />
            <button
              ref={uploadBtn}
              type="button"
              disabled={busy || uploaded.length >= 6}
              onClick={() => picker.current?.click()}
            >
              {t("選擇圖片並上傳", "Choose images to upload")}
            </button>
            <p>
              {t("已上傳", "Uploaded")} {uploaded.length}/6
            </p>
            <ul>
              {uploaded.map((a, i) => (
                <li key={a.id}>
                  <a
                    target="_blank"
                    rel="noopener"
                    href={"/api/adoption/attachments/" + a.id}
                  >
                    {a.kind === "HOME_PHOTO"
                      ? t("住家照片", "Home photo")
                      : t("房東同意書", "Landlord consent")}{" "}
                    {i + 1} · {t("查看", "View")}
                  </a>{" "}
                  <input
                    hidden
                    id={"replace-" + a.id}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void change(a.id, file);
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={
                      t("更換附件", "Replace attachment") + " " + (i + 1)
                    }
                    onClick={() =>
                      document.getElementById("replace-" + a.id)?.click()
                    }
                  >
                    {t("更換", "Replace")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={
                      t("刪除附件", "Delete attachment") + " " + (i + 1)
                    }
                    onClick={() => void change(a.id)}
                  >
                    {t("刪除", "Delete")}
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {petId && draft !== "idle" && (
          <p aria-live="polite">
            {draft === "pending"
              ? t("正在儲存草稿…", "Saving draft…")
              : draft === "saved"
                ? t("最新變更已儲存。", "Changes saved.")
                : t(
                    "草稿尚未儲存。請確認網路，再按「儲存草稿」。",
                    "Unsaved changes. Check your connection and select Save draft.",
                  )}
          </p>
        )}
        <p role="status" aria-live="polite">
          {notice}{" "}
          {needsLogin && (
            <a href="/auth/login" target="_blank" rel="noopener noreferrer">
              {t("開啟登入頁", "Open sign-in page")}
            </a>
          )}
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
          <button
            className="flow-primary"
            disabled={busy}
            aria-busy={busy}
            type="submit"
          >
            {busy && !petId && step === groups.length - 1
              ? matchMode === "llm"
                ? t("AI 配對中…", "AI matching…")
                : t("規則配對中…", "Rules matching…")
              : step < groups.length - 1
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
function isNextRedirect(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "digest" in err &&
    typeof (err as { digest?: unknown }).digest === "string" &&
    (err as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}
function formatAnswer(f: Field, v: string | undefined, l: Lang) {
  if (f.input === "checkbox")
    return v === "1" ? tr(["是", "Yes"], l) : tr(["否", "No"], l);
  if (v === undefined || v === "") return "—";
  return f.values?.[Number(v)] ? tr(f.values[Number(v)], l) : v;
}
