import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { siteLanguage } from "@/components/site-messages";
import { AftercareAsk } from "@/features/aftercare/AftercareAsk";
export default async function AskPage() {
  const { locale } = await siteLanguage();
  return (
    <div className="reading care-reading">
      <Link href="/aftercare">
        {locale === "en" ? "Back to the care library" : "返回照護知識庫"}
      </Link>
      <h1>
        {locale === "en" ? "Ask about life after adoption" : "領養後的日常問題"}
      </h1>
      <AftercareAsk />
    </div>
  );
}

export const generateMetadata = pageTitle("照護問答", "Aftercare questions");
