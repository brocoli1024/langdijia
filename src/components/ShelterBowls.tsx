import { recordLabel } from "@/server/recordLabel";
import { shelterLabels } from "@/features/shelter/labels";
import { db } from "@/server/db";
export async function ShelterBowls({ shelterId }: { shelterId: string }) {
  const localize = await recordLabel();
  const { m } = await shelterLabels();
  const [pets, rows] = await Promise.all([
    db.pet.findMany({ where: { shelterId }, select: { id: true, name: true } }),
    db.pointLedger.groupBy({
      by: ["petId"],
      where: { pet: { shelterId } },
      _sum: { delta: true },
    }),
  ]);
  return (
    <details>
      <summary>{m.bowls}</summary>
      <p>{m.virtual}</p>
      {rows.length ? (
        rows.map((r) => (
          <p key={r.petId}>
            {localize(pets.find((p) => p.id === r.petId)?.name ?? "")} ·{" "}
            {r._sum.delta ?? 0} {m.meals}
          </p>
        ))
      ) : (
        <p>{m.noMeals}</p>
      )}
    </details>
  );
}
