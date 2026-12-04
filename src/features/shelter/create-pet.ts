import { providerTypes } from "@/lib/provider";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
export const species = ["CAT", "DOG"] as const,
  sizes = ["S", "M", "L"] as const,
  colors = ["橘色", "黑色", "白色", "奶油", "棕色", "灰色"] as const,
  patterns = ["純色", "虎斑", "花色"] as const,
  lengths = ["短毛", "長毛"] as const;
export const traits = [
    "energy",
    "friendliness",
    "trainability",
    "grooming",
    "independence",
    "noise",
  ] as const,
  health = ["neutered", "vaccinated", "microchipped", "specialNeeds"] as const;
const name = z.string().trim().min(1).max(60);
const trait = z.coerce.number().int().min(1).max(5);
const schema = z.object({
  name,
  providerType: z.enum(providerTypes).default("UNKNOWN"),
  breed: name,
  breedGroup: name,
  species: z.enum(species),
  size: z.enum(sizes),
  sex: z.enum(["F", "M", "U"]),
  ageMonths: z.coerce.number().int().min(0).max(480),
  coat: z.enum(colors),
  coatPattern: z.enum(patterns),
  coatLength: z.enum(lengths),
  description: z.string().trim().min(1).max(1600),
  fundGoal: z.coerce.number().int().min(1).max(10000000),
  energy: trait,
  friendliness: trait,
  trainability: trait,
  grooming: trait,
  independence: trait,
  noise: trait,
});
export async function createShelterPet(
  client: PrismaClient,
  user: { id: string; role: string; shelterId: string | null },
  f: FormData,
) {
  if (user.role !== "SHELTER_STAFF" || !user.shelterId) return null;
  const shelterId = user.shelterId;
  const parsed = schema.safeParse(Object.fromEntries(f));
  if (!parsed.success) return null;
  const { coat, ...fields } = parsed.data;
  const id = "pet-" + randomUUID();
  const photoUrls = JSON.stringify(
    [0, 1].map((view) => "/api/pet-art/" + id + "/" + view),
  );
  return client.$transaction(async (tx) => {
    const shelter = await tx.shelter.findUniqueOrThrow({
      where: { id: shelterId },
      select: { isDemo: true },
    });
    await tx.pet.create({
      data: {
        ...fields,
        childFit: f.get("childFit") === "on" ? true : null,
        petFit: f.get("petFit") === "on" ? true : null,
        id,
        shelterId,
        photoUrls,
        coatColors: JSON.stringify([coat]),
        isDemo: shelter.isDemo,
        neutered: f.has("neutered"),
        vaccinated: f.has("vaccinated"),
        microchipped: f.has("microchipped"),
        specialNeeds: f.has("specialNeeds"),
      },
    });
    await tx.auditLog.create({
      data: { actorId: user.id, action: "CREATE", entity: "Pet", entityId: id },
    });
    return id;
  });
}
