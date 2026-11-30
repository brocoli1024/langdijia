import Link from "next/link";
import type { Lang } from "./fields";
export function Alternatives({ lang }: { lang: Lang }) {
  return (
    <nav
      aria-label={lang === "en" ? "Other ways to help" : "其他參與方式"}
      className="form-links"
    >
      {[
        ["/play", "為毛孩賺飼料積分", "Earn kibble points"],
        ["/donate", "捐款支持", "Donate"],
        ["/volunteer", "參與志工或中途寄養", "Volunteer or foster"],
        ["/match", "生活習慣配對", "Lifestyle matching"],
      ].map(([href, z, e]) => (
        <Link key={href} href={href}>
          {lang === "en" ? e : z}
        </Link>
      ))}
    </nav>
  );
}
