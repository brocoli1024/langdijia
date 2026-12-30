import { cache } from "react";
import { recordLabel } from "@/server/recordLabel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { open } from "@/server/adoption/private-data";
import { readHandoffPlan } from "@/server/handoff";
import { formLocale } from "@/features/forms/locale";
import { applicationGroups, tr, type Answers } from "@/features/forms/fields";
import { label } from "@/features/adoption/labels";
import { allowedTransition, transitions } from "@/lib/adoption/state";
import { transitionApplication } from "@/features/adoption/actions";
import { HandoffPanel } from "@/features/adoption/HandoffPanel";
import { PhotoFigure } from "@/features/photos/PhotoGallery";
import { FollowupStatusList } from "../../FollowupStatusList";
import "../../flow.css";

const requestTime = cache(() => Date.now());

export default async function Review({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ handoff?: string }>;
}) {
  const localize = await recordLabel();
  const u = await requireUser(),
    { id } = await params,
    query = await searchParams,
    lang = await formLocale(),
    en = lang === "en",
    t = (z: string, e: string) => (en ? e : z);
  if (u.role !== "ADOPTER") notFound();
  const a = await db.adoptionApplication.findFirst({
    where: {
      id,
      status: { not: "DRAFT" },
      pet: { listing: { ownerId: u.id, status: "PUBLISHED" } },
    },
    include: {
      pet: true,
      followups: {
        select: {
          id: true,
          sequence: true,
          dueAt: true,
          submittedAt: true,
          wellbeing: true,
          acknowledgedAt: true,
        },
        orderBy: { sequence: "asc" },
      },
      photos: {
        where: { visibility: "REHOMER", deletedAt: null },
        orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }],
        select: { id: true, caption: true, takenAt: true },
      },
    },
  });
  if (!a || a.userId === u.id) notFound();
  const handedOff = a.pet.status === "ADOPTED" && a.status === "APPROVED";
  const inHandoff = a.pet.status === "PENDING" && a.status === "APPROVED";
  const active =
    !["REJECTED", "WITHDRAWN"].includes(a.status) &&
    a.pet.status !== "ADOPTED";
  const data = active
    ? open<{ answers?: Answers; supplement?: string }>(a.answers)
    : {};
  const handoffPlan =
    inHandoff || handedOff ? readHandoffPlan(a.handoffPlan) : null;
  const nowMs = requestTime();
  return (
    <section className="placement">
      <Link href="/rehome">← {t("我的送養案件", "My listings")}</Link>
      <h1>
        {localize(a.pet.name)} ·{" "}
        {handedOff ? t("已完成交接", "Handed off") : label(a.status, lang)}
      </h1>
      {handedOff && (
        <>
          <FollowupStatusList items={a.followups} en={en} />
          <div className="rehome-shared-photos">
            <h2>
              {t(
                "領養人分享的近況相片",
                "Update photos shared by the adopter",
              )}
            </h2>
            {a.photos.length ? (
              <div className="album-grid">
                {a.photos.map((p) => (
                  <PhotoFigure
                    key={p.id}
                    id={p.id}
                    caption={p.caption}
                    alt={
                      localize(a.pet.name) + t(" 的近況相片", " update photo")
                    }
                  >
                    <p>{p.takenAt.toISOString().slice(0, 10)}</p>
                  </PhotoFigure>
                ))}
              </div>
            ) : (
              <p className="rehome-field-hint">
                {t(
                  "領養人尚未分享近況相片。只有對方明確選擇「分享給送養人」的照片才會出現在這裡。",
                  "No update photos have been shared with you yet. Only photos explicitly shared with the rehoming member appear here.",
                )}
              </p>
            )}
          </div>
          {handoffPlan && (
            <HandoffPanel
              applicationId={a.id}
              revision={a.handoffRevision}
              role="rehomer"
              plan={handoffPlan}
              readOnly={true}
              returnTo={`/rehome/applications/${encodeURIComponent(a.id)}`}
              en={en}
              nowMs={nowMs}
            />
          )}
        </>
      )}
      {active && (
        <>
          <dl>
            {applicationGroups
              .flatMap((g) => g.fields)
              .filter(
                (f) =>
                  "name email phone motivation behavior routine changes ill adjust cost backup future"
                    .split(" ")
                    .includes(f.key) && data.answers?.[f.key],
              )
              .map((f) => (
                <div key={f.key}>
                  <dt>{tr(f.label, lang)}</dt>
                  <dd>{data.answers?.[f.key]}</dd>
                </div>
              ))}
          </dl>
          <p>{data.supplement}</p>
          {(transitions[a.status] || [])
            .filter((to) => allowedTransition(a.status, to, "staff"))
            .map((to) => (
              <form key={to} action={transitionApplication}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="to" value={to} />
                <input type="hidden" name="expectedStatus" value={a.status} />
                <input
                  type="hidden"
                  name="expectedUpdatedAt"
                  value={a.updatedAt.toISOString()}
                />
                {to === "REJECTED" && (
                  <select name="reason" aria-label={t("原因", "Reason")}>
                    {["ENVIRONMENT", "CARE", "OTHER"].map((k) => (
                      <option key={k} value={k}>
                        {label(k, lang)}
                      </option>
                    ))}
                  </select>
                )}
                {["REJECTED", "NEED_INFO"].includes(to) && (
                  <label>
                    {t(
                      "請說明原因或需補充的資料",
                      "Explain your decision or request",
                    )}
                    <textarea required name="note" maxLength={1500} />
                  </label>
                )}
                <button>{label(to, lang)}</button>
              </form>
            ))}
          {inHandoff && handoffPlan && (
            <HandoffPanel
              applicationId={a.id}
              revision={a.handoffRevision}
              role="rehomer"
              plan={handoffPlan}
              readOnly={false}
              returnTo={`/rehome/applications/${encodeURIComponent(a.id)}`}
              feedback={query.handoff}
              en={en}
              nowMs={nowMs}
            />
          )}
        </>
      )}
    </section>
  );
}
