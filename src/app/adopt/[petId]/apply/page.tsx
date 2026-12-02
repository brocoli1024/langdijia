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
  const u = await requireUser();
  const { petId } = await params;
  const pet = await db.pet.findUnique({ where: { id: petId } });
  if (!pet) notFound();
  const row = await db.adoptionApplication.findFirst({
    where: { userId: u.id, petId },
    orderBy: { createdAt: "desc" },
  });
  const data =
    row?.status === "DRAFT"
      ? open<{ answers?: Answers; step?: number }>(row.answers)
      : {};
  const lang = await formLocale();
  const en = lang === "en";
  return (
    <div className="flow-wrap">
      <h1>
        {en ? "Apply to adopt " : "申請領養 "}
        {pet.name}
      </h1>
      <p>
        {en
          ? "The shelter reviews every submitted application. You can return to your draft anytime."
          : "送出後由收容所人員審核，填寫途中可隨時儲存草稿。"}
      </p>
      {pet.status === "AVAILABLE" && (!row || row.status === "DRAFT") ? (
        <Wizard
          lang={lang}
          petId={petId}
          initial={{ name: u.name, email: u.email, ...data.answers }}
          start={data.step ?? 0}
        />
      ) : (
        <Link href="/me/applications">
          {en ? "View your applications" : "查看我的申請"}
        </Link>
      )}
    </div>
  );
}

export const generateMetadata = pageTitle("領養申請", "Apply to adopt");
