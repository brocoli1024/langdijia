import { siteLanguage } from "@/components/site-messages";
import { PromoVideo } from "@/features/promo/PromoVideo";
import { pageTitle } from "@/server/pageTitle";
export const generateMetadata = pageTitle("貓咪小劇場", "Little cat stories");
export default async function Page() {
  const { locale } = await siteLanguage();
  return <PromoVideo locale={locale} />;
}
