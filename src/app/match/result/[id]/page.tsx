import Image from "next/image";
import { petPhotos } from "@/lib/pet-photos";
import "./result.css";
import { matchText } from "@/lib/matching/copy";
import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { language } from "@/server/language";
import type { explainMatches } from "@/server/ai/matching";
import "@/features/forms/forms.css";
export default async function Result({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const localize = await recordLabel();
  const { id } = await params;
  const u = await requireUser();
  const t = await language();
  const en = t("zh", "en") === "en";
  const row = await db.matchResult.findFirst({
    where: { id, userId: u.id },
    include: { lifestyleProfile: true },
  });
  if (!row) notFound();
  const r = JSON.parse(row.results) as Awaited<
    ReturnType<typeof explainMatches>
  >;
  const pets = await db.pet.findMany({
    where: { id: { in: r.rankings.map((x) => x.petId) } },
    include: { shelter: { select: { disabledAt: true } } },
  });
  const isVisible = (p: (typeof pets)[number] | undefined) =>
    Boolean(p && p.moderationStatus === "VISIBLE" && !p.shelter.disabledAt);
  const top = r.rankings
    .map((x) => pets.find((p) => p.id === x.petId))
    .find((p) => isVisible(p) && p?.status === "AVAILABLE");
  const useSaved = JSON.parse(row.results).useSaved !== false;
  const species = (s: string) =>
    s === "CAT" ? t("貓", "cat") : t("狗", "dog");
  return (
    <div className="flow-wrap match-results">
      <h1>{t("你的配對結果", "Your matches")}</h1>
      <p>
        {t(
          "分數為配對當時的紀錄，領養狀態以開啟此頁時為準。",
          "Scores are historical. Availability is checked when you open this page.",
        )}
      </p>
      {!top && (
        <p>
          {t(
            "目前沒有可申請的配對。可重新配對並放寬條件。",
            "No available matches. Try matching again with fewer restrictions.",
          )}
        </p>
      )}
      {r.rankings.length > 0 && (
        <details>
          <summary>{t("查看當時的配對摘要", "Original match summary")}</summary>
          <p>
            {t("第", "Version ")} {row.lifestyleProfile.version} ·{" "}
            {row.provider === "rules"
              ? t("規則配對", "Rules-based matching")
              : t("AI 輔助說明", "AI-assisted explanations")}
          </p>
          <p>
            {useSaved
              ? t(
                  "配對時套用當時的偏好設定。",
                  "Saved preferences applied at matching time.",
                )
              : t("本次只採用問卷答案。", "Questionnaire answers only.")}
          </p>
          <p>{matchText(r.overallSummary, en)}</p>
        </details>
      )}
      <details className="match-guide">
        <summary>
          {t("如何了解配對建議", "Understanding recommendations")}
        </summary>
        {top && (
          <p>
            {t("優先認識", "Consider meeting")} {top.size} ·{" "}
            {species(top.species)}
            {en ? ". " : "。"}
            {top.id === r.rankings[0]?.petId && matchText(r.speciesAdvice, en)}
          </p>
        )}
        <p>
          {t(
            "結果供認識毛孩時參考；實際相處與照護需求可與收容所討論。",
            "These matches are a guide. Discuss care needs and meet the pet before deciding.",
          )}
        </p>
      </details>
      <div className="form-links">
        <Link href="/match">
          {t("重新配對／修改答案", "Match again or edit answers")}
        </Link>
        <a download href={"/api/match/" + id + "/share"}>
          {t("下載分享圖", "Download share card")}
        </a>
      </div>
      <div className="match-list">
        {r.rankings.map((item, index) => {
          const p = pets.find((p) => p.id === item.petId);
          if (!p || !isVisible(p))
            return (
              <p key={item.petId}>
                {t("此毛孩已下架", "This listing was removed")}
              </p>
            );
          const photo = petPhotos(p.photoUrls)[0];
          const portrait = (
            <figure>
              <Image
                unoptimized
                priority={index === 0}
                src={photo}
                alt={localize(p.name)}
                width={600}
                height={480}
              />
              {photo.startsWith("/pets/portraits/") && (
                <figcaption>{t("示意照", "Illustrative photo")}</figcaption>
              )}
            </figure>
          );
          if (p.status !== "AVAILABLE")
            return (
              <article key={p.id} className="match-card unavailable">
                {portrait}
                <div className="match-copy">
                  <h2>{localize(p.name)}</h2>
                  <p>
                    {p.status === "ADOPTED"
                      ? t("已領養", "Adopted")
                      : p.status === "PENDING"
                        ? t("交接中，暫停申請", "Handoff pending")
                        : t("目前不開放申請", "Currently unavailable")}
                  </p>
                </div>
              </article>
            );
          return (
            <article key={p.id} className="match-card">
              <Link className="match-photo" href={"/pets/" + p.id}>
                {portrait}
              </Link>
              <div className="match-copy">
                <div className="match-score">
                  {t("契合度", "Compatibility")}{" "}
                  <strong>{item.fitScore}%</strong>
                </div>
                <h2>
                  <Link href={"/pets/" + p.id}>{localize(p.name)}</Link>
                </h2>
                <p>
                  {t("開放領養", "Available")} · {species(p.species)} · {p.size}{" "}
                  · {localize(p.breed)}
                </p>
                {[
                  [t("適合之處", "Strengths"), item.reasons],
                  [t("需要留意", "Considerations"), item.cautions],
                  [t("第一週準備", "First-week care"), item.firstWeekTips],
                ].map(([label, lines]) => (
                  <section key={String(label)}>
                    <h3>{label}</h3>
                    <ul>
                      {(lines as string[]).length ? (
                        (lines as string[]).map((line) => (
                          <li key={line}>{matchText(line, en)}</li>
                        ))
                      ) : (
                        <li>
                          {t(
                            "可在見面時確認日常照護需求。",
                            "Confirm daily care needs when you meet.",
                          )}
                        </li>
                      )}
                    </ul>
                  </section>
                ))}
                <div className="match-actions">
                  <Link href={"/pets/" + p.id}>
                    {t("認識牠", "View profile")}
                  </Link>
                  <Link
                    className="apply-match"
                    href={"/adopt/" + p.id + "/apply"}
                  >
                    {t("申請領養", "Apply to adopt")}
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <section>
        <h2>{t("較不適合的類型", "Types to consider carefully")}</h2>
        <p>
          {JSON.parse(row.lifestyleProfile.answers).allergy === "2"
            ? t(
                "整理需求高的毛孩需要先與家人及收容所討論過敏問題。",
                "Discuss high-grooming companions and allergy concerns with your household and shelter.",
              )
            : t(
                "陪伴、散步或整理需求超出你日常可提供時間的毛孩，需要額外的照護安排。",
                "Companions whose exercise, grooming or companionship needs exceed your daily availability require extra care arrangements.",
              )}
        </p>
      </section>
    </div>
  );
}

export const generateMetadata = pageTitle("配對結果", "Match results");
