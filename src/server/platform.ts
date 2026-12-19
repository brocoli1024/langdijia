import { z } from "zod";
import { db } from "@/server/db";
import { organizationFilter } from "@/server/session";
import {
  OPEN_APPLICATION_STATUSES,
  isOpenApplicationStatus,
} from "@/lib/adoption/state";

export const PAGE_SIZE = 20;
export const OVERDUE_DAYS = 7;
export const LOW_SCORE_THRESHOLD = 55;

export const REPORT_CATEGORIES = [
  "MISLEADING",
  "INAPPROPRIATE",
  "SAFETY",
  "SPAM",
  "OTHER",
] as const;

export const ANNOUNCEMENT_SEVERITIES = [
  "INFO",
  "MAINTENANCE",
  "WARNING",
] as const;

export const suspendMemberSchema = z.object({
  userId: z.string().trim().min(1).max(120),
  action: z.enum(["suspend", "restore"]),
  reason: z.string().trim().min(3).max(300),
  confirm: z.literal("on"),
});

export const shelterUpsertSchema = z.object({
  id: z.string().trim().max(120).optional(),
  name: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .refine((v) => v !== "會員送養", "VIRTUAL_ORG_RESERVED"),
  city: z.string().trim().min(2).max(24),
  district: z.string().trim().max(24).default(""),
  contactEmail: z.string().trim().max(160).pipe(z.email()),
  phone: z.string().trim().min(4).max(40),
  description: z
    .string()
    .trim()
    .min(4)
    .max(600)
    .refine((v) => v !== "會員送養 / Member listing", "VIRTUAL_ORG_RESERVED"),
});

export const shelterToggleSchema = z.object({
  shelterId: z.string().trim().min(1).max(120),
  action: z.enum(["disable", "restore"]),
  reason: z.string().trim().min(3).max(300),
  confirm: z.literal("on"),
});

export const petModerationSchema = z.object({
  petId: z.string().trim().min(1).max(120),
  action: z.enum(["takedown", "restore"]),
  reason: z.string().trim().min(3).max(300),
  confirm: z.literal("on"),
});

export const submitReportSchema = z.object({
  targetType: z.enum(["PET", "USER"]),
  targetId: z.string().trim().min(1).max(120),
  category: z.enum(REPORT_CATEGORIES),
  reason: z.string().trim().min(5).max(500),
});

export const reviewReportSchema = z.object({
  reportId: z.string().trim().min(1).max(120),
  decision: z.enum(["RESOLVED", "DISMISSED"]),
  resolutionNote: z.string().trim().min(3).max(400),
  confirm: z.literal("on"),
});

export const publishAnnouncementSchema = z.object({
  titleZh: z.string().trim().min(2).max(120),
  titleEn: z.string().trim().min(2).max(120),
  bodyZh: z.string().trim().min(4).max(600),
  bodyEn: z.string().trim().min(4).max(600),
  severity: z.enum(ANNOUNCEMENT_SEVERITIES),
});

export const unpublishAnnouncementSchema = z.object({
  announcementId: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(2).max(300),
  confirm: z.literal("on"),
});

export type PlatformActionResult =
  | { ok: true; code: string }
  | { ok: false; code: string };

export function computeAdoptionSuccessRate(
  completedHandoffs: number,
  eligibleDenominator: number,
): {
  completedHandoffs: number;
  eligibleDenominator: number;
  percent: number;
} {
  const safeNum = Math.max(0, Math.trunc(completedHandoffs));
  const safeDen = Math.max(0, Math.trunc(eligibleDenominator));
  if (safeDen === 0) {
    return { completedHandoffs: 0, eligibleDenominator: 0, percent: 0 };
  }
  const bounded = Math.min(safeNum, safeDen);
  return {
    completedHandoffs: bounded,
    eligibleDenominator: safeDen,
    percent: Math.round((bounded / safeDen) * 1000) / 10,
  };
}

