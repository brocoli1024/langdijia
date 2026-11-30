"use client";
import { useRouter } from "next/navigation";
import { SiteIcon } from "./SiteIcon";
export function LanguageSwitch({
  locale,
  label,
}: {
  locale: string;
  label: string;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="locale"
      aria-label={label}
      onClick={() => {
        document.cookie =
          "NEXT_LOCALE=" +
          (locale === "en" ? "zh-TW" : "en") +
          "; Path=/; Max-Age=31536000; SameSite=Lax";
        router.refresh();
      }}
    >
      <SiteIcon name="globe" size={17} />
      <span>{label}</span>
    </button>
  );
}
