import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { db } from "@/server/db";
import { publicShelterFilter } from "@/server/shelter-filter";
import { language } from "@/server/language";
import Link from "next/link";
export default async function Donate() {
  const localize = await recordLabel();
  const [t, shelters, wall] = await Promise.all([
    language(),
    db.shelter.findMany({
      where: publicShelterFilter,
      orderBy: { name: "asc" },
    }),
    db.donation.findMany({
      where: { status: "PAID", isPublic: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);
  return (
    <section className="pm-panel">
      <h1>{t("歷年模擬捐款與資金紀錄", "Demo donations and fund records")}</h1>
      <p>
        <Link href="/sponsorship">
          {t(
            "前往企業認購，查看收容所物資需求 →",
            "Corporate Sponsorship · View supply needs →",
          )}
        </Link>
      </p>
      <p>
        {t(
          "此頁只保留過往模擬紀錄，已停止接受捐款。物資需求請至企業認購查看。",
          "This archive contains past simulations. Donations are closed. Visit corporate sponsorship for supply needs.",
        )}
      </p>
      <h2>{t("最近公開紀錄", "Donation wall")}</h2>
      {wall.length ? (
        wall.map((d) => (
          <p key={d.id}>
            {!d.isAnonymous && d.donorName
              ? d.donorName
              : t("一位愛心人士", "Anonymous donor")}{" "}
            · NT$ {d.amount} {d.messageApproved && !d.isAnonymous && d.message}
          </p>
        ))
      ) : (
        <p>{t("目前沒有公開捐款。", "No public donations yet.")}</p>
      )}
      <h2>{t("查看資金流向", "Fund transparency")}</h2>
      {shelters.length ? (
        shelters.map((s) => (
          <p key={s.id}>
            <Link href={"/funds/" + s.id}>{localize(s.name)} →</Link>
          </p>
        ))
      ) : (
        <p>
          {t(
            "目前沒有可公開查詢的收容所資金流向。",
            "No verified partner shelters have public fund records available right now.",
          )}
        </p>
      )}
    </section>
  );
}

export const generateMetadata = pageTitle(
  "歷年模擬捐款與資金紀錄",
  "Demo donations and funds",
);
