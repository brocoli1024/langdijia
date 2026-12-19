import { describe, expect, it, vi } from "vitest";
vi.mock("@/server/session", () => ({ organizationFilter: {} }));
import { canReview } from "@/lib/adoption/state";
import {
  canSuspendMember,
  clampPage,
  classifyApplicationRisk,
  computeAdoptionSuccessRate,
  petModerationSchema,
  publishAnnouncementSchema,
  reviewReportSchema,
  shelterToggleSchema,
  shelterUpsertSchema,
  submitReportSchema,
  suspendMemberSchema,
  unpublishAnnouncementSchema,
} from "@/server/platform";
import {
  checkDatabaseHealth,
  checkStorageHealth,
  formatUptime,
  getPlatformHealth,
  validateS3Config,
} from "@/server/platform-health";

describe("AC1: adoption success rate calculation", () => {
  it("guards against zero denominator", () => {
    expect(computeAdoptionSuccessRate(0, 0)).toEqual({
      completedHandoffs: 0,
      eligibleDenominator: 0,
      percent: 0,
    });
    expect(computeAdoptionSuccessRate(3, 0)).toEqual({
      completedHandoffs: 0,
      eligibleDenominator: 0,
      percent: 0,
    });
  });

  it("computes rounded percentage and bounds numerator to denominator", () => {
    expect(computeAdoptionSuccessRate(1, 3)).toEqual({
      completedHandoffs: 1,
      eligibleDenominator: 3,
      percent: 33.3,
    });
    expect(computeAdoptionSuccessRate(10, 8)).toEqual({
      completedHandoffs: 8,
      eligibleDenominator: 8,
      percent: 100,
    });
  });
});

describe("AC2: member suspension guards and validation", () => {
  it("forbids targeting self or any ADMIN account", () => {
    expect(canSuspendMember("admin-1", { id: "admin-1", role: "ADMIN" })).toEqual({
      allowed: false,
      code: "CANNOT_TARGET_SELF",
    });
    expect(canSuspendMember("admin-1", { id: "admin-2", role: "ADMIN" })).toEqual({
      allowed: false,
      code: "CANNOT_TARGET_ADMIN",
    });
    expect(
      canSuspendMember("admin-1", { id: "user-1", role: "ADOPTER" }),
    ).toEqual({ allowed: true });
    expect(
      canSuspendMember("admin-1", { id: "staff-1", role: "SHELTER_STAFF" }),
    ).toEqual({ allowed: true });
  });

  it("requires confirmation checkbox and reason", () => {
    expect(
      suspendMemberSchema.safeParse({
        userId: "u1",
        action: "suspend",
        reason: "repeated policy violation",
        confirm: "on",
      }).success,
    ).toBe(true);
    expect(
      suspendMemberSchema.safeParse({
        userId: "u1",
        action: "suspend",
        reason: "repeated policy violation",
      }).success,
    ).toBe(false);
    expect(
      suspendMemberSchema.safeParse({
        userId: "u1",
        action: "suspend",
        reason: "no",
        confirm: "on",
      }).success,
    ).toBe(false);
  });
});

describe("AC3 & AC4: shelter and pet moderation validation", () => {
  it("rejects virtual member rehoming organization name or reserved description when saving shelter", () => {
    const reservedName = shelterUpsertSchema.safeParse({
      name: "會員送養",
      city: "台北市",
      district: "中正區",
      contactEmail: "test@example.com",
      phone: "02-1234-5678",
      description: "Test description",
    });
    expect(reservedName.success).toBe(false);

    const reservedDescription = shelterUpsertSchema.safeParse({
      name: "陽光動物中途",
      city: "台北市",
      district: "中正區",
      contactEmail: "test@example.com",
      phone: "02-1234-5678",
      description: "會員送養 / Member listing",
    });
    expect(reservedDescription.success).toBe(false);
  });

  it("accepts valid physical shelter payload and requires confirm on disable", () => {
    expect(
      shelterUpsertSchema.safeParse({
        name: "陽光動物中途",
        city: "台北市",
        district: "大安區",
        contactEmail: "sunny@example.com",
        phone: "02-2345-6789",
        description: "提供貓狗中途照護與領養媒合。",
      }).success,
    ).toBe(true);
    expect(
      shelterToggleSchema.safeParse({
        shelterId: "s1",
        action: "disable",
        reason: "暫停營運",
        confirm: "on",
      }).success,
    ).toBe(true);
    expect(
      shelterToggleSchema.safeParse({
        shelterId: "s1",
        action: "disable",
        reason: "暫停營運",
      }).success,
    ).toBe(false);
  });

  it("requires confirmation and reason for pet takedown/restore", () => {
    expect(
      petModerationSchema.safeParse({
        petId: "pet-001",
        action: "takedown",
        reason: "不實刊登資訊",
        confirm: "on",
      }).success,
    ).toBe(true);
    expect(
      petModerationSchema.safeParse({
        petId: "pet-001",
        action: "takedown",
        reason: "不實刊登資訊",
      }).success,
    ).toBe(false);
  });
});

