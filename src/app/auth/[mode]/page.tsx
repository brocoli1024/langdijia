import { basicFields } from "@/lib/member-basic";
import { pageTitle } from "@/server/pageTitle";
import { returnPath } from "@/lib/returnPath";
import Link from "next/link";
import { notFound } from "next/navigation";
import { authenticate, register } from "../actions";
import { language } from "@/server/language";
export default async function Account({
  params,
  searchParams,
}: {
  params: Promise<{ mode: string }>;
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const next = returnPath((await searchParams).next);
  const mode = (await params).mode;
  if (!["register", "login"].includes(mode)) notFound();
  const create = mode === "register",
    t = await language();
  return (
    <section className="pm-panel narrow">
      <h1>
        {create
          ? t("建立帳號", "Create account")
          : t("登入浪抵家", "Sign in to 浪抵家")}
      </h1>
      <form action={create ? register : authenticate}>
        <input type="hidden" name="next" value={next} />
        {create && (
          <label>
            {t("姓名", "Name")}
            <input name="name" maxLength={50} required autoComplete="name" />
          </label>
        )}
        <label>
          {t("電子郵件", "Email")}
          <input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          {t("密碼", "Password")}
          <input
            name="password"
            type="password"
            autoComplete={create ? "new-password" : "current-password"}
            minLength={create ? 8 : 1}
            required
          />
        </label>
        {create && (
          <fieldset>
            <legend>{t("基本資料", "Basic details")}</legend>
            <p>
              {t(
                "資料會帶入申請表，送出前可以修改。示範網站請填虛構資料。",
                "These details prefill your applications. Use fictional data on this demo.",
              )}
            </p>
            {basicFields.map((f) => (
              <label key={f.key}>
                {t(...f.label)}
                {f.values ? (
                  <select required name={f.key} defaultValue="">
                    <option value="">{t("請選擇", "Select")}</option>
                    {f.values.map((v, i) => (
                      <option key={i} value={i}>
                        {t(...v)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    name={f.key}
                    type={f.input === "textarea" ? "text" : f.input}
                    min={f.key === "people" ? 1 : 0}
                    max={100}
                    maxLength={f.key === "phone" ? 24 : 120}
                  />
                )}
              </label>
            ))}
          </fieldset>
        )}
        {create && (
          <label>
            <input type="checkbox" name="consent" required />{" "}
            {t("我已閱讀並同意", "I accept the")}{" "}
            <Link href="/privacy">{t("隱私權政策", "privacy policy")}</Link>
          </label>
        )}
        {(await searchParams).error && (
          <p role="alert">
            {t(
              "資料有誤或暫時無法處理，請確認後再試。",
              "Check your details and try again.",
            )}
          </p>
        )}
        <button>
          {create ? t("建立帳號", "Register") : t("登入", "Sign in")}
        </button>
      </form>
      <Link
        href={
          (create ? "/auth/login" : "/auth/register") +
          (next ? "?next=" + encodeURIComponent(next) : "")
        }
      >
        {create
          ? t("已有帳號？登入", "Already registered? Sign in")
          : t("第一次來？建立帳號", "New here? Create account")}
      </Link>
      {!create && process.env.RENDER === "true" && (
        <details>
          <summary>{t("試用示範帳號", "Try a demo account")}</summary>
          <p>
            {t(
              "共用領養人帳號，其他訪客也能查看資料。請只填虛構資料。",
              "Shared adopter account. Other visitors can see its data. Use fictional details only.",
            )}
          </p>
          <code>adopter@example.com</code>
          <br />
          <code>Passw0rd!demo</code>
          <p>
            {t(
              "收容所請使用專用密碼",
              "Shelter staff need a separate password",
            )}{" "}
            · staff@example.com
          </p>
        </details>
      )}
      {!create && process.env.RENDER !== "true" && (
        <details>
          <summary>{t("試用示範帳號", "Try a demo account")}</summary>
          <p>
            adopter@example.com
            <br />
            staff@example.com
            <br />
            admin@example.com
          </p>
          <code>Passw0rd!demo</code>
        </details>
      )}
    </section>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ mode: string }>;
}) {
  return (await params).mode === "login"
    ? pageTitle("登入", "Sign in")()
    : pageTitle("建立帳號", "Register")();
}
