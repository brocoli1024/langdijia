import { pageTitle } from "@/server/pageTitle";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { checkout } from "../actions";
import { language } from "@/server/language";
export default async function Pay() {
  const ref = (await cookies()).get("paw_payment")?.value;
  if (!ref) redirect("/donate");
  const d = await db.donation.findUnique({ where: { providerRef: ref } });
  if (!d) redirect("/donate");
  const t = await language();
  return (
    <section className="pm-panel narrow">
      <h1>{t("模擬付款", "Mock checkout")}</h1>
      <p>
        NT$ {d.amount} · {t("不會真的扣款", "No charge will be made")}
      </p>
      <form action={checkout}>
        {[
          ["PAID", "成功", "Success"],
          ["FAILED", "失敗", "Failure"],
          ["CANCELLED", "取消", "Cancel"],
        ].map(([v, zh, en]) => (
          <button key={v} name="outcome" value={v}>
            {t(zh, en)}
          </button>
        ))}
      </form>
    </section>
  );
}

export const generateMetadata = pageTitle("確認付款", "Payment");
