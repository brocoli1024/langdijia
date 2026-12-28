import { label } from "@/features/adoption/labels";
import { PhotoFigure } from "@/features/photos/PhotoGallery";
import Link from "next/link";
import { currentUser } from "@/server/session";
import { db } from "@/server/db";
import { basicFor } from "@/server/member-basic";
import { formLocale } from "@/features/forms/locale";
import { open } from "@/server/adoption/private-data";
import { rehomeIdentityLabel, type Data } from "@/lib/rehoming";
import { withdraw } from "./actions";
import Request from "./Request";
import { FollowupStatusList } from "./FollowupStatusList";
import "./flow.css";
export default async function Rehome() {
  const u = await currentUser(),
    en = (await formLocale()) === "en",
    t = (z: string, e: string) => (en ? e : z);
  const title = <h1>{t("我要送養", "Rehome a pet")}</h1>;
  if (u?.role === "ADOPTER" && process.env.RENDER === "true" && u.isDemo)
    return (
      <section className="placement">
        {title}
        <p>
          {t(
            "共用示範帳號無法送養，請登出後註冊個人帳號。",
            "Sign out of the shared demo and register a personal account to rehome a pet.",
          )}
        </p>
        <Link href="/me">{t("我的帳號", "My account")}</Link>
      </section>
    );
  if (!u || u.role !== "ADOPTER")
    return (
      <section className="placement">
        {title}
        <p>
          {t(
            "一般會員可提出送養申請。管理員核准後才會公開刊登。",
            "Members can submit a listing for review before publication.",
          )}
        </p>
        <Link
          href={
            u?.role === "ADMIN"
              ? "/admin/rehoming"
              : u?.role === "SHELTER_STAFF"
                ? "/shelter"
                : "/auth/login?next=/rehome"
          }
        >
          {u
            ? t("前往管理後台", "Open dashboard")
            : t("登入或註冊後提出申請", "Sign in or register to apply")}
        </Link>
      </section>
    );
  const basic = await basicFor(u.id),
    rows = await db.rehome.findMany({
      where: { ownerId: u.id },
      include: {
        pet: {
          select: {
            status: true,
            applications: {
              where: { status: { not: "DRAFT" } },
              select: {
                id: true,
                userId: true,
                status: true,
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
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  const labels: Data = {
    PENDING: t("待審核", "Pending review"),
    PUBLISHED: t("已刊登", "Published"),
    REJECTED: t("已退回", "Returned"),
    WITHDRAWN: t("已撤回", "Withdrawn"),
  };
  return (
    <section className="placement">
      {title}
      <p>
        {t(
          "提交資料後由平台審核。核准刊登後，你可以在這裡查看領養問答、安排見面並確認交接。",
          "The platform reviews each listing. Once published, review applications, arrange meetings and confirm handoff here.",
        )}
      </p>
      <Link href="#new">{t("新增送養申請", "New request")} ↓</Link>
      <h2>{t("我的送養案件", "My requests")}</h2>
      {!rows.length && <p>{t("目前沒有送養案件。", "No requests yet.")}</p>}
      {rows.map((r) => {
        const data = open<Data>(r.encrypted);
        const handedOff =
          r.status === "PUBLISHED" && r.pet?.status === "ADOPTED";
        const handedOffApp = handedOff
          ? r.pet?.applications.find(
              (a) => a.status === "APPROVED" && a.userId !== u.id,
            )
          : undefined;
        const sharedPhotos = handedOffApp?.photos ?? [];
        return (
          <article key={r.id}>
            <h3>
              {data.name} ·{" "}
              {r.pet?.status === "ADOPTED"
                ? t("已完成交接", "Rehomed")
                : labels[r.status]}
            </h3>
            <p className="rehome-identity-meta">
              {t("送養人身分：", "Sender identity: ")}
              <strong>{rehomeIdentityLabel(data, en)}</strong>
            </p>
            <p>{r.note}</p>
            {r.petId && r.status === "PUBLISHED" && (
              <Link href={"/pets/" + r.petId}>
                {t("查看刊登", "View listing")}
              </Link>
            )}
            {r.pet?.applications.map((a, i) => (
              <p key={a.id}>
                <Link href={"/rehome/applications/" + a.id}>
                  {handedOff && a.status === "APPROVED"
                    ? t("查看交接後回報狀態", "View follow-up status")
                    : r.pet?.status === "PENDING" && a.status === "APPROVED"
                      ? t("安排交接與訊息", "Coordinate handoff and messages")
                      : `${t("查看領養申請", "Review application")} ${i + 1}`}{" "}
                  · {label(a.status, en ? "en" : "zh-TW")}
                </Link>
              </p>
            ))}
            {handedOff && (
              <>
                <FollowupStatusList
                  items={handedOffApp?.followups ?? []}
                  en={en}
                />
                <div className="rehome-shared-photos">
                  <h4>
                    {t(
                      "領養人分享的近況相片",
                      "Update photos shared by the adopter",
                    )}
                  </h4>
                  {sharedPhotos.length ? (
                    <div className="album-grid">
                      {sharedPhotos.map((p) => (
                        <PhotoFigure
                          key={p.id}
                          id={p.id}
                          caption={p.caption}
                          alt={
                            data.name +
                            t(" 的近況相片", " update photo")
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
              </>
            )}
            {(r.status === "PENDING" ||
              (r.status === "PUBLISHED" &&
                r.pet?.status === "AVAILABLE" &&
                !r.pet.applications.some(
                  (a) => !["WITHDRAWN", "REJECTED"].includes(a.status),
                ))) && (
              <form action={withdraw}>
                <input type="hidden" name="id" value={r.id} />
                <button>{t("撤回送養", "Withdraw listing")}</button>
              </form>
            )}
          </article>
        );
      })}
      <h2 id="new">{t("新增送養申請", "New rehoming request")}</h2>
      <Request
        en={en}
        initial={{ city: basic.city || "", phone: basic.phone || "" }}
      />
    </section>
  );
}
