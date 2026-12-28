import { display } from "@/lib/display";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { language } from "@/server/language";
import {
  isMemberRehomeHandoff,
  ownerAlbum,
  taipeiDay,
} from "@/server/photos";
import { PhotoUpload } from "@/features/photos/PhotoUpload";
import { PhotoFigure, visibilityName } from "@/features/photos/PhotoGallery";
import { updateVisibility } from "@/features/photos/actions";

export default async function Album({
  params,
  searchParams,
}: {
  params: Promise<{ petId: string }>;
  searchParams: Promise<{ month?: string; followup?: string; update?: string }>;
}) {
  const { petId } = await params,
    query = await searchParams,
    user = await requireUser(),
    t = await language();
  const app = await ownerAlbum(user.id, petId);
  if (!app?.journey) notFound();
  const isRehome = isMemberRehomeHandoff(app, user.id);
  if (
    query.followup &&
    !(await db.adoptionFollowup.count({
      where: { id: query.followup, applicationId: app.id },
    }))
  )
    notFound();
  const rows = await db.petUpdatePhoto.findMany({
    where: { applicationId: app.id, deletedAt: null },
    orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      caption: true,
      takenAt: true,
      visibility: true,
      rejectionReason: true,
    },
  });
  return (
    <div className="pm-panel">
      <Link href={"/me/adopted/" + petId}>
        {t("返回領養旅程", "Back to adoption journey")}
      </Link>
      {query.followup && (
        <p>
          <Link href={"/me/followups#pet-" + petId}>
            {t("返回近況回報", "Back to check-in")}
          </Link>
        </p>
      )}
      <h1>
        {display(app.journey.petName, t("zh", "en") === "en")} ·{" "}
        {t("成長相簿", "Photo album")}
      </h1>
      <h2>
        {query.followup
          ? t("加入這次近況的照片", "Add a check-in photo")
          : t("上傳生活照", "Add photos")}
      </h2>
      <PhotoUpload
        petId={petId}
        today={taipeiDay(new Date())}
        month={query.month}
        followup={query.followup}
        english={t("zh", "en") === "en"}
        isRehome={isRehome}
      />
      <section id="album">
        <h2>{t("時間軸相簿", "Album timeline")}</h2>
        {query.update && (
          <p role="status">
            {query.update === "saved"
              ? t("已更新照片。", "Photo updated.")
              : t(
                  "未更新，請再試一次。",
                  "Could not update. Please try again.",
                )}
          </p>
        )}
        {!rows.length && (
          <p>
            {t(
              "上傳後，可以在這裡依拍攝日期回顧成長。",
              "Your photos will appear here in date order.",
            )}
          </p>
        )}
        {isRehome && (
          <p>
            {t(
              "會員送養交接相簿上傳預設為「只有自己」；只有選擇「自己與送養人」或手動切換為「分享給送養人」後，對方才看得到。既有私密或收容所狀態的照片不會分享給送養人。此類相簿不提供原收容所分享或公開送審，先前已公開的照片仍可撤回為只有自己。",
              "Uploads in a member rehoming album default to “Only me”. The rehoming member can only see photos uploaded as “Me and the rehoming member” or switched to “Share with rehoming member”. Existing private or shelter-only photos stay hidden. Shelter sharing and publication review are not offered here; any previously public photo can still be withdrawn to “Only me”.",
            )}
          </p>
        )}
        <div className="album-grid">
          {rows.map((p) => (
            <PhotoFigure
              id={p.id}
              key={p.id}
              caption={p.caption}
              alt={app.journey!.petName + t(" 的生活照", " at home")}
            >
              <p>
                {p.takenAt.toISOString().slice(0, 10)} ·{" "}
                {visibilityName(p.visibility, t)}
              </p>
              {isRehome && p.visibility !== "REHOMER" && p.visibility !== "PUBLIC" && (
                <p>
                  <small>
                    {t(
                      "送養人目前看不到這張照片。",
                      "The rehoming member cannot see this photo right now.",
                    )}
                  </small>
                </p>
              )}
              {p.rejectionReason && (
                <p>
                  {t("退回原因", "Review feedback")} · {p.rejectionReason}
                </p>
              )}
              <form action={updateVisibility.bind(null, petId)}>
                <input type="hidden" name="id" value={p.id} />
                {isRehome && p.visibility !== "REHOMER" && (
                  <button name="visibility" value="REHOMER">
                    {t("分享給送養人", "Share with rehoming member")}
                  </button>
                )}
                {p.visibility !== "PRIVATE" && (
                  <button name="visibility" value="PRIVATE">
                    {isRehome && p.visibility === "REHOMER"
                      ? t("撤回分享（設為只有自己）", "Stop sharing (only me)")
                      : isRehome &&
                          (p.visibility === "PUBLIC" ||
                            p.visibility === "PUBLIC_PENDING")
                        ? t(
                            "撤回公開（設為只有自己）",
                            "Withdraw publication (only me)",
                          )
                        : t("設為只有自己", "Make private")}
                  </button>
                )}
                {!isRehome && p.visibility !== "SHELTER" && (
                  <button name="visibility" value="SHELTER">
                    {p.visibility === "PRIVATE"
                      ? t("分享給原收容所", "Share with shelter")
                      : t(
                          "撤回公開，僅分享給收容所",
                          "Withdraw publication and share only with shelter",
                        )}
                  </button>
                )}
                {!isRehome &&
                  ["PRIVATE", "SHELTER"].includes(p.visibility) && (
                    <button name="visibility" value="PUBLIC_PENDING">
                      {t("同意並申請公開", "Consent and request publication")}
                    </button>
                  )}
                <details>
                  <summary>{t("刪除照片", "Delete photo")}</summary>
                  <button name="visibility" value="DELETE">
                    {t("確認刪除這張照片", "Confirm deletion")}
                  </button>
                </details>
              </form>
            </PhotoFigure>
          ))}
        </div>
      </section>
    </div>
  );
}

export const generateMetadata = pageTitle("成長相簿", "Photo album");
