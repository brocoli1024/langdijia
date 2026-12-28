import { cache } from "react";
import { latestAttempt } from "@/server/application-attempt";
import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { followupLabels } from "@/features/followups/labels";
import Link from "next/link";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import { open } from "@/server/adoption/private-data";
import { readHandoffPlan } from "@/server/handoff";
import { Alternatives } from "@/features/forms/Alternatives";
import { transitionApplication } from "@/features/adoption/actions";
import { HandoffPanel } from "@/features/adoption/HandoffPanel";
import { label } from "@/features/adoption/labels";
import { allowedTransition } from "@/lib/adoption/state";
import "@/features/forms/forms.css";

const requestTime = cache(() => Date.now());

export default async function MyApplications({
  searchParams,
}: {
  searchParams: Promise<{ handoff?: string; case?: string }>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  const lang = await formLocale();
  const en = lang === "en";
  const query = await searchParams;
  const nowMs = requestTime();
  const t = (z: string, e: string) => (en ? e : z);
  const rows = await db.adoptionApplication.findMany({
    where: { userId: u.id },
    include: {
      pet: {
        include: {
          shelter: { select: { name: true } },
          listing: { select: { id: true, ownerId: true, status: true } },
        },
      },
    },
    orderBy: latestAttempt,
  });
  const history = await db.auditLog.findMany({
    where: {
      entity: "application",
      entityId: { in: rows.map((a) => a.id) },
      action: { not: "DENIED_TRANSITION" },
    },
    orderBy: { createdAt: "asc" },
  });
  return (
    <div className="flow-wrap">
      <h1>{t("我的領養申請", "My applications")}</h1>
      <nav className="form-links">
        <Link href="/me/followups">{followupLabels(lang).owner}</Link>
      </nav>
      {!rows.length && (
        <p>
          {t("尚無申請。", "No applications yet.")}{" "}
          <Link href="/discover">{t("認識毛孩", "Discover pets")}</Link>
        </p>
      )}
      {rows.map((a) => {
        const shelterName =
          lang === "en" && a.pet.shelter.name === "會員送養"
            ? "Member listing"
            : localize(a.pet.shelter.name);
        const isMemberRehome = Boolean(
          a.pet.listing?.status === "PUBLISHED" &&
            a.pet.listing.ownerId !== u.id,
        );
        const inHandoff =
          isMemberRehome &&
          a.status === "APPROVED" &&
          a.pet.status === "PENDING";
        const handedOff =
          isMemberRehome &&
          a.status === "APPROVED" &&
          a.pet.status === "ADOPTED";
        const handoffPlan =
          inHandoff || handedOff ? readHandoffPlan(a.handoffPlan) : null;
        return (
          <article className="flow-panel" key={a.id}>
            <h2>{localize(a.pet.name)}</h2>
            <p>
              {label(a.status, lang)} ·{" "}
              {a.createdAt.toLocaleDateString(lang, {
                timeZone: "Asia/Taipei",
              })}
            </p>
            <p>
              {a.pet.listing
                ? t(
                    `送養來源：${shelterName} · 由刊登送養的會員審核與聯繫`,
                    `Source: ${shelterName} · Handled by the rehoming member`,
                  )
                : t(
                    `收容所：${shelterName} · 由工作人員審核與聯繫`,
                    `Shelter: ${shelterName} · Handled by shelter staff`,
                  )}
            </p>
            {["REJECTED", "WITHDRAWN"].includes(a.status) &&
              a.pet.status === "AVAILABLE" &&
              rows.find((x) => x.petId === a.petId)?.id === a.id && (
                <Link href={"/adopt/" + a.petId + "/apply"}>
                  {t("重新申請", "Apply again")}
                </Link>
              )}
            <ol>
              {history
                .filter((h) => h.entityId === a.id)
                .map((h) => (
                  <li key={h.id}>
                    {label(h.action, lang)} ·{" "}
                    {h.createdAt.toLocaleDateString(lang, {
                      timeZone: "Asia/Taipei",
                    })}
                  </li>
                ))}
            </ol>
            {a.status === "DRAFT" && (
              <Link href={"/adopt/" + a.petId + "/apply"}>
                {t("繼續填寫", "Continue draft")}
              </Link>
            )}
            {["NEED_INFO", "REJECTED", "HOME_VISIT"].includes(a.status) &&
              a.reviewerNote && (
                <p>
                  {a.decisionReason && label(a.decisionReason, lang) + " · "}
                  {open<string>(a.reviewerNote)}
                </p>
              )}
            {a.status === "NEED_INFO" && (
              <form action={transitionApplication}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="to" value="IN_REVIEW" />
                <label>
                  {t("補充資料", "Additional information")}
                  <textarea name="note" required maxLength={1500} />
                </label>
                <button>{t("送出補件", "Send information")}</button>
              </form>
            )}
            {allowedTransition(a.status, "WITHDRAWN", "owner") && (
              <details>
                <summary>{t("撤回申請", "Withdraw application")}</summary>
                <form action={transitionApplication}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="to" value="WITHDRAWN" />
                  <button>{t("確認撤回", "Confirm withdrawal")}</button>
                </form>
              </details>
            )}
            {a.status === "REJECTED" && <Alternatives lang={lang} />}
            {handedOff && (
              <nav className="form-links">
                <Link href={"/me/adopted/" + a.petId}>
                  {t("前往領養旅程", "Open adoption journey")}
                </Link>
                <Link href={"/me/adopted/" + a.petId + "/photos"}>
                  {t("成長相簿與分享設定", "Photo album and sharing")}
                </Link>
              </nav>
            )}
            {handoffPlan && (
              <HandoffPanel
                applicationId={a.id}
                revision={a.handoffRevision}
                role="adopter"
                plan={handoffPlan}
                readOnly={handedOff}
                returnTo="/me/applications"
                feedback={query.case === a.id ? query.handoff : undefined}
                en={en}
                nowMs={nowMs}
              />
            )}
          </article>
        );
      })}
    </div>
  );
}

export const generateMetadata = pageTitle("我的申請", "My applications");
