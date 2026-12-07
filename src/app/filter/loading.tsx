import { language } from "@/server/language";
export default async function Loading() {
  const t = await language();
  return (
    <section className="pm-panel" role="status">
      {t("正在載入毛孩資料，請稍候。", "Loading, please wait.")}
    </section>
  );
}