export function classifyApplicationRisk(
  input: {
    status: string;
    suitabilityScore: number;
    flags: string;
    submittedAt: Date | null;
    updatedAt: Date;
    createdAt: Date;
  },
  now: Date = new Date(),
): {
  overdue: boolean;
  lowScore: boolean;
  hasRiskFlags: boolean;
  lowScoreOrFlagged: boolean;
  hardFlagCount: number;
  softFlagCount: number;
  daysSinceActivity: number;
} {
  let hardFlagCount = 0;
  let softFlagCount = 0;
  try {
    const parsed = JSON.parse(input.flags) as {
      hard?: unknown[];
      soft?: unknown[];
    };
    if (Array.isArray(parsed?.hard)) hardFlagCount = parsed.hard.length;
    if (Array.isArray(parsed?.soft)) softFlagCount = parsed.soft.length;
  } catch {
    hardFlagCount = 0;
    softFlagCount = 0;
  }
  const refDate = input.updatedAt ?? input.submittedAt ?? input.createdAt;
  const daysSinceActivity = Math.max(
    0,
    Math.floor((now.getTime() - refDate.getTime()) / 86_400_000),
  );
  const overdue =
    isOpenApplicationStatus(input.status) && daysSinceActivity >= OVERDUE_DAYS;
  const lowScore = input.suitabilityScore < LOW_SCORE_THRESHOLD;
  const hasRiskFlags = hardFlagCount > 0 || softFlagCount >= 2;
  const lowScoreOrFlagged = lowScore || hasRiskFlags;
  return {
    overdue,
    lowScore,
    hasRiskFlags,
    lowScoreOrFlagged,
    hardFlagCount,
    softFlagCount,
    daysSinceActivity,
  };
}

export function clampPage(raw: string | undefined, totalItems: number) {
  const pages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const parsed = Math.trunc(Number(raw)) || 1;
  const page = Math.min(pages, Math.max(1, parsed));
  return { page, pages, skip: (page - 1) * PAGE_SIZE };
}

export function canSuspendMember(
  actorId: string,
  target: { id: string; role: string },
): { allowed: true } | { allowed: false; code: "CANNOT_TARGET_SELF" | "CANNOT_TARGET_ADMIN" } {
  if (target.id === actorId) {
    return { allowed: false, code: "CANNOT_TARGET_SELF" };
  }
  if (target.role === "ADMIN") {
    return { allowed: false, code: "CANNOT_TARGET_ADMIN" };
  }
  return { allowed: true };
}

export async function getPlatformSummary() {
  const [
    totalMembers,
    suspendedMembers,
    totalPets,
    takedownPets,
    pendingRehoming,
    openAdoptions,
    adoptionDenominator,
    completedHandoffs,
    activeShelters,
    disabledShelters,
    openReports,
    activeAnnouncements,
  ] = await Promise.all([
    db.user.count({ where: { email: { not: { endsWith: ".invalid" } } } }),
    db.user.count({
      where: {
        email: { not: { endsWith: ".invalid" } },
        suspendedAt: { not: null },
      },
    }),
    db.pet.count(),
    db.pet.count({ where: { moderationStatus: "TAKEDOWN" } }),
    db.rehome.count({ where: { status: "PENDING" } }),
    db.adoptionApplication.count({
      where: { status: { in: [...OPEN_APPLICATION_STATUSES] } },
    }),
    db.adoptionApplication.count({
      where: { status: { notIn: ["DRAFT", "WITHDRAWN"] } },
    }),
    db.adoptionApplication.count({
      where: {
        status: "APPROVED",
        OR: [{ journey: { isNot: null } }, { pet: { status: "ADOPTED" } }],
      },
    }),
    db.shelter.count({ where: { ...organizationFilter, disabledAt: null } }),
    db.shelter.count({
      where: { ...organizationFilter, disabledAt: { not: null } },
    }),
    db.contentReport.count({ where: { status: "OPEN" } }),
    db.platformAnnouncement.count({ where: { active: true } }),
  ]);

  const success = computeAdoptionSuccessRate(
    completedHandoffs,
    adoptionDenominator,
  );

  return {
    totalMembers,
    suspendedMembers,
    totalPets,
    takedownPets,
    pendingRehoming,
    openAdoptions,
    activeShelters,
    disabledShelters,
    openReports,
    activeAnnouncements,
    success,
  };
}

