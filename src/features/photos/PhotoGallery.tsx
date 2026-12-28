import { display } from "@/lib/display";
import { cache } from "react";
import Link from "next/link";
import Image from "next/image";
import { db } from "@/server/db";
import { language } from "@/server/language";
import { staff } from "@/server/staff";
import { sharedStates } from "@/server/photos";
import { reviewPhoto } from "./actions";
import "./photos.css";

const requestTime = cache(() => Date.now());

type T = (zh: string, en: string) => string;
export function visibilityName(value: string, t: T) {
  return {
    PRIVATE: t("只有自己", "Only me"),
    SHELTER: t("自己與原收容所", "Me and the original shelter"),
    REHOMER: t("自己與送養人", "Me and the rehoming member"),
    PUBLIC_PENDING: t("等待公開審核", "Awaiting publication review"),
    PUBLIC: t("已公開", "Public"),
  }[value];
}
export function PhotoFigure({
  id,
  caption,
  alt,
  children,
}: {
  id: string;
  caption: string;
  alt: string;
  children?: React.ReactNode;
}) {
  return (
    <figure>
      <a href={"/api/photos/" + id} aria-label={alt}>
        <Image
          unoptimized
          width={420}
          height={315}
          src={"/api/photos/" + id + "?size=thumb"}
          alt={alt}
        />
      </a>
      <figcaption>
        {caption && <p>{caption}</p>}
        {children}
      </figcaption>
    </figure>
  );
}

export async function PetStories({ petId }: { petId?: string } = {}) {
  const t = await language();
  const photos = await db.petUpdatePhoto.findMany({
    where: {
      visibility: "PUBLIC",
      reviewedAt: { not: null },
      deletedAt: null,
      ...(petId ? { application: { petId } } : {}),
    },
    select: {
      id: true,
      caption: true,
      application: {
        select: {
          petId: true,
          user: { select: { nickname: true, name: true } },
          journey: { select: { petName: true, handoffAt: true } },
        },
      },
    },
    orderBy: [{ reviewedAt: "desc" }, { id: "asc" }],
  });
  if (!photos.length && petId) return null;
  return (
    <section>
      {petId && <h2>{t("後來的故事", "Life after adoption")}</h2>}
      {!photos.length && (
        <p>{t("目前還沒有已審核的照片。", "No approved stories yet.")}</p>
      )}
      <div className="album-grid">
        {photos.map((p) => {
          const j = p.application.journey;
          if (!j) return null;
          const user = p.application.user;
          const nickname = user?.nickname?.trim();
          const authorName =
            nickname && !nickname.includes(user!.name.trim())
              ? nickname
              : t("領養夥伴", "Adopter");
          return (
            <PhotoFigure
              key={p.id}
              id={p.id}
              caption={p.caption}
              alt={
                display(j.petName, t("zh", "en") === "en") +
                t(" 的生活照", " at home")
              }
            >
              <p>
                <Link href={"/pets/" + p.application.petId}>
                  {display(j.petName, t("zh", "en") === "en")}
                </Link>{" "}
                · {authorName}
              </p>
              <small>
                {t("領養日", "Adopted")}{" "}
                {j.handoffAt.toLocaleDateString(t("zh-TW", "en"), {
                  timeZone: "Asia/Taipei",
                })}
              </small>
            </PhotoFigure>
          );
        })}
      </div>
    </section>
  );
}

export async function StaffPhotos({ result }: { result?: string } = {}) {
  const actor = await staff(),
    t = await language();
  const journeys = await db.adoptionJourney.findMany({
    where: { shelterId: actor.shelterId },
    select: {
      id: true,
      petName: true,
      petId: true,
      tasks: {
        where: { kind: "PHOTO", completedAt: null },
        orderBy: { dueAt: "asc" },
        take: 1,
        select: { dueAt: true },
      },
      application: {
        select: {
          photos: {
            where: { visibility: { in: sharedStates }, deletedAt: null },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              caption: true,
              takenAt: true,
              createdAt: true,
              visibility: true,
              promoSuitable: true,
            },
          },
        },
      },
    },
    orderBy: { handoffAt: "desc" },
  });
  return (
    <section className="pm-panel" id="shelter-albums">
      <h2>{t("領養後相簿", "Post-adoption albums")}</h2>
      {result && (
        <p role="status">
          {result === "saved"
            ? t("已儲存。", "Saved.")
            : t(
                "未儲存，請確認審核內容再送出。",
                "Check the review details and try again.",
              )}
        </p>
      )}
      {journeys.map((j) => {
        const photos = j.application.photos,
          overdue = j.tasks[0]?.dueAt;
        const concern =
          overdue &&
          requestTime() - overdue.getTime() >= 30 * 86400000 &&
          (!photos.length ||
            requestTime() - photos[0].createdAt.getTime() >= 30 * 86400000);
        return (
          <section key={j.id}>
            <h3>{display(j.petName, t("zh", "en") === "en")}</h3>
            {concern && (
              <p>
                {t(
                  "建議關心：已有一段時間未收到生活照，可視需要詢問近況。",
                  "Consider checking in. It has been a while since an update.",
                )}
              </p>
            )}
            {!photos.length && (
              <p>
                {t(
                  "目前沒有分享給收容所的照片。",
                  "No photos shared with the shelter yet.",
                )}
              </p>
            )}
            <div className="album-grid">
              {photos.map((p) => (
                <PhotoFigure
                  id={p.id}
                  key={p.id}
                  caption={p.caption}
                  alt={
                    display(j.petName, t("zh", "en") === "en") +
                    t(" 的生活照", " at home")
                  }
                >
                  <p>
                    {visibilityName(p.visibility, t)} ·{" "}
                    {p.takenAt.toISOString().slice(0, 10)}
                  </p>
                  <form action={reviewPhoto.bind(null, j.petId)}>
                    <input type="hidden" name="id" value={p.id} />
                    <label>
                      <input
                        type="checkbox"
                        name="suitable"
                        defaultChecked={p.promoSuitable}
                      />{" "}
                      {t(
                        "可用於宣傳（實際使用前須另取飼主授權）",
                        "Suitable for promotion (separate adopter permission required before use)",
                      )}
                    </label>
                    {p.visibility === "PUBLIC_PENDING" ? (
                      <>
                        <label>
                          <input type="checkbox" name="reviewed" />{" "}
                          {t(
                            "已確認是寵物照，照片與文字皆無他人面孔、住址或個資",
                            "I checked that the photo is of a pet and the image and caption contain no faces, addresses or personal details",
                          )}
                        </label>
                        <button name="decision" value="approve">
                          {t("核准公開", "Approve publication")}
                        </button>
                        <label>
                          {t(
                            "退回原因（退回時必填）",
                            "Reason (required for rejection)",
                          )}
                          <input name="reason" maxLength={500} />
                        </label>
                        <button name="decision" value="reject">
                          {t("退回申請", "Reject request")}
                        </button>
                      </>
                    ) : (
                      <button name="decision" value="suitability">
                        {t("儲存宣傳標記", "Save promotion flag")}
                      </button>
                    )}
                  </form>
                </PhotoFigure>
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}
