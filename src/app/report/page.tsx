import Link from "next/link";
import { requireUser } from "@/server/session";
import { language } from "@/server/language";
import { pageTitle } from "@/server/pageTitle";
import { db } from "@/server/db";
import { accountName, display } from "@/lib/display";
import { REPORT_CATEGORIES } from "@/server/platform";
import { createReportAction } from "./actions";
import styles from "./report.module.css";

const CATEGORY_LABELS: Record<
  (typeof REPORT_CATEGORIES)[number],
  [zh: string, en: string]
> = {
  MISLEADING: ["資訊不實或誤導", "Misleading information"],
  INAPPROPRIATE: ["不當內容或影像", "Inappropriate content"],
  SAFETY: ["動物安全或福利疑慮", "Animal safety or welfare concern"],
  SPAM: ["垃圾訊息或商業廣告", "Spam or commercial solicitation"],
  OTHER: ["其他違規事項", "Other violation"],
};

const FEEDBACK: Record<string, [zh: string, en: string]> = {
  REPORT_SUBMITTED: [
    "已收到你的檢舉，平台管理員將進行審理。",
    "Your report has been submitted for administrator review.",
  ],
  DUPLICATE_REPORT: [
    "你已對同一目標提交過尚未結案的檢舉，請勿重複送出。",
    "You already have an open report for this target.",
  ],
  TARGET_NOT_FOUND: [
    "找不到檢舉目標，請確認對象編號是否正確。",
    "The reported target could not be found.",
  ],
  CANNOT_REPORT_SELF: [
    "無法檢舉自己或自己刊登的送養資訊。",
    "You cannot report yourself or your own listing.",
  ],
  RATE_LIMITED: [
    "短時間內提交次數過多，請稍後再試。",
    "Too many reports submitted recently. Please try again later.",
  ],
  INVALID_INPUT: [
    "請完整填寫檢舉對象、類型與至少 5 字的說明原因。",
    "Please fill in target, category, and a reason of at least 5 characters.",
  ],
};

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const t = await language();
  const en = t("zh", "en") === "en";
  const sp = await searchParams;

  const rawType = first(sp.type);
  const targetType: "PET" | "USER" = rawType === "USER" ? "USER" : "PET";
  const targetId = first(sp.targetId).trim();
  const petId = first(sp.petId).trim();
  const okCode = first(sp.ok);
  const errorCode = first(sp.error);

  const [petTarget, userTarget, myReports] = await Promise.all([
    targetType === "PET" && targetId
      ? db.pet.findUnique({
          where: { id: targetId },
          select: { id: true, name: true, breed: true },
        })
      : Promise.resolve(null),
    targetType === "USER" && targetId
      ? db.user.findFirst({
          where: { id: targetId, email: { not: { endsWith: ".invalid" } } },
          select: { id: true, name: true },
        })
      : Promise.resolve(null),
    db.contentReport.findMany({
      where: { reporterId: user.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        targetPet: { select: { id: true, name: true } },
        targetUser: { select: { id: true, name: true } },
      },
    }),
  ]);

  const feedbackMsg = (code: string) => {
    const pair = FEEDBACK[code];
    return pair ? (en ? pair[1] : pair[0]) : code;
  };

  return (
    <section className={styles.wrap}>
      <Link
        href={petId ? `/pets/${encodeURIComponent(petId)}` : "/me"}
        className={styles.backLink}
      >
        ← {petId ? t("返回毛孩詳情", "Back to pet profile") : t("返回我的帳戶", "Back to my account")}
      </Link>

      <h1>{t("提交檢舉", "Submit a report")}</h1>
      <p className={styles.lead}>
        {t(
          "你可以檢舉違規毛孩刊登或會員帳號。所有檢舉目標皆由伺服器核實，並防止重複送出。",
          "Report a pet listing or member account. Targets are verified server-side and duplicate open reports are prevented.",
        )}
      </p>

      {okCode && (
        <p role="status" className={styles.feedbackOk}>
          {feedbackMsg(okCode)}
        </p>
      )}
      {errorCode && (
        <p role="alert" className={styles.feedbackError}>
          {feedbackMsg(errorCode)}
        </p>
      )}

      <div className={styles.card}>
        {petTarget && (
          <p className={styles.meta}>
            <strong>{t("檢舉目標（毛孩刊登）：", "Target pet listing: ")}</strong>
            {display(petTarget.name, en)} ({display(petTarget.breed, en)}) ·{" "}
            {petTarget.id}
          </p>
        )}
        {userTarget && (
          <p className={styles.meta}>
            <strong>{t("檢舉目標（會員）：", "Target member: ")}</strong>
            {accountName(userTarget.id, userTarget.name, en)} · {userTarget.id}
          </p>
        )}

        <form action={createReportAction} className={styles.form}>
          {petId && <input type="hidden" name="petId" value={petId} />}
          <label className={styles.field}>
            {t("檢舉類型", "Target type")}
            <select name="targetType" defaultValue={targetType}>
              <option value="PET">{t("毛孩刊登", "Pet listing")}</option>
              <option value="USER">{t("會員帳號", "Member account")}</option>
            </select>
          </label>
          <label className={styles.field}>
            {t("目標編號（毛孩 ID 或會員 ID）", "Target ID (pet ID or member ID)")}
            <input
              name="targetId"
              required
              maxLength={120}
              defaultValue={targetId}
              placeholder={t("例如 pet-001 或會員編號", "e.g. pet-001 or user ID")}
            />
          </label>
          <label className={styles.field}>
            {t("違規分類", "Category")}
            <select name="category" defaultValue="MISLEADING">
              {REPORT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {en ? CATEGORY_LABELS[cat][1] : CATEGORY_LABELS[cat][0]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            {t("詳細說明（5 至 500 字）", "Reason (5–500 characters)")}
            <textarea
              name="reason"
              required
              minLength={5}
              maxLength={500}
              placeholder={t(
                "請具體說明你發現的問題，以利管理員查核。",
                "Describe the issue clearly to help administrators review.",
              )}
            />
          </label>
          <button type="submit" className={styles.submitBtn}>
            {t("送出檢舉", "Submit report")}
          </button>
        </form>
      </div>

      <h2>{t("我的檢舉紀錄", "My submitted reports")}</h2>
      {myReports.length === 0 ? (
        <p className={styles.meta}>
          {t("目前尚無檢舉紀錄。", "You have not submitted any reports yet.")}
        </p>
      ) : (
        <ul className={styles.list}>
          {myReports.map((r) => (
            <li key={r.id} className={styles.listItem}>
              <strong>
                {r.targetType === "PET"
                  ? `${t("毛孩刊登", "Pet listing")} · ${
                      r.targetPet ? display(r.targetPet.name, en) : r.targetPetId
                    }`
                  : `${t("會員帳號", "Member")} · ${
                      r.targetUser
                        ? accountName(r.targetUser.id, r.targetUser.name, en)
                        : r.targetUserId
                    }`}
              </strong>
              <p className={styles.meta}>
                {r.category} · {r.status} ·{" "}
                {r.createdAt.toLocaleString(en ? "en-US" : "zh-TW", {
                  timeZone: "Asia/Taipei",
                })}
              </p>
              <p>{r.reason}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export const generateMetadata = pageTitle("檢舉中心", "Report");
