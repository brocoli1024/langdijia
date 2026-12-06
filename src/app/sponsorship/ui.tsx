import { supplyText } from "@/lib/supply-display";
import type { SupplyNeed, SupplyPledge } from "@prisma/client";
import { open } from "@/server/adoption/private-data";
import { categories, lastDay, totals } from "@/server/supply-needs";
import { submit } from "./actions";
import "./supplies.css";
export type T = (zh: string, en: string) => string;
export type Query = {
  searchParams: Promise<Record<string, string | undefined>>;
};
export function label(t: T, k: string) {
  return (
    (
      {
        FOOD: t("食品", "Food"),
        CARE: t("照護", "Care"),
        CLEANING: t("清潔", "Cleaning"),
        OTHER: t("其他", "Other"),
        DRAFT: t("草稿", "Draft"),
        PUBLISHED: t("已發布", "Published"),
        CLOSED: t("已關閉", "Closed"),
        RESERVED: t("待交付", "Awaiting delivery"),
        SHIPPED: t("已寄出", "Shipped"),
        RECEIVED: t("已收貨", "Received"),
        CANCELLED: t("已取消", "Cancelled"),
      } as Record<string, string>
    )[k] ?? k
  );
}
export function Category({
  t,
  value,
  all,
}: {
  t: T;
  value?: string;
  all?: boolean;
}) {
  return (
    <label>
      {t("物資類別", "Category")}
      <select name="category" defaultValue={value}>
        {all && <option value="">{t("全部", "All")}</option>}
        {categories.map((c) => (
          <option key={c} value={c}>
            {label(t, c)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Feedback({
  t,
  q,
}: {
  t: T;
  q: Awaited<Query["searchParams"]>;
}) {
  return q.error ? (
    <p role="alert">
      {t(
        "未能儲存。請重新確認數量、期限、權限與最新狀態。",
        "Could not save. Check quantity, deadline, permissions and current status.",
      )}
    </p>
  ) : q.saved ? (
    <p role="status">{t("已儲存", "Saved")}</p>
  ) : null;
}
export function Summary({
  t,
  n,
}: {
  t: T;
  n: SupplyNeed & { pledges: Pick<SupplyPledge, "quantity" | "status">[] };
}) {
  const s = totals(n);
  return (
    <>
      <p>
        {label(t, n.category)} · {n.specification}
      </p>
      <p>{supplyText(t, n.id, n.purpose)}</p>
      <progress
        aria-label={t("認購進度", "Pledge progress")}
        value={s.committed}
        max={n.quantity}
      />
      <dl>
        {[
          t("需求", "Target"),
          t("已承諾", "Pledged"),
          t("已收貨", "Received"),
          t("剩餘", "Remaining"),
        ].map((k, i) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              {[n.quantity, s.committed, s.received, s.remaining][i]}{" "}
              {supplyText(t, n.id, n.unit)}
            </dd>
          </div>
        ))}
      </dl>
      <p>
        {t("截止日（台北）", "Deadline (Taipei)")} {lastDay(n.deadline)} ·{" "}
        {s.available
          ? t("可認購", "Available")
          : n.status !== "PUBLISHED"
            ? label(t, n.status)
            : s.expired
              ? t("已截止", "Expired")
              : t("已額滿", "Fully pledged")}
      </p>
    </>
  );
}
export function RecordRow({
  t,
  p,
  unit,
  staff = false,
}: {
  t: T;
  p: SupplyPledge;
  unit: string;
  staff?: boolean;
}) {
  const contact = p.contactCipher ? open<unknown>(p.contactCipher) : null;
  return (
    <section>
      <h3>
        {p.company || t("帳號已刪除", "Deleted account")} · {p.quantity}{" "}
        {supplyText(t, p.needId, unit)} · {label(t, p.status)}
      </h3>
      <p>{typeof contact === "string" ? contact : null}</p>
      <p>
        {t("交付說明", "Delivery")} · {supplyText(t, p.needId, p.delivery)}
      </p>
      {p.reason && <p>{p.reason}</p>}
      {(p.status === "RESERVED" || (staff && p.status === "SHIPPED")) && (
        <>
          <form action={submit}>
            <input type="hidden" name="id" value={p.id} />
            <button name="op" value={staff ? "RECEIVED" : "SHIPPED"}>
              {staff
                ? t("確認整筆收貨", "Confirm full receipt")
                : t("標記已寄出", "Mark shipped")}
            </button>
          </form>
          <details>
            <summary>{t("取消認購", "Cancel pledge")}</summary>
            <form action={submit}>
              <input type="hidden" name="id" value={p.id} />
              {staff && (
                <label>
                  {t("取消原因", "Reason")}
                  <input name="reason" required maxLength={300} />
                </label>
              )}
              <button name="op" value="CANCELLED">
                {t("確認取消", "Confirm cancellation")}
              </button>
            </form>
          </details>
        </>
      )}
    </section>
  );
}
