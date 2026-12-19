import { pageTitle } from "@/server/pageTitle";
import { playLabels } from "@/features/play/labels";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { notFound, redirect } from "next/navigation";
import { Game } from "./Game";
export default async function GamePage({
  params,
  searchParams,
}: {
  params: Promise<{ game: string }>;
  searchParams: Promise<{ petId?: string }>;
}) {
  await requireUser();
  const { m } = await playLabels();
  const { game } = await params;
  if (!["catch", "memory-3", "memory-5", "memory-8"].includes(game)) notFound();
  const { petId } = await searchParams;
  if (petId !== undefined && typeof petId !== "string")
    redirect("/play?petId=");
  const p = await db.pet.findFirst({
    where: {
      id: petId,
      status: "AVAILABLE",
      moderationStatus: "VISIBLE",
      shelter: { disabledAt: null },
    },
  });
  if (!p) redirect("/play?petId=" + encodeURIComponent(petId ?? ""));
  return (
    <section className="pm-panel narrow">
      <h1>{game === "catch" ? m.gameNames[0] : m.memory}</h1>
      <p>{m.reward.replace("{pet}", p.name)}</p>
      <Game m={m} game={game} petId={p.id} />
    </section>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ game: string }>;
}) {
  return (await params).game === "catch"
    ? pageTitle("餐食接飯", "Food catch")()
    : pageTitle("記憶配對", "Memory match")();
}
