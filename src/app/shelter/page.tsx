import { SubmitButton } from "@/features/shelter/SubmitButton";
import { parseShelterNotice } from "@/features/shelter/notices";
import { managedShelters } from "@/server/session";
import { recordLabel } from "@/server/recordLabel";
import { ProviderSelect } from "@/features/shelter/ProviderSelect";
import { pageTitle } from "@/server/pageTitle";
import { followupLabels } from "@/features/followups/labels";
import { shelterLabels } from "@/features/shelter/labels";
import { label } from "@/features/adoption/labels";
import { OPEN_APPLICATION_STATUSES } from "@/lib/adoption/state";
import {
  assessStoredApplication,
  openApplicationPayload,
} from "@/server/adoption/assessment";
import { ShelterBowls } from "@/components/ShelterBowls";
import { staff } from "@/server/staff";
import { db } from "@/server/db";
import {
  buildShelterHref,
  parseShelterPetFilter,
  shelterPetWhere,
} from "@/lib/shelter-pets";
import {
  firstSearchParam,
  matchesPetName,
  normalizePetQuery,
  type SearchParamValue,
} from "@/lib/pet-search";
import Link from "next/link";
import { updatePet } from "./actions";
import { switchShelter } from "./switch";
import styles from "./shelter.module.css";

const DASHBOARD_APPS_LIMIT = 20;

