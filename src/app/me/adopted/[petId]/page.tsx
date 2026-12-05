import { display } from "@/lib/display";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { language } from "@/server/language";
import { JourneyTimeline } from "@/components/journey-timeline";
import { JourneyHelp } from "@/features/followups/JourneyHelp";
import { AftercareAsk } from "@/features/aftercare/AftercareAsk";
import "@/features/forms/forms.css";
import "@/features/followups/followups.css";

export default async function Journey({
  params,
  searchParams,
}: {
  params: Promise<{ petId: string }>;
  searchParams: Promise<{ help?: string }>;
}) {
  const { petId } = await params,
    u = await requireUser(),
    t = await language();
  const app = await db.adoptionApplication.findFirst({
    where: {
      petId,
      userId: u.id,
      status: "APPROVED",
      followups: { some: { sequence: 1 } },
    },
    select: {
      id: true,
      pet: { select: { name: true, species: true } },
      journey: { select: { petName: true } },
    },
  });
  if (!app) notFound();
  return (
    <div className="pm-panel flow-wrap">
      <Link href="/me/followups">
        {t("返回領養後近況", "Back to check-ins")}
      </Link>
      <h1>
        {display(app.journey?.petName ?? app.pet.name, t("zh", "en") === "en")}{" "}
        · {t("領養旅程", "Adoption journey")}
      </h1>
      <nav className="pm-links">
        <Link href="#care-timeline">{t("照護時間軸", "Care timeline")}</Link>
        <Link href={"/me/adopted/" + petId + "/photos"}>
          {t("成長相簿", "Photo album")}
        </Link>
        <Link href={"/me/followups#pet-" + petId}>
          {t("填寫近況", "Share an update")}
        </Link>
        <Link href="/aftercare">{t("照護知識庫", "Care library")}</Link>
        <Link href="#journey-ask">{t("照護問答", "Care Q&A")}</Link>
        <Link href="#journey-help">{t("向收容所求助", "Ask the shelter")}</Link>
      </nav>
      <section id="care-timeline">
        <JourneyTimeline
          applicationId={app.id}
          userId={u.id}
          en={t("zh", "en") === "en"}
        />
      </section>
      <section id="journey-ask">
        <AftercareAsk
          applicationId={app.id}
          species={app.pet.species}
          helpHref="#journey-help"
        />
      </section>
      <JourneyHelp applicationId={app.id} status={(await searchParams).help} />
    </div>
  );
}

export const generateMetadata = pageTitle("領養旅程", "Adoption journey");
