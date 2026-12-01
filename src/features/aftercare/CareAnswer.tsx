import Link from "next/link";
import type { CareResponse } from "@/lib/aftercare/grounded";

export function CareAnswer({
  result,
  en,
}: {
  result: CareResponse;
  en: boolean;
}) {
  if (result.kind === "redflag")
    return (
      <div className="care-urgent" role="alert">
        <strong>
          {en ? "Contact a veterinarian promptly" : "請盡快聯絡獸醫"}
        </strong>
        <p>
          {en
            ? "Call your veterinarian or the nearest emergency animal hospital now."
            : "請立即致電獸醫或最近的動物急診醫院。"}
        </p>
      </div>
    );
  if (result.kind === "uncertain")
    return (
      <p>
        {en
          ? "I’m not sure. I couldn’t find a close match in the care library."
          : "我不確定。知識庫裡沒有足夠接近的答案。"}
      </p>
    );
  if (result.kind === "invalid" || result.kind === "limited")
    return (
      <p role="status">
        {result.kind === "limited"
          ? en
            ? "Please try again in a minute."
            : "請稍候一分鐘再試。"
          : en
            ? "Enter a question of up to 600 characters."
            : "請輸入 600 字以內的問題。"}
      </p>
    );
  return (
    <div>
      {result.sources?.map((s) => (
        <div key={s.id} className="care-source">
          <strong>{s.question}</strong>
          <p>{s.answer}</p>
          <Link href={"/aftercare/" + s.slug}>
            {en ? "Read the source article" : "閱讀答案來源文章"}
          </Link>
        </div>
      ))}
    </div>
  );
}