export default async function Shelter({
  searchParams,
}: {
  searchParams: Promise<{
    page?: SearchParamValue;
    created?: SearchParamValue;
    pet?: SearchParamValue;
    pets?: SearchParamValue;
    notice?: SearchParamValue;
  }>;
}) {
  const localize = await recordLabel();
  const { m, locale } = await shelterLabels();
  const en = locale === "en";
  const t = (z: string, e: string) => (en ? e : z);
  const q = await searchParams;
  const u = await staff(),
    page = Math.max(0, Math.min(100, Number(firstSearchParam(q.page)) || 0)),
    createdId = firstSearchParam(q.created),
    petQuery = normalizePetQuery(q.pet),
    petsFilter = parseShelterPetFilter(firstSearchParam(q.pets)),
    notice = parseShelterNotice(firstSearchParam(q.notice));
  const now = new Date();

  const [
    shelter,
    accessibleShelters,
    pets,
    totalPetCount,
    listedPetCount,
    hiddenPetCount,
    toReviewCount,
    needInfoCount,
    handoffPendingCount,
    followupPendingCount,
    completedCount,
    fetchedApps,
    created,
  ] = await Promise.all([
    db.shelter.findUnique({
      where: { id: u.shelterId },
      select: { name: true },
    }),
    db.shelter.findMany({
      where: managedShelters(u.id),
      select: { id: true, name: true },
      orderBy: { id: "asc" },
    }),
    db.pet.findMany({
      where: shelterPetWhere(u.shelterId, petsFilter),
      skip: page * 10,
      take: 10,
      orderBy: { id: "asc" },
      select: {
        id: true,
        name: true,
        providerType: true,
        status: true,
        moderationStatus: true,
        childFit: true,
        petFit: true,
      },
    }),
    db.pet.count({
      where: shelterPetWhere(u.shelterId, "all"),
    }),
    db.pet.count({
      where: shelterPetWhere(u.shelterId, "listed"),
    }),
    db.pet.count({
      where: shelterPetWhere(u.shelterId, "hidden"),
    }),
    db.adoptionApplication.count({
      where: {
        pet: { shelterId: u.shelterId },
        status: { in: ["SUBMITTED", "IN_REVIEW"] },
      },
    }),
    db.adoptionApplication.count({
      where: {
        pet: { shelterId: u.shelterId },
        status: "NEED_INFO",
      },
    }),
    db.adoptionApplication.count({
      where: {
        pet: { shelterId: u.shelterId, status: "PENDING" },
        status: "APPROVED",
      },
    }),
    db.adoptionFollowup.count({
      where: {
        application: { journey: { shelterId: u.shelterId } },
        acknowledgedAt: null,
        OR: [{ submittedAt: { not: null } }, { dueAt: { lte: now } }],
      },
    }),
    db.adoptionApplication.count({
      where: {
        pet: { shelterId: u.shelterId, status: "ADOPTED" },
        status: "APPROVED",
      },
    }),
    db.adoptionApplication.findMany({
      where: {
        pet: { shelterId: u.shelterId },
        status: { not: "DRAFT" },
      },
      select: {
        id: true,
        status: true,
        suitabilityScore: true,
        scoreBreakdown: true,
        flags: true,
        answers: true,
        updatedAt: true,
        user: { select: { name: true } },
        pet: {
          select: {
            name: true,
            status: true,
            size: true,
            energy: true,
            independence: true,
            ageMonths: true,
            specialNeeds: true,
          },
        },
      },
      orderBy: { updatedAt: "desc" },
      ...(petQuery ? {} : { take: DASHBOARD_APPS_LIMIT }),
    }),
    createdId
      ? db.pet.findFirst({
          where: { id: createdId, shelterId: u.shelterId },
          select: { id: true, name: true },
        })
      : Promise.resolve(null),
  ]);

  const appCounts = new Map<string, number>();
  if (accessibleShelters.length > 1) {
    const countRows = await db.adoptionApplication.findMany({
      where: {
        status: { in: [...OPEN_APPLICATION_STATUSES] },
        pet: {
          shelterId: { in: accessibleShelters.map((s) => s.id) },
        },
      },
      select: { pet: { select: { shelterId: true } } },
    });
    for (const row of countRows) {
      appCounts.set(
        row.pet.shelterId,
        (appCounts.get(row.pet.shelterId) ?? 0) + 1,
      );
    }
  }

  const priorityOrder: Record<string, number> = {
    SUBMITTED: 0,
    NEED_INFO: 1,
    IN_REVIEW: 2,
    HOME_VISIT: 3,
    APPROVED: 4,
    REJECTED: 5,
    WITHDRAWN: 6,
  };

  const apps = (
    petQuery
      ? fetchedApps.filter((a) => matchesPetName(a.pet.name, petQuery, localize))
      : fetchedApps
  )
    .map((a) => {
      const payload = openApplicationPayload(a.answers);
      const applicantName =
        payload?.answers?.name?.trim() ||
        a.user?.name ||
        t("未提供姓名", "Unnamed applicant");
      const assessment = assessStoredApplication({
        suitabilityScore: a.suitabilityScore,
        scoreBreakdown: a.scoreBreakdown,
        flags: a.flags,
        answers: a.answers,
        pet: a.pet,
      });
      return {
        id: a.id,
        status: a.status,
        petName: a.pet.name,
        petStatus: a.pet.status,
        applicantName,
        totalScore: assessment.total,
        credibilityLevel: assessment.credibility.level,
        isPendingHandoff: a.status === "APPROVED" && a.pet.status === "PENDING",
        priority: priorityOrder[a.status] ?? 9,
        updatedAt: a.updatedAt,
      };
    })
    .sort((a, b) => {
      if (a.isPendingHandoff !== b.isPendingHandoff) {
        return a.isPendingHandoff ? -1 : 1;
      }
      if (a.priority !== b.priority) return a.priority - b.priority;
      return b.updatedAt.getTime() - a.updatedAt.getTime();
    });

  const currentPetListCount =
    petsFilter === "listed"
      ? listedPetCount
      : petsFilter === "hidden"
        ? hiddenPetCount
        : totalPetCount;

  const pageHref = (target: number) =>
    buildShelterHref({
      page: target,
      petQuery,
      petsFilter,
      hash: "shelter-pets",
    });

  const filterHref = (target: "all" | "listed" | "hidden") =>
    buildShelterHref({
      petQuery,
      petsFilter: target,
      hash: "shelter-pets",
    });

  const metrics = [
    {
      href: "/shelter/applications?status=TO_REVIEW",
      label: t("待審", "To review"),
      count: toReviewCount,
      hint: t("查看待審案件", "Open review queue"),
      tone: toReviewCount > 0 ? styles.metricUrgent : "",
    },
    {
      href: "/shelter/applications?status=NEED_INFO",
      label: t("待補件", "Needs info"),
      count: needInfoCount,
      hint: t("檢視補件進度", "Check info requests"),
      tone: needInfoCount > 0 ? styles.metricSun : "",
    },
    {
      href: "/shelter/applications?status=HANDOFF_PENDING",
      label: t("待交接", "Pending handoff"),
      count: handoffPendingCount,
      hint: t("安排確認交接", "Coordinate handoffs"),
      tone: handoffPendingCount > 0 ? styles.metricMint : "",
    },
    {
      href: "/shelter/followups?month=all&status=pendingReview",
      label: t("待追蹤", "Follow-ups due"),
      count: followupPendingCount,
      hint: t("查看近況回報", "Open follow-ups"),
      tone: followupPendingCount > 0 ? styles.metricSun : "",
    },
    {
      href: filterHref("listed"),
      label: t("刊登中", "Listed"),
      count: listedPetCount,
      hint: t("篩選刊登中毛孩", "Filter listed pets"),
      tone: "",
    },
    {
      href: filterHref("hidden"),
      label: t("已隱藏", "Hidden"),
      count: hiddenPetCount,
      hint: t("篩選已隱藏毛孩", "Filter hidden pets"),
      tone: hiddenPetCount > 0 ? styles.metricSun : "",
    },
    {
      href: "/shelter/applications?status=COMPLETED",
      label: t("已領養", "Adopted"),
      count: completedCount,
      hint: t("查看完成交接紀錄", "View completed handoffs"),
      tone: styles.metricMint,
    },
  ];

  return (
    <section className={styles.dashboard}>
      <Link href="/me" className={styles.backLink}>
        ← {m.back}
      </Link>

      <header className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>
            {shelter ? localize(shelter.name) : m.dashboard}
          </span>
          <h1>{m.dashboard}</h1>
          <p className={styles.scopeNote}>
            {t(
              "僅顯示本收容所的毛孩、待辦案件與近況追蹤，資料依所屬組織嚴格隔離。",
              "Showing only this shelter’s pets, applications, and follow-ups under strict organization isolation.",
            )}
          </p>
        </div>
        <Link href="/shelter/pets/new" className={styles.primaryCta}>
          ＋ {m.create}
        </Link>
      </header>

      {accessibleShelters.length > 1 && (
        <form key={u.shelterId} action={switchShelter} className={styles.switcher}>
          <label htmlFor="activeShelter">
            {t("目前管理的收容所", "Active shelter")}
            <select
              id="activeShelter"
              name="activeShelter"
              defaultValue={u.shelterId}
            >
              {accessibleShelters.map((s) => {
                const count = appCounts.get(s.id) ?? 0;
                return (
                  <option key={s.id} value={s.id}>
                    {localize(s.name)} (
                    {en
                      ? `${count} open ${count === 1 ? "case" : "cases"}`
                      : `${count} 筆未結案`}
                    )
                  </option>
                );
              })}
            </select>
          </label>
          <button type="submit">{t("切換收容所", "Switch shelter")}</button>
        </form>
      )}

      {notice && (
        <p
          role={notice.tone}
          className={`${styles.statusBanner} ${notice.tone === "alert" ? styles.statusUrgent : ""}`}
        >
          {en ? notice.en : notice.zh}
        </p>
      )}

      {created && (
        <p role="status" className={styles.statusBanner}>
          {m.published}{" "}
          <Link href={"/pets/" + created.id}>
            {localize(created.name)} · {m.view}
          </Link>
        </p>
      )}

      <nav
        className={styles.metricsGrid}
        aria-label={t("收容所案件總覽", "Shelter case metrics")}
      >
        {metrics.map((item) => (
          <Link
            key={item.label}
            href={item.href}
            className={`${styles.metricCard} ${item.tone}`}
          >
            <span className={styles.metricLabel}>{item.label}</span>
            <strong className={styles.metricValue}>{item.count}</strong>
            <span className={styles.metricHint}>{item.hint} →</span>
          </Link>
        ))}
      </nav>

      <nav
        className={styles.quickNav}
        aria-label={t("收容所快捷功能", "Shelter quick links")}
      >
        <Link href="/shelter/applications">{m.review}</Link>
        <Link href="/shelter/followups">{followupLabels(locale).staff}</Link>
        <Link href="/shelter/supplies">
          {t("物資需求與收貨", "Supply needs and deliveries")}
        </Link>
        <Link href="/shelter/donations">{m.donations} →</Link>
      </nav>

      <section className={styles.section} aria-labelledby="todo-queue-heading">
        <div className={styles.sectionHead}>
          <h2 id="todo-queue-heading">
            {t("待辦清單與案件", "Action queue & cases")}
          </h2>
          <Link href="/shelter/applications">
            {t("查看全部案件 →", "View all cases →")}
          </Link>
        </div>

        <form method="get" className={styles.searchBar}>
          {page > 0 && <input type="hidden" name="page" value={String(page)} />}
          {petsFilter !== "all" && (
            <input type="hidden" name="pets" value={petsFilter} />
          )}
          <label htmlFor="shelter-pet-search">
            {t("依毛孩名字搜尋待辦案件", "Search cases by pet name")}
            <input
              id="shelter-pet-search"
              type="search"
              name="pet"
              maxLength={60}
              defaultValue={petQuery}
              placeholder={t("輸入毛孩名字", "Pet name")}
            />
          </label>
          <div className={styles.searchActions}>
            <button type="submit">{t("搜尋", "Search")}</button>
            {petQuery && (
              <Link href={buildShelterHref({ page, petsFilter })}>
                {t("清除搜尋", "Clear")}
              </Link>
            )}
          </div>
        </form>

        {apps.length ? (
          <ul className={styles.todoList}>
            {apps.map((a) => {
              const badgeClass = a.isPendingHandoff
                ? `${styles.statusBadge} ${styles.statusApproved}`
                : a.status === "SUBMITTED" || a.status === "NEED_INFO"
                  ? `${styles.statusBadge} ${styles.statusUrgent}`
                  : styles.statusBadge;
              return (
                <li key={a.id} className={styles.todoItem}>
                  <div className={styles.todoMain}>
                    <Link
                      href={"/shelter/applications/" + a.id}
                      className={styles.todoPetName}
                    >
                      {localize(a.petName)}
                    </Link>
                    <div className={styles.todoMeta}>
                      <span className={badgeClass}>
                        {a.isPendingHandoff
                          ? t("待交接", "Pending handoff")
                          : label(a.status, locale)}
                      </span>
                      <span>
                        {t("申請人：", "Applicant: ")}
                        {a.applicantName}
                      </span>
                      <span>
                        {t("總分", "Score")} {a.totalScore}/100
                      </span>
                      {a.credibilityLevel === "low" && (
                        <strong style={{ color: "var(--accent)" }}>
                          {t("需優先核對", "Priority review")}
                        </strong>
                      )}
                    </div>
                  </div>
                  <Link
                    href={"/shelter/applications/" + a.id}
                    className={styles.todoAction}
                  >
                    {t("檢視案件 →", "Open case →")}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.emptyBox}>
            {petQuery
              ? t("尚無符合的案件。", "No matching cases.")
              : m.noApps}
          </p>
        )}
      </section>

      <section className={styles.section}>
        <ShelterBowls shelterId={u.shelterId} />
      </section>

      <section
        id="shelter-pets"
        className={styles.section}
        aria-labelledby="shelter-pets-heading"
      >
        <div className={styles.sectionHead}>
          <h2 id="shelter-pets-heading">{m.pets}</h2>
          <Link href="/shelter/pets/new">＋ {m.create}</Link>
        </div>
        <nav
          className={styles.filterNav}
          aria-label={t("篩選毛孩清單", "Filter pet list")}
        >
          <Link
            href={filterHref("all")}
            className={`${styles.filterLink} ${petsFilter === "all" ? styles.filterActive : ""}`}
            aria-current={petsFilter === "all" ? "page" : undefined}
          >
            {t("全部", "All")} ({totalPetCount})
          </Link>
          <Link
            href={filterHref("listed")}
            className={`${styles.filterLink} ${petsFilter === "listed" ? styles.filterActive : ""}`}
            aria-current={petsFilter === "listed" ? "page" : undefined}
          >
            {t("刊登中", "Listed")} ({listedPetCount})
          </Link>
          <Link
            href={filterHref("hidden")}
            className={`${styles.filterLink} ${petsFilter === "hidden" ? styles.filterActive : ""}`}
            aria-current={petsFilter === "hidden" ? "page" : undefined}
          >
            {t("已隱藏", "Hidden")} ({hiddenPetCount})
          </Link>
        </nav>
        {pets.length ? (
          <div className={styles.petGrid}>
            {pets.map((p) => {
              const hidden = p.moderationStatus !== "VISIBLE";
              return (
                <form
                  key={p.id}
                  action={updatePet}
                  className={`pm-task ${styles.petCard} ${hidden ? styles.petCardHidden : ""}`}
                >
                  <input type="hidden" name="id" value={p.id} />
                  {hidden && (
                    <p className={styles.hiddenNotice}>
                      <span className={`${styles.statusBadge} ${styles.statusHidden}`}>
                        {t("已隱藏", "Hidden")}
                      </span>
                      <span>
                        {t(
                          "目前未公開於探索與毛孩頁，不會計入刊登中。",
                          "Not shown in public discovery or pet pages; excluded from listed count.",
                        )}
                      </span>
                    </p>
                  )}
                  <label>
                    {m.name}
                    <input name="name" defaultValue={p.name} required />
                  </label>
                  <ProviderSelect english={en} value={p.providerType} />
                  <label>
                    {m.status}
                    <select name="status" defaultValue={p.status}>
                      {[
                        "AVAILABLE",
                        "PENDING",
                        "HOLD",
                        "ADOPTED",
                        "TRANSFERRED",
                        "DECEASED",
                      ].map((s) => (
                        <option key={s} value={s}>
                          {m[s as keyof typeof m]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="childFit"
                      defaultChecked={p.childFit === true}
                    />
                    {t(
                      "已評估適合與幼兒相處",
                      "Assessed as suitable with young children",
                    )}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="petFit"
                      defaultChecked={p.petFit === true}
                    />
                    {t(
                      "已評估適合與其他寵物相處",
                      "Assessed as suitable with other pets",
                    )}
                  </label>
                  <SubmitButton
                    label={m.save}
                    pendingLabel={t("處理中…", "Processing…")}
                  />
                </form>
              );
            })}
          </div>
        ) : (
          <p className={styles.emptyBox}>
            {petsFilter === "listed"
              ? t("尚無刊登中的毛孩。", "No currently listed pets.")
              : petsFilter === "hidden"
                ? t("尚無已隱藏的毛孩。", "No hidden pets.")
                : t("尚無毛孩資料。", "No pets yet.")}
          </p>
        )}
        <nav
          className={styles.pagination}
          aria-label={t("毛孩清單分頁", "Pet list pagination")}
        >
          {page > 0 && <Link href={pageHref(page - 1)}>{m.previous}</Link>}
          {(page + 1) * 10 < currentPetListCount && (
            <Link href={pageHref(page + 1)}>{m.next} →</Link>
          )}
        </nav>
      </section>
    </section>
  );
}

export const generateMetadata = pageTitle("收容所後台", "Shelter dashboard");