export async function listMembers(params: {
  q?: string;
  status?: string;
  role?: string;
  page?: string;
}) {
  const query = (params.q ?? "").trim().toLowerCase();
  const statusFilter =
    params.status === "suspended"
      ? { suspendedAt: { not: null } }
      : params.status === "active"
        ? { suspendedAt: null }
        : {};
  const roleFilter =
    params.role && ["ADOPTER", "SHELTER_STAFF", "ADMIN"].includes(params.role)
      ? { role: params.role }
      : {};

  const rows = await db.user.findMany({
    where: {
      email: { not: { endsWith: ".invalid" } },
      ...statusFilter,
      ...roleFilter,
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isDemo: true,
      suspendedAt: true,
      suspendedReason: true,
      createdAt: true,
      shelter: { select: { name: true } },
    },
  });

  const filtered = query
    ? rows.filter(
        (u) =>
          u.name.toLowerCase().includes(query) ||
          u.email.toLowerCase().includes(query) ||
          u.id.toLowerCase().includes(query),
      )
    : rows;

  const pager = clampPage(params.page, filtered.length);
  return {
    items: filtered.slice(pager.skip, pager.skip + PAGE_SIZE),
    total: filtered.length,
    ...pager,
  };
}

export async function setMemberSuspension(
  actorId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = suspendMemberSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const { userId, action, reason } = parsed.data;

  return db.$transaction(async (tx) => {
    const target = await tx.user.findFirst({
      where: { id: userId, email: { not: { endsWith: ".invalid" } } },
      select: { id: true, role: true, suspendedAt: true },
    });
    if (!target) return { ok: false, code: "NOT_FOUND" };
    const guard = canSuspendMember(actorId, target);
    if (!guard.allowed) return { ok: false, code: guard.code };

    const suspending = action === "suspend";
    await tx.user.update({
      where: { id: target.id },
      data: {
        suspendedAt: suspending ? new Date() : null,
        suspendedReason: suspending ? reason : null,
        suspendedById: suspending ? actorId : null,
        tokenVersion: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        entity: "User",
        entityId: target.id,
        action: suspending ? "SUSPEND" : "RESTORE",
        meta: JSON.stringify({ reason }),
      },
    });
    return { ok: true, code: suspending ? "MEMBER_SUSPENDED" : "MEMBER_RESTORED" };
  });
}

export async function listShelters(params: { q?: string; status?: string }) {
  const query = (params.q ?? "").trim().toLowerCase();
  const statusFilter =
    params.status === "disabled"
      ? { disabledAt: { not: null } }
      : params.status === "active"
        ? { disabledAt: null }
        : {};

  const shelters = await db.shelter.findMany({
    where: { ...organizationFilter, ...statusFilter },
    orderBy: [{ disabledAt: "asc" }, { name: "asc" }],
    include: {
      _count: { select: { pets: true, staff: true, grants: true } },
    },
  });

  const [openApps, pendingHandoffs] = await Promise.all([
    db.adoptionApplication.findMany({
      where: {
        status: { in: [...OPEN_APPLICATION_STATUSES] },
        pet: { shelter: organizationFilter },
      },
      select: { pet: { select: { shelterId: true } } },
    }),
    db.adoptionApplication.findMany({
      where: {
        status: "APPROVED",
        pet: { status: "PENDING", shelter: organizationFilter },
      },
      select: { pet: { select: { shelterId: true } } },
    }),
  ]);

  const openCount = new Map<string, number>();
  for (const row of openApps) {
    openCount.set(row.pet.shelterId, (openCount.get(row.pet.shelterId) ?? 0) + 1);
  }
  const handoffCount = new Map<string, number>();
  for (const row of pendingHandoffs) {
    handoffCount.set(
      row.pet.shelterId,
      (handoffCount.get(row.pet.shelterId) ?? 0) + 1,
    );
  }

  const enriched = shelters.map((s) => ({
    ...s,
    openApplications: openCount.get(s.id) ?? 0,
    pendingHandoffs: handoffCount.get(s.id) ?? 0,
  }));

  return query
    ? enriched.filter(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          s.city.toLowerCase().includes(query) ||
          s.district.toLowerCase().includes(query),
      )
    : enriched;
}

