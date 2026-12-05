import { display } from "@/lib/display";
import Link from "next/link";
import { db } from "@/server/db";
import { currentUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import { tr } from "@/features/forms/fields";
import { swipeText } from "@/features/swipe/messages";
import { quick, life, flags } from "@/lib/adoption-options";
import {
  readOptions,
  saveOptions,
  clearOptions,
} from "@/server/adoption-options";
import { pageTitle } from "@/server/pageTitle";
import "./options.css";
export const generateMetadata = pageTitle(
  "我的領養偏好",
  "My adoption preferences",
);
export default async function Page() {
  const lang = await formLocale(),
    en = lang === "en",
    t = swipeText(en),
    l = (z: string, e: string) => (en ? e : z);
  const u = await currentUser(),
    o = await readOptions(u?.id);
  const cities = Array.from(
    new Set(
      [
        ...(await db.shelter.findMany({ select: { city: true } })).map(
          (s) => s.city,
        ),
        ..."臺北市 新北市 基隆市 桃園市 新竹市 新竹縣 苗栗縣 臺中市 彰化縣 南投縣 雲林縣 嘉義市 嘉義縣 臺南市 高雄市 屏東縣 宜蘭縣 花蓮縣 臺東縣 澎湖縣 金門縣 連江縣".split(
          " ",
        ),
        ...(o.city ? [o.city] : []),
      ].map((c) => c.replace("臺", "台")),
    ),
  );
  const labels = {
    species: [t.cat, t.dog],
    age: [t.baby, t.young, t.adult, t.senior],
    size: [t.small, t.medium, t.large],
    sex: [t.male, t.female],
    city: cities.map((v) => display(v, en)),
  };
  const checks = en
    ? [
        "Include other cities",
        "Exclude pets needing special care",
        "Only spayed or neutered pets",
        "Confirmed suitable with young children",
        "Confirmed suitable with other pets",
      ]
    : [
        "接受跨縣市領養",
        "不接受需要特殊照護的毛孩",
        "只接受已絕育的毛孩",
        "需確認能與幼兒相處",
        "需確認能與其他寵物相處",
      ];
  function field(k: string, title: string, values: string[], names: string[]) {
    return (
      <label key={k}>
        {title}
        <select
          name={k}
          defaultValue={
            k === "city" ? o.city?.replace("臺", "台") || "" : o[k] || ""
          }
        >
          <option value="">{t.any}</option>
          {values.map((v, i) => (
            <option key={v} value={v}>
              {names[i]}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="adoptPrefs">
      <Link href="/discover">← {t.heading}</Link>
      <h1>{t.optionsTitle}</h1>
      <p>
        {u
          ? l("偏好會儲存在你的帳號。", "Saved to your account.")
          : l(
              "訪客設定只保留在此瀏覽器 30 天，登入後使用帳號設定。",
              "Guest settings stay in this browser for 30 days. Signing in switches to account settings.",
            )}
      </p>
      <form action={saveOptions}>
        <section>
          <h2>01　{l("快速篩選", "Quick filters")}</h2>
          <p>
            {l(
              "只選你在意的條件，其他保持不限。儲存後會套用到滑卡和新配對。",
              "Choose what matters. Saved filters apply to discovery and new matches.",
            )}
          </p>
          <div>
            {(Object.keys(quick) as (keyof typeof quick)[]).map((k) =>
              field(k, t[k], k === "city" ? cities : quick[k], labels[k]),
            )}
          </div>
        </section>
        <details open={life.some((f) => o[f.key])}>
          <summary>02　{l("生活適配（選填）", "Lifestyle (optional)")}</summary>
          <p>
            {l(
              "這些答案可調整每批滑卡的順序，相同題目會帶入生活配對。容忍度從 1（低）到 5（高）。",
              "Answers can reorder each batch and prefill matching questions. Tolerance runs from 1 (low) to 5 (high).",
            )}
          </p>
          <div>
            {life.map((f) =>
              field(
                f.key,
                f.key === "trips"
                  ? l("出差或外宿頻率", "Business or overnight travel")
                  : tr(f.label, lang),
                f.values!.map((_, i) => String(i)),
                f.values!.map((v) => tr(v, lang)),
              ),
            )}
          </div>
        </details>
        <section>
          <h2>03　{l("必要條件", "Requirements")}</h2>
          <p>
            {l(
              "選了縣市後，勾選跨縣市即可擴大範圍。若要求相處能力，只顯示收容所已確認的毛孩，仍建議安排見面。",
              "Select a city to limit the search, or include other cities. Compatibility requires shelter confirmation. Arrange an introduction before adopting.",
            )}
          </p>
          {flags.map((k, i) => (
            <label className="prefCheck" key={k}>
              <input
                type="checkbox"
                name={k}
                value="1"
                defaultChecked={!!o[k]}
              />
              {checks[i]}
            </label>
          ))}
        </section>
        <footer>
          <button type="submit">{l("儲存並探索", "Save and explore")}</button>
          <button className="secondary" formAction={clearOptions}>
            {l("清除並恢復不限", "Clear all filters")}
          </button>
        </footer>
      </form>
    </div>
  );
}
