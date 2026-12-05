import { recordLabel } from "@/server/recordLabel";
import { shelterLabels } from "@/features/shelter/labels";
import { db } from "@/server/db";
import { redeem } from "@/server/redemption";
export async function ShelterBowls({ shelterId }: { shelterId: string }) {
  const localize = await recordLabel();
  const { m } = await shelterLabels();
  const [pets, rows, flag] = await Promise.all([
    db.pet.findMany({ where: { shelterId }, select: { id: true, name: true } }),
    db.pointLedger.groupBy({
      by: ["petId"],
      where: { pet: { shelterId } },
      _sum: { delta: true },
    }),
    db.featureFlag.findUnique({ where: { key: "SPONSOR_REDEMPTION_ENABLED" } }),
  ]);
  const enabled =
    (flag?.value || process.env.SPONSOR_REDEMPTION_ENABLED) === "true";
  return (
    <details>
      <summary>{m.bowls}</summary>
      <p>
        {m.virtual} {Number(process.env.KIBBLE_POINTS_PER_MEAL) || 100}{" "}
        {m.pointsPerMeal}
      </p>
      {rows.length ? (
        rows.map((r) => (
          <p key={r.petId}>
            {localize(pets.find((p) => p.id === r.petId)?.name ?? "")} ·{" "}
            {Math.floor(
              (r._sum.delta || 0) /
                (Number(process.env.KIBBLE_POINTS_PER_MEAL) || 100),
            )}{" "}
            {m.meals}
            {!enabled && " · " + m.waiting}
          </p>
        ))
      ) : (
        <p>{m.noMeals}</p>
      )}
      {enabled && (
        <form action={redeem}>
          <label>
            {m.pet}
            <select name="petId">
              {pets.map((p) => (
                <option key={p.id} value={p.id}>
                  {localize(p.name)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {m.redeemed}
            <input name="meals" type="number" min={1} required />
          </label>
          <button>{m.recordMeals}</button>
        </form>
      )}
    </details>
  );
}