describe("AC5: cross-shelter risk classification & admin cannot decide adoptions", () => {
  const now = new Date("2026-12-19T12:00:00Z");

  it("flags overdue open cases and distinguishes low reference score from risk flags", () => {
    const tenDaysAgo = new Date("2026-12-09T12:00:00Z");
    const risk = classifyApplicationRisk(
      {
        status: "IN_REVIEW",
        suitabilityScore: 40,
        flags: JSON.stringify({ hard: ["UNSTABLE_HOUSING"], soft: ["NEW_OWNER"] }),
        submittedAt: tenDaysAgo,
        updatedAt: tenDaysAgo,
        createdAt: tenDaysAgo,
      },
      now,
    );
    expect(risk.overdue).toBe(true);
    expect(risk.lowScore).toBe(true);
    expect(risk.hasRiskFlags).toBe(true);
    expect(risk.lowScoreOrFlagged).toBe(true);
    expect(risk.hardFlagCount).toBe(1);
    expect(risk.softFlagCount).toBe(1);
    expect(risk.daysSinceActivity).toBe(10);

    const scoreOnly = classifyApplicationRisk(
      {
        status: "SUBMITTED",
        suitabilityScore: 45,
        flags: JSON.stringify({ hard: [], soft: [] }),
        submittedAt: now,
        updatedAt: now,
        createdAt: now,
      },
      now,
    );
    expect(scoreOnly.lowScore).toBe(true);
    expect(scoreOnly.hasRiskFlags).toBe(false);
    expect(scoreOnly.lowScoreOrFlagged).toBe(true);
  });

  it("does not mark closed cases overdue and tolerates invalid flags JSON", () => {
    const oldDate = new Date("2026-11-01T12:00:00Z");
    const risk = classifyApplicationRisk(
      {
        status: "APPROVED",
        suitabilityScore: 85,
        flags: "not-json",
        submittedAt: oldDate,
        updatedAt: oldDate,
        createdAt: oldDate,
      },
      now,
    );
    expect(risk.overdue).toBe(false);
    expect(risk.lowScore).toBe(false);
    expect(risk.hasRiskFlags).toBe(false);
    expect(risk.lowScoreOrFlagged).toBe(false);
    expect(risk.hardFlagCount).toBe(0);
    expect(risk.softFlagCount).toBe(0);
  });

  it("prevents ADMIN from reviewing/deciding shelter adoption cases", () => {
    expect(canReview({ role: "ADMIN", shelterId: null }, "shelter-1")).toBe(
      false,
    );
    expect(
      canReview({ role: "ADMIN", shelterId: "shelter-1" }, "shelter-1"),
    ).toBe(false);
    expect(
      canReview({ role: "SHELTER_STAFF", shelterId: "shelter-1" }, "shelter-1"),
    ).toBe(true);
    expect(
      canReview({ role: "SHELTER_STAFF", shelterId: "shelter-2" }, "shelter-1"),
    ).toBe(false);
  });
});

