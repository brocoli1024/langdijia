import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { PetStories } from "@/features/photos/PhotoGallery";
import { language } from "@/server/language";
export default async function Stories() {
  const t = await language();
  return (
    <div className="pm-panel">
      <Link href="/guides">{t("領養指南", "Adoption guides")}</Link>
      <h1>{t("後來的故事", "Life after adoption")}</h1>
      <PetStories />
    </div>
  );
}

export const generateMetadata = pageTitle("後來的故事", "Adoption stories");
