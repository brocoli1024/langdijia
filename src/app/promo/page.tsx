import type { Metadata } from "next";
import { siteLanguage } from "../../components/site-messages";
import { readMedia } from "../../features/promo/media";
import { PromoVideo } from "../../features/promo/PromoVideo";
import en from "../../../messages/promo.en.json";
import zh from "../../../messages/promo.zh-TW.json";
export const dynamic = "force-dynamic";
function absoluteUrl(asset: string) {
  return new URL(
    asset,
    process.env.RENDER_EXTERNAL_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      "http://localhost:3000",
  ).href;
}
export async function generateMetadata(): Promise<Metadata> {
  const [{ locale }, media] = await Promise.all([siteLanguage(), readMedia()]);
  const m = locale === "en" ? en : zh;
  const asset = media?.src || media?.webm;
  return {
    title: m.title,
    description: m.description,
    openGraph: {
      type: asset ? "video.other" : "website",
      title: m.title,
      description: m.description,
      ...(asset
        ? {
            videos: [
              {
                url: absoluteUrl(asset),
                type: media?.src ? "video/mp4" : "video/webm",
              },
            ],
          }
        : {}),
      images: [absoluteUrl(media?.poster || "/art/companions.svg")],
    },
  };
}
export default async function PromoPage() {
  const [{ locale }, media] = await Promise.all([siteLanguage(), readMedia()]);
  const m = locale === "en" ? en : zh;
  const asset = media?.src || media?.webm;
  const structured = asset && {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: m.title,
    description: m.description,
    contentUrl: absoluteUrl(asset),
    thumbnailUrl: absoluteUrl(media?.poster || "/art/companions.svg"),
    inLanguage: locale,
    uploadDate: media?.uploadedAt,
  };
  return (
    <div>
      <PromoVideo media={media} locale={locale} />
      {structured && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structured).replace(/</g, "\\u003c"),
          }}
        />
      )}
    </div>
  );
}