export async function saveShelter(
  actorId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = shelterUpsertSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const data = parsed.data;

  return db.$transaction(async (tx) => {
    if (data.id) {
      const existing = await tx.shelter.findFirst({
        where: { id: data.id, ...organizationFilter },
        select: { id: true },
      });
      if (!existing) return { ok: false, code: "NOT_FOUND" };
      await tx.shelter.update({
        where: { id: existing.id },
        data: {
          name: data.name,
          city: data.city,
          district: data.district,
          contactEmail: data.contactEmail,
          phone: data.phone,
          description: data.description,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          entity: "Shelter",
          entityId: existing.id,
          action: "UPDATE",
          meta: JSON.stringify({ name: data.name, city: data.city }),
        },
      });
      return { ok: true, code: "SHELTER_UPDATED" };
    }

    const created = await tx.shelter.create({
      data: {
        name: data.name,
        city: data.city,
        district: data.district,
        contactEmail: data.contactEmail,
        phone: data.phone,
        description: data.description,
        verifiedAt: new Date(),
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        entity: "Shelter",
        entityId: created.id,
        action: "CREATE",
        meta: JSON.stringify({ name: data.name, city: data.city }),
      },
    });
    return { ok: true, code: "SHELTER_CREATED" };
  });
}

export async function setShelterDisabled(
  actorId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = shelterToggleSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const { shelterId, action, reason } = parsed.data;

  return db.$transaction(async (tx) => {
    const shelter = await tx.shelter.findFirst({
      where: { id: shelterId, ...organizationFilter },
      select: { id: true, disabledAt: true },
    });
    if (!shelter) return { ok: false, code: "NOT_FOUND" };

    const disabling = action === "disable";
    if (disabling) {
      const [openApps, pendingHandoffs] = await Promise.all([
        tx.adoptionApplication.count({
          where: {
            status: { in: [...OPEN_APPLICATION_STATUSES] },
            pet: { shelterId: shelter.id },
          },
        }),
        tx.adoptionApplication.count({
          where: {
            status: "APPROVED",
            pet: { shelterId: shelter.id, status: "PENDING" },
          },
        }),
      ]);
      if (openApps > 0 || pendingHandoffs > 0) {
        return { ok: false, code: "SHELTER_HAS_ACTIVE_CASES" };
      }
    }

    await tx.shelter.update({
      where: { id: shelter.id },
      data: {
        disabledAt: disabling ? new Date() : null,
        disabledReason: disabling ? reason : null,
        disabledById: disabling ? actorId : null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        entity: "Shelter",
        entityId: shelter.id,
        action: disabling ? "DISABLE" : "RESTORE",
        meta: JSON.stringify({ reason }),
      },
    });
    return { ok: true, code: disabling ? "SHELTER_DISABLED" : "SHELTER_RESTORED" };
  });
}

