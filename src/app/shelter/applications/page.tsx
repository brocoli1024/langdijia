import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import { label } from "@/features/adoption/labels";
import { transitions } from "@/lib/adoption/state";
import "@/features/forms/forms.css";
export default async function Applications({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  if (!u.shelterId || u.role !== "SHELTER_STAFF") notFound();
  const lang = await formLocale();
  const t = (z: string, e: string) => (lang === "en" ? e : z);
  const q = await searchParams;
  const rows = await db.adoptionApplication.findMany({
    where: {
      pet: { shelterId: u.shelterId },
      status:
        q.status &&
        q.status !== "DRAFT" &&
        Object.keys(transitions).includes(q.status)
          ? q.status
          : { not: "DRAFT" },
      suitabilityScore: { gte: Math.max(0, Math.min(100, Number(q.min) || 0)) },
    },
    include: { pet: true },
    orderBy:
      q.sort === "score"
        ? { suitabilityScore: "desc" }
        : { submittedAt: "desc" },
  });
  return (
    <div className="flow-wrap">
      <h1>{t("領養申請審核", "Application review")}</h1>
      <form className="flow-panel flow-fields">
        <label>
          {t("狀態", "Status")}
          <select name="status" defaultValue={q.status}>
            <option value="">{t("全部", "All")}</option>
            {Object.keys(transitions)
              .filter((s) => s !== "DRAFT")
              .map((s) => (
                <option key={s} value={s}>
                  {label(s, lang)}
                </option>
              ))}
          </select>
        </label>
        <label>
          {t("最低分數", "Minimum score")}
          <input
            type="number"
            name="min"
            min="0"
            max="100"
            defaultValue={q.min ?? 0}
          />
        </label>
        <label>
          {t("排序", "Sort")}
          <select name="sort" defaultValue={q.sort}>
            <option value="time">{t("最新送件", "Newest")}</option>
            <option value="score">{t("評估分數", "Score")}</option>
          </select>
        </label>
        <button>{t("套用", "Apply filters")}</button>
      </form>
      {!rows.length && (
        <p>{t("尚無符合的申請。", "No matching applications.")}</p>
      )}
      {rows.map((a) => (
        <article key={a.id} className="flow-panel">
          <h2>
            <Link href={"/shelter/applications/" + a.id}>
              {localize(a.pet.name)}
            </Link>
          </h2>
          {label(a.status, lang)} · {a.suitabilityScore}/100
        </article>
      ))}
    </div>
  );
}

export const generateMetadata = pageTitle(
  "領養申請管理",
  "Adoption applications",
);
