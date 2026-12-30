import { tmpdir } from "node:os";
import path from "node:path";
import { seal } from "../src/server/adoption/private-data";
import { db } from "../src/server/db";

function assertTempTestDatabase() {
  if (process.env.PAWMATCH_E2E_ISOLATION !== "1") {
    throw new Error(
      "Refusing to run e2e-isolation setup without PAWMATCH_E2E_ISOLATION=1.",
    );
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run e2e-isolation setup in production mode.");
  }
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) {
    throw new Error(
      "Refusing to run e2e-isolation setup against a non-SQLite DATABASE_URL.",
    );
  }
  const dbPath = path.resolve(url.slice("file:".length));
  const resolvedTmp = path.resolve(tmpdir());
  const rel = path.relative(resolvedTmp, dbPath);
  const insideTmp =
    rel.length > 0 && !rel.startsWith("..") && !path.isAbsolute(rel);
  const dirName = path.basename(path.dirname(dbPath));
  const fileName = path.basename(dbPath);
  if (!insideTmp || !dirName.startsWith("pawmatch-e2e-") || fileName !== "test.db") {
    throw new Error(
      "Refusing to run e2e-isolation setup outside an e2e-server temp SQLite database.",
    );
  }
}

async function setup() {
  assertTempTestDatabase();
  const [primaryStaff, demoAdopter, isolationShelter] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: "demo-staff" },
      select: { passwordHash: true, shelterId: true },
    }),
    db.user.findUniqueOrThrow({
      where: { id: "demo-adopter" },
      select: { passwordHash: true },
    }),
    db.shelter.findUniqueOrThrow({
      where: { id: "shelter-3" },
      select: { id: true },
    }),
  ]);
  if (primaryStaff.shelterId === isolationShelter.id) {
    throw new Error("Expected isolation shelter to differ from demo-staff shelter.");
  }
  await db.user.upsert({
    where: { id: "e2e-demo-staff-2" },
    update: {
      email: "e2e-staff-2@example.test",
      name: "暖日照護員（E2E 隔離測試）",
      role: "SHELTER_STAFF",
      shelterId: isolationShelter.id,
      passwordHash: primaryStaff.passwordHash,
      suspendedAt: null,
      isDemo: true,
    },
    create: {
      id: "e2e-demo-staff-2",
      email: "e2e-staff-2@example.test",
      name: "暖日照護員（E2E 隔離測試）",
      role: "SHELTER_STAFF",
      shelterId: isolationShelter.id,
      passwordHash: primaryStaff.passwordHash,
      isDemo: true,
    },
  });

  // Synthetic dual-account member handoff fixture (isolated from seeded pets/shelters).
  const now = new Date();
  await db.user.upsert({
    where: { id: "e2e-handoff-rehomer" },
    update: {
      email: "e2e-handoff-rehomer@example.test",
      name: "林送養（E2E 交接測試）",
      role: "ADOPTER",
      shelterId: null,
      passwordHash: demoAdopter.passwordHash,
      suspendedAt: null,
      isDemo: true,
    },
    create: {
      id: "e2e-handoff-rehomer",
      email: "e2e-handoff-rehomer@example.test",
      name: "林送養（E2E 交接測試）",
      role: "ADOPTER",
      shelterId: null,
      passwordHash: demoAdopter.passwordHash,
      isDemo: true,
    },
  });
  await db.user.upsert({
    where: { id: "e2e-handoff-adopter" },
    update: {
      email: "e2e-handoff-adopter@example.test",
      name: "陳領養（E2E 交接測試）",
      role: "ADOPTER",
      shelterId: null,
      passwordHash: demoAdopter.passwordHash,
      suspendedAt: null,
      isDemo: true,
    },
    create: {
      id: "e2e-handoff-adopter",
      email: "e2e-handoff-adopter@example.test",
      name: "陳領養（E2E 交接測試）",
      role: "ADOPTER",
      shelterId: null,
      passwordHash: demoAdopter.passwordHash,
      isDemo: true,
    },
  });
  await db.shelter.upsert({
    where: { id: "e2e-handoff-shelter" },
    update: {
      name: "會員送養",
      city: "台北市",
      district: "",
      contactEmail: "",
      phone: "",
      description: "會員送養 / Member listing (E2E handoff fixture)",
      disabledAt: null,
      isDemo: true,
    },
    create: {
      id: "e2e-handoff-shelter",
      name: "會員送養",
      city: "台北市",
      district: "",
      contactEmail: "",
      phone: "",
      description: "會員送養 / Member listing (E2E handoff fixture)",
      isDemo: true,
    },
  });
  await db.pet.upsert({
    where: { id: "e2e-handoff-pet" },
    update: {
      shelterId: "e2e-handoff-shelter",
      providerType: "PERSON",
      name: "柚糖（E2E 交接測試）",
      status: "PENDING",
      moderationStatus: "VISIBLE",
      isDemo: true,
    },
    create: {
      id: "e2e-handoff-pet",
      shelterId: "e2e-handoff-shelter",
      providerType: "PERSON",
      name: "柚糖（E2E 交接測試）",
      species: "CAT",
      breed: "米克斯",
      breedGroup: "家貓",
      sex: "F",
      ageMonths: 24,
      size: "S",
      coatColors: JSON.stringify(["橘色"]),
      coatPattern: "虎斑",
      coatLength: "短毛",
      energy: 2,
      friendliness: 4,
      trainability: 3,
      grooming: 2,
      independence: 4,
      noise: 1,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      specialNeeds: false,
      description: "Synthetic E2E member handoff test pet.",
      photoUrls: "[]",
      status: "PENDING",
      moderationStatus: "VISIBLE",
      isDemo: true,
    },
  });
  const encryptedListing = seal({
    rehomeIdentity: "PUBLIC",
    name: "柚糖（E2E 交接測試）",
    species: "CAT",
    city: "台北市",
    chip: "none",
    phone: "0900000000",
    visit: "平日晚間",
    reason: "合成測試資料",
    intro: "Synthetic E2E member handoff listing.",
  });
  await db.rehome.upsert({
    where: { id: "e2e-handoff-rehome" },
    update: {
      ownerId: "e2e-handoff-rehomer",
      petId: "e2e-handoff-pet",
      status: "PUBLISHED",
      note: "",
      reviewedAt: now,
      encrypted: encryptedListing,
    },
    create: {
      id: "e2e-handoff-rehome",
      ownerId: "e2e-handoff-rehomer",
      petId: "e2e-handoff-pet",
      status: "PUBLISHED",
      note: "",
      reviewedAt: now,
      encrypted: encryptedListing,
    },
  });
  const encryptedAnswers = seal({
    answers: {
      name: "陳領養（E2E 交接測試）",
      email: "e2e-handoff-adopter@example.test",
      phone: "0900000001",
      motivation: "合成 E2E 交接流程測試申請。",
    },
  });
  await db.adoptionApplication.upsert({
    where: { id: "e2e-handoff-application" },
    update: {
      userId: "e2e-handoff-adopter",
      petId: "e2e-handoff-pet",
      status: "APPROVED",
      answers: encryptedAnswers,
      handoffPlan: null,
      handoffRevision: 0,
      submittedAt: now,
      decidedAt: now,
    },
    create: {
      id: "e2e-handoff-application",
      userId: "e2e-handoff-adopter",
      petId: "e2e-handoff-pet",
      status: "APPROVED",
      answers: encryptedAnswers,
      handoffPlan: null,
      handoffRevision: 0,
      submittedAt: now,
      decidedAt: now,
    },
  });

  // Synthetic shelter count & visibility fixtures (IDs prefixed z-e2e- so page 0 pet-001/pet-003 stay intact).
  const countFixtures = [
    {
      id: "z-e2e-s1-hidden-avail",
      shelterId: primaryStaff.shelterId!,
      name: "隱藏測試貓（S1）",
      status: "AVAILABLE",
      moderationStatus: "TAKEDOWN",
    },
    {
      id: "z-e2e-s1-hold-visible",
      shelterId: primaryStaff.shelterId!,
      name: "暫停測試貓（S1）",
      status: "HOLD",
      moderationStatus: "VISIBLE",
    },
    {
      id: "z-e2e-s1-pending-takedown",
      shelterId: primaryStaff.shelterId!,
      name: "待交接隱藏貓（S1）",
      status: "PENDING",
      moderationStatus: "TAKEDOWN",
    },
    {
      id: "z-e2e-s1-adopted-takedown",
      shelterId: primaryStaff.shelterId!,
      name: "已領養隱藏貓（S1）",
      status: "ADOPTED",
      moderationStatus: "TAKEDOWN",
    },
    {
      id: "z-e2e-s3-hidden-avail",
      shelterId: isolationShelter.id,
      name: "隱藏測試貓（S3）",
      status: "AVAILABLE",
      moderationStatus: "TAKEDOWN",
    },
    {
      id: "z-e2e-s1-review038-pet",
      shelterId: primaryStaff.shelterId!,
      name: "核對測試貓（R038）",
      status: "AVAILABLE",
      moderationStatus: "VISIBLE",
    },
  ] as const;

  for (const fx of countFixtures) {
    await db.pet.upsert({
      where: { id: fx.id },
      update: {
        shelterId: fx.shelterId,
        name: fx.name,
        status: fx.status,
        moderationStatus: fx.moderationStatus,
        isDemo: true,
      },
      create: {
        id: fx.id,
        shelterId: fx.shelterId,
        providerType: "SHELTER",
        name: fx.name,
        species: "CAT",
        breed: "米克斯",
        breedGroup: "家貓",
        sex: "F",
        ageMonths: 24,
        size: "S",
        coatColors: JSON.stringify(["橘色"]),
        coatPattern: "虎斑",
        coatLength: "短毛",
        energy: 2,
        friendliness: 4,
        trainability: 3,
        grooming: 2,
        independence: 4,
        noise: 1,
        neutered: true,
        vaccinated: true,
        microchipped: true,
        specialNeeds: false,
        description: "Synthetic E2E shelter count/filter fixture.",
        photoUrls: "[]",
        status: fx.status,
        moderationStatus: fx.moderationStatus,
        isDemo: true,
      },
    });
  }

  // Synthetic review-038 application fixtures for cross-shelter stale-tab and duplicate-submit E2E tests.
  const reviewAnswers = seal({
    answers: {
      name: "核對申請人（R038）",
      email: "demo-adopter@example.test",
      phone: "0900000038",
      motivation: "合成 E2E 審核核對申請。",
    },
  });
  for (const appId of [
    "e2e-review038-app-list",
    "e2e-review038-app-detail",
    "e2e-review038-app-dup",
  ]) {
    await db.adoptionApplication.upsert({
      where: { id: appId },
      update: {
        userId: "demo-adopter",
        petId: "z-e2e-s1-review038-pet",
        status: "SUBMITTED",
        answers: reviewAnswers,
        reviewerId: null,
        reviewerNote: null,
        decisionReason: null,
        submittedAt: now,
        decidedAt: null,
      },
      create: {
        id: appId,
        userId: "demo-adopter",
        petId: "z-e2e-s1-review038-pet",
        status: "SUBMITTED",
        answers: reviewAnswers,
        submittedAt: now,
      },
    });
  }
}

setup()
  .finally(() => db.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