describe("AC6 & AC7: report and announcement schemas & pagination", () => {
  it("validates report submission and admin review", () => {
    expect(
      submitReportSchema.safeParse({
        targetType: "PET",
        targetId: "pet-001",
        category: "MISLEADING",
        reason: "照片與描述不符，疑似重複刊登",
      }).success,
    ).toBe(true);
    expect(
      submitReportSchema.safeParse({
        targetType: "PET",
        targetId: "pet-001",
        category: "MISLEADING",
        reason: "太短",
      }).success,
    ).toBe(false);
    expect(
      reviewReportSchema.safeParse({
        reportId: "rep-1",
        decision: "RESOLVED",
        resolutionNote: "已核實並下架相關刊登",
        confirm: "on",
      }).success,
    ).toBe(true);
  });

  it("validates announcement publish and unpublish", () => {
    expect(
      publishAnnouncementSchema.safeParse({
        titleZh: "系統維護通知",
        titleEn: "Maintenance Notice",
        bodyZh: "本週日凌晨進行例行備份。",
        bodyEn: "Scheduled backup this Sunday.",
        severity: "MAINTENANCE",
      }).success,
    ).toBe(true);
    expect(
      unpublishAnnouncementSchema.safeParse({
        announcementId: "ann-1",
        reason: "維護完成",
        confirm: "on",
      }).success,
    ).toBe(true);
  });

  it("clamps pagination safely", () => {
    expect(clampPage("0", 0)).toEqual({ page: 1, pages: 1, skip: 0 });
    expect(clampPage("99", 25)).toEqual({ page: 2, pages: 2, skip: 20 });
    expect(clampPage("abc", 45)).toEqual({ page: 1, pages: 3, skip: 0 });
  });
});

describe("AC8: read-only health probes without secret or path leakage", () => {
  it("separates configured and readable for local storage without mutating", async () => {
    const readable = await checkStorageHealth({
      env: { STORAGE_PROVIDER: "local", PAW_DATA_DIR: "/secret/internal/path" },
      checkLocalReadable: async () => ({ readable: true, code: "READABLE" }),
    });
    expect(readable.configured).toBe(true);
    expect(readable.readable).toBe(true);
    expect(JSON.stringify(readable)).not.toContain("/secret/internal/path");

    const notInit = await checkStorageHealth({
      env: { STORAGE_PROVIDER: "local" },
      checkLocalReadable: async () => ({
        readable: false,
        code: "NOT_INITIALIZED",
      }),
    });
    expect(notInit.configured).toBe(true);
    expect(notInit.readable).toBe(false);
    expect(notInit.detailCode).toBe("NOT_INITIALIZED");
  });

  it("validates S3 config and performs read-only GET probe without leaking credentials", async () => {
    expect(validateS3Config({}).configured).toBe(false);
    expect(
      validateS3Config({
        S3_ENDPOINT: "http://insecure.example.com",
        S3_BUCKET: "my-bucket",
        S3_REGION: "auto",
        S3_ACCESS_KEY_ID: "AKIA_SECRET",
        S3_SECRET_ACCESS_KEY: "SUPER_SECRET_KEY",
      }).code,
    ).toBe("INVALID_CONFIG");

    const methods: string[] = [];
    const s3Ok = await checkStorageHealth({
      env: {
        STORAGE_PROVIDER: "s3",
        S3_ENDPOINT: "https://storage.example.com",
        S3_BUCKET: "paw-bucket",
        S3_REGION: "ap-northeast-1",
        S3_ACCESS_KEY_ID: "AKIA_SECRET",
        S3_SECRET_ACCESS_KEY: "SUPER_SECRET_KEY",
      },
      transport: async (req) => {
        methods.push(req.method);
        return new Response("", { status: 200 });
      },
    });
    expect(methods).toEqual(["GET"]);
    expect(s3Ok.configured).toBe(true);
    expect(s3Ok.readable).toBe(true);
    const serialized = JSON.stringify(s3Ok);
    expect(serialized).not.toContain("AKIA_SECRET");
    expect(serialized).not.toContain("SUPER_SECRET_KEY");
    expect(serialized).not.toContain("paw-bucket");
    expect(serialized).not.toContain("storage.example.com");
  });

  it("degrades service status when DB or storage fails", async () => {
    const dbErr = await checkDatabaseHealth(async () => {
      throw new Error("connection refused: sqlite:///secret.db");
    });
    expect(dbErr.status).toBe("error");
    expect(dbErr.detailCode).toBe("DB_UNAVAILABLE");
    expect(JSON.stringify(dbErr)).not.toContain("secret.db");

    const degraded = await getPlatformHealth({
      dbProbe: async () => 1,
      storage: {
        env: { STORAGE_PROVIDER: "local" },
        checkLocalReadable: async () => ({
          readable: false,
          code: "NOT_INITIALIZED",
        }),
      },
      uptimeSeconds: 3665,
    });
    expect(degraded.serviceStatus).toBe("degraded");
    expect(formatUptime(3665, true)).toBe("1h 1m 5s");
    expect(formatUptime(3665, false)).toBe("1 小時 1 分 5 秒");
  });
});