export async function listPlatformPets(params: {
  q?: string;
  species?: string;
  status?: string;
  moderation?: string;
  source?: string;
  page?: string;
}) {
  const query = (params.q ?? "").trim().toLowerCase();
  const speciesFilter =
    params.species === "CAT" || params.species === "DOG"
      ? { species: params.species }
      : {};
  const statusFilter =
    params.status &&
    [
      "AVAILABLE",
      "PENDING",
      "HOLD",
      "ADOPTED",
      "TRANSFERRED",
      "DECEASED",
    ].includes(params.status)
      ? { status: params.status }
      : {};
  const modFilter =
    params.moderation === "VISIBLE" || params.moderation === "TAKEDOWN"
      ? { moderationStatus: params.moderation }
      : {};
  const sourceFilter =
    params.source === "rehome"
      ? { listing: { isNot: null } }
      : params.source === "shelter"
        ? { listing: { is: null } }
        : {};

  const rows = await db.pet.findMany({
    where: {
      ...speciesFilter,
      ...statusFilter,
      ...modFilter,
      ...sourceFilter,
    },
    orderBy: [{ moderationStatus: "asc" }, { arrivedAt: "desc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      species: true,
      breed: true,
      status: true,
      moderationStatus: true,
      moderationReason: true,
      moderatedAt: true,
      isDemo: true,
      shelter: { select: { id: true, name: true, city: true, disabledAt: true } },
      listing: {
        select: {
          id: true,
          status: true,
          ownerId: true,
          owner: { select: { name: true } },
        },
      },
    },
  });

  const filtered = query
    ? rows.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.breed.toLowerCase().includes(query) ||
          p.id.toLowerCase().includes(query) ||
          p.shelter.name.toLowerCase().includes(query),
      )
    : rows;

  const pager = clampPage(params.page, filtered.length);
  return {
    items: filtered.slice(pager.skip, pager.skip + PAGE_SIZE),
    total: filtered.length,
    ...pager,
  };
}

export async function setPetModeration(
  actorId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = petModerationSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const { petId, action, reason } = parsed.data;

  return db.$transaction(async (tx) => {
    const pet = await tx.pet.findUnique({
      where: { id: petId },
      select: { id: true, status: true, moderationStatus: true },
    });
    if (!pet) return { ok: false, code: "NOT_FOUND" };

    const takedown = action === "takedown";
    await tx.pet.update({
      where: { id: pet.id },
      data: {
        moderationStatus: takedown ? "TAKEDOWN" : "VISIBLE",
        moderationReason: takedown ? reason : null,
        moderatedAt: new Date(),
        moderatedById: actorId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        entity: "Pet",
        entityId: pet.id,
        action: takedown ? "TAKEDOWN" : "RESTORE_VISIBILITY",
        meta: JSON.stringify({ reason, preservedAdoptionStatus: pet.status }),
      },
    });
    return { ok: true, code: takedown ? "PET_TAKEDOWN" : "PET_RESTORED" };
  });
}

