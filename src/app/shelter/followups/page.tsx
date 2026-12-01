import { FollowupPage } from "@/features/followups/FollowupPage";
export default async function ShelterFollowups({
  searchParams,
}: {
  searchParams: Promise<{
    result?: string;
    help?: string;
    photoReview?: string;
  }>;
}) {
  return <FollowupPage mode="shelter" {...await searchParams} />;
}
