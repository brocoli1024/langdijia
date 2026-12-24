import { admin } from "@/server/staff";
import { db } from "@/server/db";
import { formLocale } from "@/features/forms/locale";
import { open } from "@/server/adoption/private-data";
import { type Data } from "@/lib/rehoming";
import { Details } from "@/app/rehome/Details";
import { review } from "@/app/rehome/actions";
import "@/app/rehome/flow.css";
export default async function Queue({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await admin();
  const en = (await formLocale()) === "en";
  const rows = await db.rehome.findMany({
    where: { status: "PENDING" },
    include: {
      media: { select: { id: true, mime: true }, orderBy: { position: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });
  return (
    <section className="placement">
      <h1>
        {en ? "Review rehoming requests" : "審核會員送養申請"} · {rows.length}
      </h1>
      <p>
        {en
          ? "Check authority, contact details, privacy and media before publishing."
          : "請確認送養權限、聯絡資料與影像內容，檢查公開欄位是否含私人地址或晶片號碼。"}
      </p>
      {(await searchParams).error && (
        <p role="alert">
          {en ? "Provide a reason for rejection." : "退回時請填寫原因。"}
        </p>
      )}
      {rows.map((r) => {
        const data = open<Data>(r.encrypted);
        return (
          <article key={r.id}>
            {!data.rehomeIdentity && (
              <p className="rehome-legacy-note">
                {en
                  ? "Legacy request: sender identity was not recorded."
                  : "舊案件未填寫送養人身分（愛爸愛媽／協會／一般民眾）。"}
              </p>
            )}
            <Details review en={en} a={data} media={r.media} />
            <form action={review}>
              <input type="hidden" name="id" value={r.id} />
              <label>
                {en
                  ? "Feedback to member (required for rejection)"
                  : "給會員的審核意見（退回必填）"}
                <textarea name="note" maxLength={500} />
              </label>
              <button name="decision" value="reject">
                {en ? "Return" : "退回申請"}
              </button>{" "}
              <button name="decision" value="approve">
                {en ? "Approve and publish" : "核准並公開刊登"}
              </button>
            </form>
          </article>
        );
      })}
    </section>
  );
}
