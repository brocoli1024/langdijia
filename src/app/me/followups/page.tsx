import { FollowupPage } from "@/features/followups/FollowupPage";
export default async function MyFollowups({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  return <FollowupPage mode="owner" result={(await searchParams).result} />;
}
