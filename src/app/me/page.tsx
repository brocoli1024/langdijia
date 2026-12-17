import { randomInt } from "node:crypto";
import { accountName, display } from "@/lib/display";
import { checkinPath, noticeBody, noticeTitle } from "@/lib/notice-display";
import { petPhotos } from "@/lib/pet-photos";
import { pageTitle } from "@/server/pageTitle";
import { db } from "@/server/db";
import Image from "next/image";
import Link from "next/link";
import { requireUser } from "@/server/session";
import { language } from "@/server/language";
import { logout } from "../auth/actions";
import styles from "./account.module.css";

type NavKey =
  | "favorites"
  | "sponsorships"
  | "applications"
  | "followups"
  | "profile"
  | "preferences"
  | "privacy";

type NavItem = readonly [path: NavKey, zh: string, en: string];

const COMPANION_LINKS: readonly NavItem[] = [
  ["favorites", "喜歡的毛孩", "Favorites"],
  ["sponsorships", "我的物資認購", "My supply pledges"],
  ["applications", "領養進度", "Applications"],
  ["followups", "領養後近況", "Post-adoption check-ins"],
];

const SETTING_LINKS: readonly NavItem[] = [
  ["profile", "基本資料與帳號復原", "Profile and recovery"],
  ["preferences", "偏好分析", "Preferences"],
  ["privacy", "資料與隱私", "Privacy"],
];

function NavIcon({ kind }: { kind: NavKey }) {
  const props = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: "false" as const,
  };
  switch (kind) {
    case "favorites":
      return (
        <svg {...props}>
          <path d="M12 20s-7-4.6-8.8-8.7C2 8.5 3.6 5.5 6.8 5.2c1.9-.2 3.6.8 5.2 2.5 1.6-1.7 3.3-2.7 5.2-2.5 3.2.3 4.8 3.3 3.6 6.1C19 15.4 12 20 12 20z" />
        </svg>
      );
    case "sponsorships":
      return (
        <svg {...props}>
          <rect x="3.5" y="10" width="17" height="10" rx="2" />
          <path d="M2.5 7.5h19v2.5h-19zM12 7.5V20M12 7.5c-.4-2.1-2-3.5-3.6-3.5-1.2 0-2 .8-2 1.8 0 1.2 1.1 1.7 5.6 1.7zM12 7.5c.4-2.1 2-3.5 3.6-3.5 1.2 0 2 .8 2 1.8 0 1.2-1.1 1.7-5.6 1.7z" />
        </svg>
      );
    case "applications":
      return (
        <svg {...props}>
          <rect x="5" y="4" width="14" height="17" rx="2" />
          <path d="M9 4.5h6V3a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v1.5zM8.5 11.5l2.2 2.2 4.8-4.7M8.5 17h7" />
        </svg>
      );
    case "followups":
      return (
        <svg {...props}>
          <rect x="4" y="5" width="16" height="15" rx="2" />
          <path d="M8 3v4M16 3v4M4 10h16M9 14.5h6M9 17.5h3.5" />
        </svg>
      );
    case "profile":
      return (
        <svg {...props}>
          <circle cx="12" cy="8.2" r="3.6" />
          <path d="M5 19.5c1.1-3.5 3.8-5.3 7-5.3s5.9 1.8 7 5.3" />
        </svg>
      );
    case "preferences":
      return (
        <svg {...props}>
          <path d="M4 7h16M4 12h16M4 17h16" />
          <circle cx="9" cy="7" r="2" fill="var(--paper)" />
          <circle cx="15" cy="12" r="2" fill="var(--paper)" />
          <circle cx="10" cy="17" r="2" fill="var(--paper)" />
        </svg>
      );
    case "privacy":
      return (
        <svg {...props}>
          <path d="M12 3l7 3v5.5c0 4.6-2.9 7.8-7 9.5-4.1-1.7-7-4.9-7-9.5V6l7-3z" />
          <path d="M9.5 12l1.8 1.8 3.6-3.8" />
        </svg>
      );
  }
}

function ChevronIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function CompanionIllustration() {
  return (
    <svg
      className={styles.bannerSvg}
      viewBox="0 0 360 220"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Sky backdrop and soft flat sun */}
      <rect width="360" height="220" rx="18" fill="#eef4e4" />
      <circle cx="298" cy="48" r="24" fill="#f2e5b3" />
      <path
        d="M52 54c0-7 6-12 13-12 4 0 8 2 10 5 2-2 5-3 8-3 6 0 11 4 12 10h2c5 0 9 4 9 9H44c0-5 3-9 8-9z"
        fill="#fffdf5"
      />
      <path
        d="M206 42c0-5 4-9 10-9 3 0 6 1 8 4 2-1 4-2 6-2 5 0 9 3 9 7h2c4 0 7 3 7 7h-48c0-4 2-7 6-7z"
        fill="#fffdf5"
      />

      {/* Layered rolling hills */}
      <path
        d="M0 154c54-28 118-32 184-12 62 19 120 12 176-18v96H0v-66z"
        fill="#cde0bf"
      />
      <path
        d="M0 170c74-24 148-26 226-4 50 14 96 10 134-6v60H0v-50z"
        fill="#a7c796"
      />
      <path
        d="M0 186c92-18 192-18 360 2v32H0v-34z"
        fill="#7fa877"
      />

      {/* Grass blades and wildflowers in background */}
      <g stroke="#44684f" strokeWidth="2.2" strokeLinecap="round">
        <path d="M36 178c-3-10-2-18 2-26M42 179c2-9 6-15 11-20M48 180c4-6 8-9 12-11" />
        <path d="M308 174c-2-11 0-19 4-26M314 176c4-9 8-14 13-18M302 176c-5-7-9-11-14-14" />
      </g>
      <circle cx="62" cy="164" r="3.5" fill="#fffdf5" />
      <circle cx="62" cy="164" r="1.4" fill="#e28743" />
      <circle cx="326" cy="156" r="3.5" fill="#fffdf5" />
      <circle cx="326" cy="156" r="1.4" fill="#f2e5b3" />

      {/* Warm dog sitting on the left */}
      <g>
        {/* Wagging tail */}
        <path
          d="M112 166c-18-4-27-16-24-28 2-7 9-9 13-4 3 4 1 11 4 16 3 5 8 8 13 9"
          fill="#c98a55"
          stroke="#283e32"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Body */}
        <path
          d="M112 177c-2-32 10-58 34-61 24-3 42 16 44 48 1 11-4 17-14 17h-52c-8 0-12-1-12-4z"
          fill="#d2945e"
          stroke="#283e32"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Cream chest */}
        <path
          d="M138 124c14 0 23 14 23 36 0 10-4 17-12 20h-19c-8-4-11-13-10-25 1-19 7-31 18-31z"
          fill="#fff5e4"
        />
        {/* Collar & tag */}
        <path
          d="M126 121c12 7 29 7 42-1"
          stroke="#b43b10"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle
          cx="148"
          cy="132"
          r="5"
          fill="#f2e5b3"
          stroke="#283e32"
          strokeWidth="1.8"
        />
        {/* Floppy ears */}
        <path
          d="M118 82c-13 6-18 22-12 34 4 8 14 7 18-2 4-9 4-22-6-32z"
          fill="#9d6136"
          stroke="#283e32"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path
          d="M174 80c12 7 16 23 10 34-4 8-13 7-17-2-4-9-3-22 7-32z"
          fill="#9d6136"
          stroke="#283e32"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        {/* Head */}
        <path
          d="M118 93c0-20 14-32 30-32 17 0 30 13 30 32 0 18-13 31-30 31-17 0-30-12-30-31z"
          fill="#d2945e"
          stroke="#283e32"
          strokeWidth="2.4"
        />
        {/* Muzzle */}
        <ellipse cx="149" cy="107" rx="17" ry="12.5" fill="#fff5e4" />
        {/* Eyes */}
        <circle cx="136" cy="92" r="3.4" fill="#112f26" />
        <circle cx="134.8" cy="90.8" r="1.2" fill="#fffdf5" />
        <circle cx="161" cy="92" r="3.4" fill="#112f26" />
        <circle cx="159.8" cy="90.8" r="1.2" fill="#fffdf5" />
        {/* Nose & smile */}
        <ellipse cx="149" cy="102" rx="5.2" ry="3.8" fill="#283e32" />
        <path
          d="M149 106v4M143 111c2.2 2.6 4.5 2.6 6 0 1.5 2.6 3.8 2.6 6 0"
          stroke="#283e32"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Soft cheek blush */}
        <ellipse cx="129" cy="101" rx="4.5" ry="2.6" fill="#f4dbc4" />
        <ellipse cx="168" cy="101" rx="4.5" ry="2.6" fill="#f4dbc4" />
        {/* Front paws */}
        <ellipse
          cx="134"
          cy="181"
          rx="11"
          ry="6.5"
          fill="#fff5e4"
          stroke="#283e32"
          strokeWidth="2.2"
        />
        <ellipse
          cx="160"
          cy="181"
          rx="11"
          ry="6.5"
          fill="#fff5e4"
          stroke="#283e32"
          strokeWidth="2.2"
        />
      </g>

      {/* Cute orange tabby cat snuggling on the right */}
      <g>
        {/* Ears */}
        <path
          d="M196 105l4-24 18 14z"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path d="M201 101l2-13 10 8z" fill="#f4dbc4" />
        <path
          d="M248 105l-4-24-18 14z"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path d="M243 101l-2-13-10 8z" fill="#f4dbc4" />
        {/* Body leaning warmly into the dog */}
        <path
          d="M188 176c-4-27 8-50 32-52 24-2 41 15 41 42 0 11-6 17-16 17h-45c-7 0-11-2-12-7z"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Back tabby stripes */}
        <path
          d="M242 138c6 1 11 4 14 8M245 149c6 1 11 3 14 7M244 160c5 1 10 3 13 6"
          stroke="#b85b25"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* Cream chest */}
        <ellipse cx="218" cy="157" rx="14" ry="18" fill="#fff6e8" />
        {/* Head */}
        <ellipse
          cx="222"
          cy="115"
          rx="27"
          ry="23"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.4"
        />
        {/* Forehead tabby stripes */}
        <path
          d="M222 93v9M214 95l2 8M230 95l-2 8"
          stroke="#b85b25"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {/* Muzzle */}
        <ellipse cx="222" cy="123" rx="13" ry="8.5" fill="#fff6e8" />
        {/* Happy curved eyes */}
        <path
          d="M207 115c2.2-3.4 6.2-3.4 8.4 0M228.6 115c2.2-3.4 6.2-3.4 8.4 0"
          stroke="#112f26"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Nose & mouth */}
        <path d="M219.5 120.5h5l-2.5 3z" fill="#b43b10" />
        <path
          d="M217.5 125.5c1.8 2 3.4 2 4.5 0 1.1 2 2.7 2 4.5 0"
          stroke="#283e32"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Whiskers */}
        <path
          d="M198 119l-10-2M198 124l-10 2M246 119l10-2M246 124l10 2"
          stroke="#283e32"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Curled striped tail wrapping in front */}
        <path
          d="M256 173c14-1 22-10 18-19-3-7-12-8-17-3"
          stroke="#283e32"
          strokeWidth="13.5"
          strokeLinecap="round"
        />
        <path
          d="M256 173c14-1 22-10 18-19-3-7-12-8-17-3"
          stroke="#e28743"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {/* Front paws */}
        <ellipse
          cx="207"
          cy="182"
          rx="9.5"
          ry="5.8"
          fill="#fff6e8"
          stroke="#283e32"
          strokeWidth="2.1"
        />
        <ellipse
          cx="228"
          cy="182"
          rx="9.5"
          ry="5.8"
          fill="#fff6e8"
          stroke="#283e32"
          strokeWidth="2.1"
        />
      </g>

      {/* Foreground grass tufts & small leaves */}
      <g stroke="#245941" strokeWidth="2.2" strokeLinecap="round">
        <path d="M90 198c-2-7-1-13 2-18M95 198c3-6 6-10 10-13" />
        <path d="M274 196c-3-7-2-13 1-19M280 196c3-6 7-10 11-13" />
      </g>
      <circle cx="184" cy="194" r="3" fill="#fffdf5" />
      <circle cx="184" cy="194" r="1.2" fill="#e28743" />
      <circle cx="264" cy="192" r="2.8" fill="#f2e5b3" />
    </svg>
  );
}

