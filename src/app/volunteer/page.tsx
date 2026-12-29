import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { publicShelterFilter } from "@/server/shelter-filter";
import { language } from "@/server/language";
import { pledge } from "./submit";
import "@/features/forms/forms.css";
export default async function Volunteer({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  const t = await language();
  const shelters = await db.shelter.findMany({
    where: publicShelterFilter,
    orderBy: { name: "asc" },
  });
  const sent =
    (await searchParams).sent === "1" &&
    (await db.volunteerPledge.findFirst({ where: { userId: u.id } }));
  return (
    <div className="flow-wrap">
      <h1>{t("志工與中途寄養", "Volunteer or foster")}</h1>
      <p>
        {t(
          "讓收容所知道你能提供的時間與協助。",
          "Tell the shelter when and how you can help.",
        )}
      </p>
      {sent && (
        <p role="status">
          {t(
            "意願已送出，收容所已收到通知。",
            "Your pledge has been sent to the shelter.",
          )}
        </p>
      )}
      {shelters.length ? (
        <form className="flow-panel flow-fields" action={pledge}>
          <label>
            {t("服務類型", "How you can help")}
            <select name="kind">
              <option value="VOLUNTEER">{t("志工服務", "Volunteer")}</option>
              <option value="FOSTER">{t("中途寄養", "Foster")}</option>
            </select>
          </label>
          <label>
            {t("收容所", "Shelter")}
            <select name="shelterId" required>
              {shelters.map((s) => (
                <option key={s.id} value={s.id}>
                  {localize(s.name)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("可服務時段", "Availability")}
            <input name="availability" maxLength={200} required />
          </label>
          <label>
            {t("備註（選填）", "Optional note")}
            <textarea name="note" maxLength={1000} />
          </label>
          <button>{t("送出意願", "Send pledge")}</button>
        </form>
      ) : (
        <p className="flow-panel" role="status">
          {t(
            "目前沒有已驗證且開放中的合作收容所可供申請志工或中途寄養。",
            "No verified, active partner shelters are currently available for volunteer or foster pledges.",
          )}
        </p>
      )}
    </div>
  );
}

export const generateMetadata = pageTitle("志工服務", "Volunteer");
