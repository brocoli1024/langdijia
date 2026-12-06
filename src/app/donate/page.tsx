import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { DonationTarget } from "@/components/DonationTarget";
import { currentUser } from "@/server/session";
import { db } from "@/server/db";
import { language } from "@/server/language";
import { pledge } from "./actions";
import Link from "next/link";
export default async function Donate({
  searchParams,
}: {
  searchParams: Promise<{ petId?: string; error?: string }>;
}) {
  const localize = await recordLabel();
  const [t, q, shelters, pets, wall] = await Promise.all([
    language(),
    searchParams,
    db.shelter.findMany(),
    db.pet.findMany({ select: { id: true, name: true, breed: true } }),
    db.donation.findMany({
      where: { status: "PAID", isPublic: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);
  const u = await currentUser();
  const favorites = u
    ? (
        await db.favorite.findMany({
          where: { userId: u.id },
          select: { petId: true },
        })
      ).map((f) => f.petId)
    : [];
  return (
    <section className="pm-panel">
      <h1>{t("模擬捐款與資金紀錄", "Demo donations and fund records")}</h1>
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
          "示範模式 · 不會真的扣款。指定毛孩達標後，超出的金額會用在同一間收容所的其他動物。",
          "Simulated payments. Excess goes to other animals at the same shelter.",
        )}
      </p>
      <form action={pledge}>
        <DonationTarget
          key={q.petId ?? "general"}
          pets={pets}
          shelters={shelters.map(({ id, name }) => ({ id, name }))}
          favorites={favorites}
          initial={q.petId}
          en={t("zh", "en") === "en"}
        >
          <label>
            {t("捐款金額（新台幣）", "Amount (TWD)")}
            <input
              name="amount"
              type="number"
              min={50}
              max={50000}
              defaultValue={300}
              list="amounts"
              required
            />
            <datalist id="amounts">
              {[100, 300, 500, 1000].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </datalist>
          </label>
          <label>
            {t("指定用途", "Purpose")}
            <select name="purpose">
              {["不限", "飼料", "醫療", "絕育與疫苗", "住宿與日用品"].map(
                (v) => (
                  <option key={v} value={v}>
                    {localize(v)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label>
            <input type="checkbox" name="recurring" />
            {t("每月定額（示範）", "Monthly pledge (demo)")}
          </label>
          <label>
            <input type="checkbox" name="public" />
            {t(
              "在捐款牆顯示這筆捐款",
              "Display this donation on the public wall",
            )}
          </label>
          <label>
            <input type="checkbox" name="anonymous" />
            {t("使用匿名署名", "Use anonymous signature")}
          </label>
          <label>
            {t("暱稱（選填）", "Nickname (optional)")}
            <input name="donorName" maxLength={50} />
          </label>
          <label>
            {t("加油留言（審核後公開）", "Message (published after review)")}
            <textarea name="message" maxLength={240} />
          </label>
          {q.error && (
            <p role="alert">
              {t(
                "請確認金額與對象，或稍後再試。",
                "Check the amount and recipient or try again later.",
              )}
            </p>
          )}
        </DonationTarget>
        <button>{t("前往模擬付款", "Continue to mock payment")}</button>
      </form>
      <h2>{t("捐款牆", "Donation wall")}</h2>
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
      {shelters.map((s) => (
        <p key={s.id}>
          <Link href={"/funds/" + s.id}>{localize(s.name)} →</Link>
        </p>
      ))}
    </section>
  );
}

export const generateMetadata = pageTitle(
  "模擬捐款與資金紀錄",
  "Demo donations and funds",
);
