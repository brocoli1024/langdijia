import { FollowupPage } from "@/features/followups/FollowupPage";
export default async function ShelterFollowups({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  return <FollowupPage mode="shelter" result={(await searchParams).result} />;
}