function isEligiblePetPhoto(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  const pathOnly = lower.split(/[?#]/, 1)[0] ?? "";
  if (
    pathOnly.startsWith("/api/pet-art/") ||
    pathOnly.startsWith("/art/") ||
    pathOnly.endsWith(".svg") ||
    lower.startsWith("data:image/svg+xml")
  ) {
    return false;
  }
  return true;
}

function resolvePetPhoto(photoUrls: string): string | null {
  try {
    const raw = JSON.parse(photoUrls);
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const candidates = petPhotos(photoUrls).filter(
      (url): url is string =>
        typeof url === "string" && isEligiblePetPhoto(url),
    );
    if (candidates.length === 0) return null;
    const uploaded = candidates.find((url) =>
      url.trim().toLowerCase().startsWith("/api/rehoming/"),
    );
    if (uploaded) return uploaded;
    const nonPortrait = candidates.find(
      (url) => !url.trim().toLowerCase().startsWith("/pets/portraits/"),
    );
    return nonPortrait ?? candidates[0] ?? null;
  } catch {
    return null;
  }
}

interface FeaturedPet {
  id: string;
  name: string;
  photo: string;
  isDemo: boolean;
}

async function loadFeaturedPet(): Promise<FeaturedPet | null> {
  const publicPets = await db.pet.findMany({
    where: {
      status: "AVAILABLE",
      OR: [{ listing: null }, { listing: { status: "PUBLISHED" } }],
    },
    select: {
      id: true,
      name: true,
      photoUrls: true,
      isDemo: true,
    },
  });
  const withPhoto: FeaturedPet[] = publicPets.flatMap((pet) => {
    const photo = resolvePetPhoto(pet.photoUrls);
    return photo
      ? [{ id: pet.id, name: pet.name, photo, isDemo: pet.isDemo }]
      : [];
  });
  if (withPhoto.length === 0) return null;
  const nonDemoPets = withPhoto.filter((pet) => !pet.isDemo);
  const petPool = nonDemoPets.length > 0 ? nonDemoPets : withPhoto;
  if (petPool.length === 0) return null;
  return petPool[randomInt(0, petPool.length)] ?? null;
}

export default async function Me() {
  const u = await requireUser(),
    t = await language();
  const en = t("zh", "en") === "en";
  const [backupCount, notices, featuredPet] = await Promise.all([
    u.isDemo
      ? Promise.resolve(1)
      : db.recoveryCode.count({ where: { userId: u.id, kind: "backup" } }),
    db.notification.findMany({
      where: { userId: u.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, title: true, message: true, createdAt: true },
    }),
    loadFeaturedPet(),
  ]);
  const needsBackup = !u.isDemo && !backupCount;
  const isAdmin = u.role === "ADMIN";
  const isShelterStaff = u.role === "SHELTER_STAFF";
  const settingLinks = isShelterStaff
    ? SETTING_LINKS.filter(([path]) => path !== "preferences")
    : SETTING_LINKS;
  const applicationHref =
    isShelterStaff && u.shelterId
      ? "/shelter/applications"
      : "/me/applications";
  const hasRoleLink = isAdmin || isShelterStaff;

  return (
    <section className={`pm-panel ${styles.page}`}>
      <header className={styles.banner}>
        <div className={styles.bannerCopy}>
          <span className={styles.eyebrow}>{t("我的帳戶", "My account")}</span>
          <h1 className={styles.name}>{accountName(u.id, u.name, en)}</h1>
          {hasRoleLink && (
            <div className={styles.roleLinks}>
              {u.role === "ADMIN" && (
                <Link href="/admin" className={styles.roleLink}>
                  <span>{t("平台管理", "Platform administration")}</span>
                  <ChevronIcon />
                </Link>
              )}
              {u.role === "SHELTER_STAFF" && (
                <Link href="/shelter" className={styles.roleLink}>
                  <span>{t("收容所管理", "Shelter dashboard")}</span>
                  <ChevronIcon />
                </Link>
              )}
            </div>
          )}
        </div>
        <div className={styles.bannerArt}>
          {featuredPet ? (
            <Link
              href={`/pets/${featuredPet.id}`}
              className={styles.petSpot}
              aria-label={`${display(featuredPet.name, en)} · ${t("查看詳情", "View profile")}`}
            >
              <Image
                src={featuredPet.photo}
                alt={display(featuredPet.name, en)}
                width={360}
                height={220}
                unoptimized
                className={styles.petSpotImg}
              />
              <span className={styles.petSpotCaption}>
                <strong className={styles.petSpotName}>
                  {display(featuredPet.name, en)}
                </strong>
                {featuredPet.isDemo && (
                  <span className={styles.petSpotDemo}>
                    {t("示意照", "Illustrative photo")}
                  </span>
                )}
              </span>
            </Link>
          ) : (
            <CompanionIllustration />
          )}
        </div>
      </header>

      {needsBackup && (
        <div className={styles.backupNotice} role="status">
          <p className={styles.backupText}>
            <Link href="/me/profile#recovery" className={styles.backupLink}>
              <u>{t("先保存一次性備援碼", "Save a one-time recovery code")}</u>
            </Link>
            {t("，忘記密碼時可用。", " in case you forget your password.")}
          </p>
        </div>
      )}

      <div className={styles.workspace}>
        <div className={styles.navColumn}>
          <nav aria-label={t("帳戶導覽", "Account navigation")}>
            {isShelterStaff ? (
              <div className={styles.navGroup}>
                <h2 className={styles.groupTitle}>
                  {t("帳戶設定", "Account settings")}
                </h2>
                <div className={styles.navList}>
                  {settingLinks.map(([path, zh, enLabel]) => (
                    <Link
                      key={path}
                      href={"/me/" + path}
                      className={styles.navRow}
                    >
                      <span className={styles.navIcon}>
                        <NavIcon kind={path} />
                      </span>
                      <span className={styles.navLabel}>{t(zh, enLabel)}</span>
                      <span className={styles.navArrow}>
                        <ChevronIcon />
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : isAdmin ? (
              <>
                <div className={styles.navGroup}>
                  <h2 className={styles.groupTitle}>
                    {t("帳戶設定", "Account settings")}
                  </h2>
                  <div className={styles.navList}>
                    {SETTING_LINKS.map(([path, zh, enLabel]) => (
                      <Link
                        key={path}
                        href={"/me/" + path}
                        className={styles.navRow}
                      >
                        <span className={styles.navIcon}>
                          <NavIcon kind={path} />
                        </span>
                        <span className={styles.navLabel}>
                          {t(zh, enLabel)}
                        </span>
                        <span className={styles.navArrow}>
                          <ChevronIcon />
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                <details className={styles.personalDetails}>
                  <summary className={styles.personalSummary}>
                    <span>
                      {t("個人領養功能", "Personal adoption features")}
                    </span>
                    <span className={styles.summaryArrow}>
                      <ChevronIcon />
                    </span>
                  </summary>
                  <div className={styles.navList}>
                    {COMPANION_LINKS.map(([path, zh, enLabel]) => (
                      <Link
                        key={path}
                        href={"/me/" + path}
                        className={styles.navRow}
                      >
                        <span className={styles.navIcon}>
                          <NavIcon kind={path} />
                        </span>
                        <span className={styles.navLabel}>
                          {t(zh, enLabel)}
                        </span>
                        <span className={styles.navArrow}>
                          <ChevronIcon />
                        </span>
                      </Link>
                    ))}
                  </div>
                </details>
              </>
            ) : (
              <>
                <div className={styles.navGroup}>
                  <h2 className={styles.groupTitle}>
                    {t("領養與陪伴", "Adoption & care")}
                  </h2>
                  <div className={styles.navList}>
                    {COMPANION_LINKS.map(([path, zh, enLabel]) => (
                      <Link
                        key={path}
                        href={"/me/" + path}
                        className={styles.navRow}
                      >
                        <span className={styles.navIcon}>
                          <NavIcon kind={path} />
                        </span>
                        <span className={styles.navLabel}>
                          {t(zh, enLabel)}
                        </span>
                        <span className={styles.navArrow}>
                          <ChevronIcon />
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                <div className={styles.navGroup}>
                  <h2 className={styles.groupTitle}>
                    {t("帳戶設定", "Account settings")}
                  </h2>
                  <div className={styles.navList}>
                    {SETTING_LINKS.map(([path, zh, enLabel]) => (
                      <Link
                        key={path}
                        href={"/me/" + path}
                        className={styles.navRow}
                      >
                        <span className={styles.navIcon}>
                          <NavIcon kind={path} />
                        </span>
                        <span className={styles.navLabel}>
                          {t(zh, enLabel)}
                        </span>
                        <span className={styles.navArrow}>
                          <ChevronIcon />
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              </>
            )}
          </nav>

          <div className={styles.logoutArea}>
            <form action={logout} className={styles.logoutForm}>
              <button type="submit" className={styles.logoutBtn}>
                {t("登出", "Sign out")}
              </button>
            </form>
          </div>
        </div>

        <section
          className={styles.noticeColumn}
          aria-labelledby="recent-notices-heading"
        >
          <h2 id="recent-notices-heading" className={styles.noticeHeading}>
            {t("近期通知", "Recent notifications")}
          </h2>
          {notices.length > 0 ? (
            <ul className={styles.timeline}>
              {notices.map((n) => {
                const embeddedPath =
                  checkinPath(n.message) ??
                  n.message.match(
                    /(?:^|\s)(\/me\/adopted\/[\w-]+(?:\/photos\?month=(?:1|2|3|6|9|12))?)(?=\s|$)/,
                  )?.[1];
                const isApplicationNotice =
                  /^(?:領養申請|領養進度)|Adoption application|Application update/.test(
                    n.title,
                  ) ||
                  /^.+ · (?:SUBMITTED|IN_REVIEW|NEED_INFO|HOME_VISIT|APPROVED|REJECTED|WITHDRAWN)$/.test(
                    n.message,
                  );
                const href =
                  embeddedPath ??
                  (isApplicationNotice ? applicationHref : undefined);
                return (
                  <li key={n.id} className={styles.timelineItem}>
                    <small className={styles.noticeDate}>
                      {n.createdAt.toLocaleDateString(t("zh-TW", "en"), {
                        timeZone: "Asia/Taipei",
                      })}
                    </small>
                    <strong className={styles.noticeTitle}>
                      {noticeTitle(n.title, en)}
                    </strong>
                    <p className={styles.noticeBody}>
                      {noticeBody(
                        embeddedPath
                          ? n.message.replace(embeddedPath, "").trim()
                          : n.message,
                        en,
                      )}
                    </p>
                    {href && (
                      <Link href={href} className={styles.noticeAction}>
                        <span>
                          {href.startsWith("/me/followups#")
                            ? t("查看本期回報", "Open this check-in")
                            : href.includes("/photos?")
                              ? t("前往成長相簿", "Open photo album")
                              : href === "/shelter/applications"
                                ? t("前往領養申請審核", "Review applications")
                                : href === "/me/applications"
                                  ? t("查看領養進度", "View applications")
                                  : t("查看領養旅程", "View journey")}
                        </span>
                        <ChevronIcon />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={styles.emptyNotices}>
              <span className={styles.emptyIcon} aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4s2-1.5 2-6.5zM10 19a2 2 0 0 0 4 0" />
                </svg>
              </span>
              <p className={styles.emptyText}>
                {t(
                  "目前沒有新通知，領養進度更新或近況回報提醒會顯示在這裡。",
                  "No notifications yet. Application updates and check-in reminders will appear here.",
                )}
              </p>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

export const generateMetadata = pageTitle("我的帳戶", "My account");
