import { siteLanguage } from "@/components/site-messages";
import { PromoVideo } from "@/features/promo/PromoVideo";
import { pageTitle } from "@/server/pageTitle";
export const generateMetadata = pageTitle("領養後的故事", "Life after adoption");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ film?: string }>;
}) {
  const { locale } = await siteLanguage();
  return <PromoVideo locale={locale} film={(await searchParams).film} />;
}