export async function listCrossShelterAdoptions(params: {
  q?: string;
  status?: string;
  shelterId?: string;
  risk?: string;
  page?: string;
}) {
  const query = (params.q ?? "").trim().toLowerCase();
  const statusFilter =
    params.status &&
    [
      "SUBMITTED",
      "IN_REVIEW",
      "NEED_INFO",
      "HOME_VISIT",
      "APPROVED",
      "REJECTED",
      "WITHDRAWN",
    ].includes(params.status)
      ? { status: params.status }
      : { status: { not: "DRAFT" } };
  const shelterFilter = params.shelterId
    ? { pet: { shelterId: params.shelterId } }
    : {};

  const [rows, shelters] = await Promise.all([
    db.adoptionApplication.findMany({
      where: { ...statusFilter, ...shelterFilter },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        status: true,
        suitabilityScore: true,
        flags: true,
        submittedAt: true,
        decidedAt: true,
        createdAt: true,
        updatedAt: true,
        user: { select: { id: true, name: true } },
        pet: {
          select: {
            id: true,
            name: true,
            status: true,
            shelter: { select: { id: true, name: true, city: true } },
            listing: { select: { id: true } },
          },
        },
        journey: { select: { handoffAt: true } },
      },
    }),
    db.shelter.findMany({
      where: organizationFilter,
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const now = new Date();
  const enriched = rows.map((row) => ({
    ...row,
    risk: classifyApplicationRisk(row, now),
  }));

  const filtered = enriched.filter((row) => {
    if (params.risk === "overdue" && !row.risk.overdue) return false;
    if (
      (params.risk === "low_score" || params.risk === "low_trust") &&
      !row.risk.lowScoreOrFlagged
    )
      return false;
    if (
      params.risk === "flagged" &&
      !row.risk.overdue &&
      !row.risk.lowScoreOrFlagged
    ) {
      return false;
    }
    if (query) {
      const hay = [
        row.id,
        row.pet.name,
        row.pet.shelter.name,
        row.user?.name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const pager = clampPage(params.page, filtered.length);
  return {
    items: filtered.slice(pager.skip, pager.skip + PAGE_SIZE),
    total: filtered.length,
    overdueCount: enriched.filter((r) => r.risk.overdue).length,
    lowScoreOrFlaggedCount: enriched.filter((r) => r.risk.lowScoreOrFlagged)
      .length,
    shelters,
    ...pager,
  };
}

export async function submitContentReport(
  reporterId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = submitReportSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const { targetType, targetId, category, reason } = parsed.data;

  return db.$transaction(async (tx) => {
    if (targetType === "PET") {
      const pet = await tx.pet.findUnique({
        where: { id: targetId },
        include: { listing: { select: { ownerId: true } } },
      });
      if (!pet) return { ok: false, code: "TARGET_NOT_FOUND" };
      if (pet.listing?.ownerId === reporterId) {
        return { ok: false, code: "CANNOT_REPORT_SELF" };
      }
      const existing = await tx.contentReport.findFirst({
        where: {
          reporterId,
          targetType: "PET",
          targetPetId: pet.id,
          status: "OPEN",
        },
        select: { id: true },
      });
      if (existing) return { ok: false, code: "DUPLICATE_REPORT" };

      const created = await tx.contentReport.create({
        data: {
          reporterId,
          targetType: "PET",
          targetPetId: pet.id,
          category,
          reason,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: reporterId,
          entity: "ContentReport",
          entityId: created.id,
          action: "CREATE",
          meta: JSON.stringify({ targetType: "PET", targetPetId: pet.id, category }),
        },
      });
      return { ok: true, code: "REPORT_SUBMITTED" };
    }

    if (targetId === reporterId) {
      return { ok: false, code: "CANNOT_REPORT_SELF" };
    }
    const user = await tx.user.findFirst({
      where: { id: targetId, email: { not: { endsWith: ".invalid" } } },
      select: { id: true },
    });
    if (!user) return { ok: false, code: "TARGET_NOT_FOUND" };

    const existing = await tx.contentReport.findFirst({
      where: {
        reporterId,
        targetType: "USER",
        targetUserId: user.id,
        status: "OPEN",
      },
      select: { id: true },
    });
    if (existing) return { ok: false, code: "DUPLICATE_REPORT" };

    const created = await tx.contentReport.create({
      data: {
        reporterId,
        targetType: "USER",
        targetUserId: user.id,
        category,
        reason,
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        actorId: reporterId,
        entity: "ContentReport",
        entityId: created.id,
        action: "CREATE",
        meta: JSON.stringify({
          targetType: "USER",
          targetUserId: user.id,
          category,
        }),
      },
    });
    return { ok: true, code: "REPORT_SUBMITTED" };
  });
}

export async function listReports(params: {
  status?: string;
  targetType?: string;
  page?: string;
}) {
  const statusFilter =
    params.status && ["OPEN", "RESOLVED", "DISMISSED"].includes(params.status)
      ? { status: params.status }
      : params.status === "ALL"
        ? {}
        : { status: "OPEN" };
  const targetFilter =
    params.targetType === "PET" || params.targetType === "USER"
      ? { targetType: params.targetType }
      : {};

  const total = await db.contentReport.count({
    where: { ...statusFilter, ...targetFilter },
  });
  const pager = clampPage(params.page, total);
  const items = await db.contentReport.findMany({
    where: { ...statusFilter, ...targetFilter },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: pager.skip,
    take: PAGE_SIZE,
    include: {
      reporter: { select: { id: true, name: true } },
      targetPet: { select: { id: true, name: true, moderationStatus: true } },
      targetUser: { select: { id: true, name: true, role: true, suspendedAt: true } },
      reviewedBy: { select: { id: true, name: true } },
    },
  });
  return { items, total, ...pager };
}

export async function reviewContentReport(
  actorId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = reviewReportSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const { reportId, decision, resolutionNote } = parsed.data;

  return db.$transaction(async (tx) => {
    const report = await tx.contentReport.findUnique({
      where: { id: reportId },
      select: { id: true, status: true },
    });
    if (!report) return { ok: false, code: "NOT_FOUND" };
    if (report.status !== "OPEN") return { ok: false, code: "ALREADY_REVIEWED" };

    await tx.contentReport.update({
      where: { id: report.id },
      data: {
        status: decision,
        resolutionNote,
        reviewedById: actorId,
        reviewedAt: new Date(),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        entity: "ContentReport",
        entityId: report.id,
        action: decision === "RESOLVED" ? "RESOLVE" : "DISMISS",
        meta: JSON.stringify({ resolutionNote }),
      },
    });
    return {
      ok: true,
      code: decision === "RESOLVED" ? "REPORT_RESOLVED" : "REPORT_DISMISSED",
    };
  });
}

export async function getActiveAnnouncements() {
  try {
    return await db.platformAnnouncement.findMany({
      where: { active: true },
      orderBy: { publishedAt: "desc" },
      take: 3,
      select: {
        id: true,
        titleZh: true,
        titleEn: true,
        bodyZh: true,
        bodyEn: true,
        severity: true,
        publishedAt: true,
      },
    });
  } catch {
    return [];
  }
}

export async function listAnnouncements() {
  return db.platformAnnouncement.findMany({
    orderBy: [{ active: "desc" }, { publishedAt: "desc" }],
    take: 50,
    include: {
      createdBy: { select: { id: true, name: true } },
    },
  });
}

export async function publishAnnouncement(
  actorId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = publishAnnouncementSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const data = parsed.data;

  return db.$transaction(async (tx) => {
    const created = await tx.platformAnnouncement.create({
      data: {
        titleZh: data.titleZh,
        titleEn: data.titleEn,
        bodyZh: data.bodyZh,
        bodyEn: data.bodyEn,
        severity: data.severity,
        active: true,
        createdById: actorId,
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        entity: "PlatformAnnouncement",
        entityId: created.id,
        action: "PUBLISH",
        meta: JSON.stringify({ severity: data.severity, titleZh: data.titleZh }),
      },
    });
    return { ok: true, code: "ANNOUNCEMENT_PUBLISHED" };
  });
}

export async function unpublishAnnouncement(
  actorId: string,
  raw: Record<string, unknown>,
): Promise<PlatformActionResult> {
  const parsed = unpublishAnnouncementSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  const { announcementId, reason } = parsed.data;

  return db.$transaction(async (tx) => {
    const row = await tx.platformAnnouncement.findUnique({
      where: { id: announcementId },
      select: { id: true, active: true },
    });
    if (!row) return { ok: false, code: "NOT_FOUND" };
    if (!row.active) return { ok: false, code: "ALREADY_UNPUBLISHED" };

    await tx.platformAnnouncement.update({
      where: { id: row.id },
      data: { active: false, unpublishedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        entity: "PlatformAnnouncement",
        entityId: row.id,
        action: "UNPUBLISH",
        meta: JSON.stringify({ reason }),
      },
    });
    return { ok: true, code: "ANNOUNCEMENT_UNPUBLISHED" };
  });
}
