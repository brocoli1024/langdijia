import { writableAttempt, latestAttempt } from "@/server/application-attempt";
import { recordLabel } from "@/server/recordLabel";
import { basicFor } from "@/server/member-basic";
import { parsePetsSummary } from "@/lib/member-basic";
import { pageTitle } from "@/server/pageTitle";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { Wizard } from "@/features/forms/Wizard";
import { formLocale } from "@/features/forms/locale";
import { open } from "@/server/adoption/private-data";
import type { Answers } from "@/features/forms/fields";
import Link from "next/link";
export default async function Apply({
  params,
}: {
  params: Promise<{ petId: string }>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  const { petId } = await params;
  const pet = await db.pet.findUnique({
    where: { id: petId },
    include: { shelter: { select: { disabledAt: true } } },
  });
  if (!pet || pet.moderationStatus !== "VISIBLE") notFound();
  const listing = await db.rehome.findUnique({ where: { petId } });
  if (listing?.ownerId === u.id) notFound();
  const row = await db.adoptionApplication.findFirst({
    where: { userId: u.id, petId },
    include: { attachments: { select: { id: true, kind: true } } },
    orderBy: latestAttempt,
  });
  const attempt = await writableAttempt(db, u.id, petId, row);
  const data =
    row?.status === "DRAFT"
      ? open<{ answers?: Answers; step?: number }>(row.answers)
      : {};
  const draftAttachments = row?.status === "DRAFT" ? row.attachments : [];
  const hasHomePhoto = draftAttachments.some((a) => a.kind === "HOME_PHOTO");
  const startStep =
    (data.step ?? 0) > 4 && !hasHomePhoto ? 4 : (data.step ?? 0);
  const basic = await basicFor(u.id);
  const parsedPets = parsePetsSummary(basic.pets);
  const prefillPets: Answers =
    parsedPets.hasPets === "no"
      ? { petsCount: "0" }
      : parsedPets.hasPets === "yes" && parsedPets.count
        ? {
            petsCount: parsedPets.count,
            petsSpecies: parsedPets.species.join(","),
            petsVaccine: parsedPets.vaccine,
            petsNeuter: parsedPets.neuter,
            ...(parsedPets.cohabitation
              ? { petsCohabitation: parsedPets.cohabitation }
              : {}),
          }
        : {};
  const lang = await formLocale();
  const en = lang === "en";
  return (
    <div className="flow-wrap">
      <h1>
        {en ? "Apply to adopt " : "申請領養 "}
        {localize(pet.name)}
      </h1>
      <p>
        {en
          ? "The shelter or listing owner reviews each application. You can return to your draft anytime."
          : "送出後由收容所或送養人審核，填寫途中可隨時儲存草稿。"}
      </p>
      {pet.status === "AVAILABLE" &&
      !pet.shelter.disabledAt &&
      attempt &&
      (!listing || listing.status === "PUBLISHED") ? (
        <>
          <p>
            {listing &&
              (en
                ? "The listing owner can review your interview answers and contact details after submission."
                : "送出後，這隻毛孩的送養人可查看你的問答與聯絡資料。")}
          </p>
          {row && row.status !== "DRAFT" && (
            <p>
              {en
                ? "This is a new application. Your earlier record stays in My applications. You still need to upload at least one home photo again."
                : "這是新的申請，前次紀錄會保留在「我的領養申請」。仍須重新上傳至少一張住家照片。"}
            </p>
          )}
          <Wizard
            key={attempt}
            attempt={attempt}
            lang={lang}
            petId={petId}
            initial={{
              name: u.name,
              email: u.email,
              ...basic,
              ...prefillPets,
              ...data.answers,
            }}
            attachments={draftAttachments}
            start={startStep}
          />
        </>
      ) : (
        <Link href="/me/applications">
          {en ? "View your applications" : "查看我的申請"}
        </Link>
      )}
    </div>
  );
}

export const generateMetadata = pageTitle("領養申請", "Apply to adopt");
