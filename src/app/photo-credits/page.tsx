import { language } from "@/server/language";
import { pageTitle } from "@/server/pageTitle";
import Image from "next/image";
import credits from "./credits.json";
export const generateMetadata = pageTitle("照片來源", "Photo credits");
export default async function Credits() {
  const t = await language();
  return (
    <div className="reading">
      <h1>{t("照片來源", "Photo credits")}</h1>
      <p>
        {t(
          "示範個案使用真實動物的情境照片。照片中的動物並未透過本站送養，年齡、毛色及個性等資料為虛構。",
          "Demo listings use illustrative photographs. The animals pictured are not listed for adoption here. Ages, coats and personalities are fictional.",
        )}
      </p>
      <p>
        {t(
          "首頁及領養入口採用 Pexels 照片。",
          "The homepage and adoption hub use Pexels photos.",
        )}{" "}
        {[1108099, 7210260, 1805164, 1170986].map((n) => (
          <a key={n} href={"https://www.pexels.com/photo/" + n + "/"}>
            {n}{" "}
          </a>
        ))}
      </p>
      <p>
        {t(
          "以下照片來自 Wikimedia Commons，已縮放、轉為 WebP，顯示時可能裁切。各張照片沿用所列原授權。點選作品名稱可查閱原檔與完整署名。",
          "The following Wikimedia Commons images are resized, converted to WebP and may be cropped for display. Each retains its listed licence. Follow the title for the original and full attribution.",
        )}
      </p>
      {credits.map((c) => (
        <section
          id={c.id}
          key={c.id}
          style={{
            display: "flex",
            gap: 16,
            alignItems: "center",
            overflowWrap: "anywhere",
          }}
        >
          <Image
            unoptimized
            width={76}
            height={76}
            style={{ objectFit: "cover" }}
            src={"/pets/portraits/" + c.id + ".webp"}
            alt=""
          />
          <div>
            {c.id} · <a href={c.source}>{c.title}</a>
            <br />
            {c.author} · <a href={c.url}>{c.license}</a>
          </div>
        </section>
      ))}
    </div>
  );
}
