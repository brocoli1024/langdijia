import { recordLabel } from "@/server/recordLabel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { open } from "@/server/adoption/private-data";
import { formLocale } from "@/features/forms/locale";
import { applicationGroups, tr, type Answers } from "@/features/forms/fields";
import { label } from "@/features/adoption/labels";
import { allowedTransition, transitions } from "@/lib/adoption/state";
import {
  transitionApplication,
  confirmHandoff,
} from "@/features/adoption/actions";
import { FollowupStatusList } from "../../FollowupStatusList";
import "../../flow.css";
export default async function Review({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const localize = await recordLabel();
  const u = await requireUser(),
    { id } = await params,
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
    },
  });
  if (!a || a.userId === u.id) notFound();
  const handedOff = a.pet.status === "ADOPTED" && a.status === "APPROVED";
  const active =
    !["REJECTED", "WITHDRAWN"].includes(a.status) &&
    a.pet.status !== "ADOPTED";
  const data = active
    ? open<{ answers?: Answers; supplement?: string }>(a.answers)
    : {};
  return (
    <section className="placement">
      <Link href="/rehome">← {t("我的送養案件", "My listings")}</Link>
      <h1>
        {localize(a.pet.name)} ·{" "}
        {handedOff ? t("已完成交接", "Handed off") : label(a.status, lang)}
      </h1>
      {handedOff && <FollowupStatusList items={a.followups} en={en} />}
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
          {a.status === "APPROVED" && (
            <form action={confirmHandoff}>
              <input type="hidden" name="id" value={id} />
              <button>{t("確認已完成交接", "Confirm handoff")}</button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
