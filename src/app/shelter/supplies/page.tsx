import { supplyText } from "@/lib/supply-display";
import { pageTitle } from "@/server/pageTitle";
export const generateMetadata = pageTitle(
  "物資需求管理",
  "Manage supply needs",
);
import Link from "next/link";
import type { SupplyNeed } from "@prisma/client";
import { staff } from "@/server/staff";
import { language } from "@/server/language";
import { staffNeeds, lastDay } from "@/server/supply-needs";
import {
  Category,
  label,
  Summary,
  Feedback,
  RecordRow,
  type Query,
  type T,
} from "../../sponsorship/ui";
import { submit } from "../../sponsorship/actions";
function Editor({ t, n, locked }: { t: T; n?: SupplyNeed; locked?: boolean }) {
  return (
    <details>
      <summary>
        {n ? t("編輯需求", "Edit need") : t("新增物資需求", "New supply need")}
      </summary>
      <form action={submit}>
        <input type="hidden" name="op" value="save" />
        {n && (
          <>
            <input type="hidden" name="id" value={n.id} />
            <input type="hidden" name="version" value={n.version} />
          </>
        )}
        <Category t={t} value={n?.category} />
        {locked && (
          <p>
            {t(
              "已有認購，品項、規格與單位已鎖定。",
              "Existing pledges lock the item, specifications and unit.",
            )}
          </p>
        )}
        {(
          [
            ["item", t("品項", "Item"), 80],
            ["specification", t("規格", "Specifications"), 240],
            ["unit", t("單位", "Unit"), 16],
            ["purpose", t("用途", "Purpose"), 500],
            [
              "delivery",
              t(
                "交付說明（公開，請勿填個資）",
                "Delivery instructions (public, omit personal data)",
              ),
              600,
            ],
          ] as const
        ).map(([k, title, max]) => (
          <label key={k}>
            {title}
            <textarea
              name={k}
              required
              maxLength={max}
              defaultValue={n?.[k]}
              readOnly={locked && max <= 240}
            />
          </label>
        ))}
        <label>
          {t("需求量", "Target quantity")}
          <input
            name="quantity"
            type="number"
            min={1}
            max={1000000}
            required
            defaultValue={n?.quantity}
          />
        </label>
        <label>
          {t("截止日（台北）", "Deadline (Taipei)")}
          <input
            name="deadline"
            type="date"
            required
            defaultValue={n && lastDay(n.deadline)}
          />
        </label>
        {n?.status !== "PUBLISHED" && (
          <button name="status" value="DRAFT">
            {t("儲存草稿", "Save draft")}
          </button>
        )}
        <button name="status" value="PUBLISHED">
          {t("儲存並發布", "Save and publish")}
        </button>
      </form>
    </details>
  );
}
export default async function Page({ searchParams }: Query) {
  const rows = await staffNeeds(await staff()),
    t = await language();
  return (
    <div className="pm-panel supplies">
      <Link href="/shelter">
        {t("返回收容所工作台", "Back to shelter dashboard")}
      </Link>
      <h1>{t("物資需求管理", "Manage supply needs")}</h1>
      <Feedback t={t} q={await searchParams} />
      <Editor t={t} />
      {rows.map((n) => (
        <article key={n.id}>
          <h2>
            {supplyText(t, n.id, n.item)} · {label(t, n.status)}
          </h2>
          <Summary t={t} n={n} />
          {n.status !== "CLOSED" && (
            <Editor t={t} n={n} locked={!!n.pledges.length} />
          )}
          {n.status === "PUBLISHED" && (
            <details>
              <summary>{t("停止接受認購", "Close to new pledges")}</summary>
              <form action={submit}>
                <input type="hidden" name="id" value={n.id} />
                <input type="hidden" name="version" value={n.version} />
                <button name="op" value="close">
                  {t(
                    "確認關閉，既有認購仍可交付",
                    "Close permanently and keep existing pledges",
                  )}
                </button>
              </form>
            </details>
          )}
          {n.pledges.map((p) => (
            <RecordRow
              staff
              key={p.id}
              p={p}
              unit={supplyText(t, n.id, n.unit)}
              t={t}
            />
          ))}
        </article>
      ))}
    </div>
  );
}
