import Image from "next/image";
import { MoreMenu } from "@/components/MoreMenu";
import type { Metadata } from "next";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { siteLanguage } from "../components/site-messages";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { SiteIcon, type SiteIconName } from "../components/SiteIcon";
import { getActiveAnnouncements } from "@/server/platform";
import "./globals.css";
import "./panels.css";
import "./journal.css";

export const metadata: Metadata = {
  title: { default: "浪抵家", template: "%s | 浪抵家" },
  description: "認識正在等家的貓狗，找到與你生活步調相合的毛孩。",
  icons: { icon: "/art/home-mark.svg" },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ m, locale }, announcements] = await Promise.all([
    siteLanguage(),
    getActiveAnnouncements(),
  ]);
  const mainLinks = [
    ["/adopt", locale === "en" ? "Adopt" : "我要領養"],
    ["/rehome", locale === "en" ? "Rehome" : "我要送養"],

    ["/sponsorship", m.sponsor],
    ["/play", m.play],
  ];
  const more = [
    ["/guides", m.guide],
    ["/filter", m.primary],
    ["/discover", m.discover],
    ["/match", m.match],
    ["/promo", m.promo],
    ["/volunteer", m.volunteer],
    ["/about", m.about],
    ["/me", m.mine],
  ];
  const bottom: [string, string, SiteIconName][] = [
    ["/adopt", locale === "en" ? "Adopt" : "領養", "paw"],
    ["/rehome", locale === "en" ? "Rehome" : "送養", "match"],
    ["/sponsorship", m.sponsor, "heart"],
    ["/play", m.play, "play"],
    ["/me", m.mine, "user"],
  ];
  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider
          locale={locale}
          messages={Object.fromEntries(
            Object.entries(m).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === "string",
            ),
          )}
          formats={{}}
          now={new Date()}
          timeZone="Asia/Taipei"
        >
          <a className="skip" href="#main-content">
            {m.skip}
          </a>
          <header className="site-header">
            <div className="container header-inner">
              <Link
                prefetch={false}
                href="/"
                className="brand"
                aria-label={m.footer}
              >
                <Image
                  src="/art/home-mark.svg"
                  alt=""
                  width={52}
                  height={52}
                  unoptimized
                />
                <span>{m.brand}</span>
              </Link>
              <div className="account-tools">
                <LanguageSwitch locale={locale} label={m.language} />
                <Link
                  prefetch={false}
                  className="account-link"
                  href="/me"
                  aria-label={m.login}
                >
                  <SiteIcon name="user" size={16} />
                  <span>{m.login}</span>
                </Link>
              </div>
            </div>
            <div className="directory">
              <div className="container directory-inner">
                <nav className="top-nav" aria-label={m.nav}>
                  {mainLinks.map(([href, label]) => (
                    <Link prefetch={false} href={href} key={href}>
                      {label}
                    </Link>
                  ))}
                </nav>
                <MoreMenu>
                  <summary>
                    {m.resources}
                    <SiteIcon name="down" size={14} />
                  </summary>
                  <div>
                    {more.map(([href, label]) => (
                      <Link prefetch={false} key={label} href={href}>
                        {label}
                      </Link>
                    ))}
                  </div>
                </MoreMenu>
              </div>
            </div>
          </header>
          {announcements.length > 0 && (
            <section
              aria-label={
                locale === "en" ? "Site announcements" : "系統公告與維護通知"
              }
              style={{
                background: "var(--fog)",
                borderBottom: "1px solid var(--line)",
              }}
            >
              <div
                className="container"
                style={{
                  display: "grid",
                  gap: "8px",
                  paddingBlock: "10px",
                }}
              >
                {announcements.map((item) => (
                  <div
                    key={item.id}
                    role={item.severity === "INFO" ? "status" : "alert"}
                    style={{
                      padding: "10px 14px",
                      borderRadius: "10px",
                      background:
                        item.severity === "WARNING"
                          ? "#fdece6"
                          : item.severity === "MAINTENANCE"
                            ? "var(--sun)"
                            : "var(--mint)",
                      borderLeft:
                        item.severity === "WARNING"
                          ? "4px solid var(--accent)"
                          : "4px solid var(--leaf)",
                      color: "var(--ink)",
                      fontSize: "14px",
                      overflowWrap: "anywhere",
                    }}
                  >
                    <strong>
                      {locale === "en" ? item.titleEn : item.titleZh}
                    </strong>{" "}
                    <span>{locale === "en" ? item.bodyEn : item.bodyZh}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
          <footer className="site-footer">
            <div className="container footer-inner">
              <div>
                <strong>{m.footer}</strong>
              </div>
              <nav>
                {[
                  ["/about", m.about],
                  ["/guides", m.guide],
                  [
                    "/donate",
                    locale === "en"
                      ? "Legacy donations and funds"
                      : "歷年捐款與資金流向",
                  ],
                  [
                    "/photo-credits",
                    locale === "en" ? "Photo credits" : "照片來源",
                  ],
                  ["/privacy", m.privacy],
                  ["/terms", m.terms],
                ].map(([href, label]) => (
                  <Link prefetch={false} href={href} key={href}>
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
          </footer>
          <nav className="bottom-nav" aria-label={m.nav}>
            {bottom.map(([href, label, name]) => (
              <Link prefetch={false} key={href} href={href}>
                <SiteIcon name={name} />
                {label}
              </Link>
            ))}
          </nav>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
