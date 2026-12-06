import { pageTitle } from "@/server/pageTitle";
import { FollowupPage } from "@/features/followups/FollowupPage";
export default async function ShelterFollowups({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    status?: string;
    wellbeing?: string;
    result?: string;
    help?: string;
    photoReview?: string;
  }>;
}) {
  return <FollowupPage {...await searchParams} mode="shelter" />;
}

export const generateMetadata = pageTitle("領養追蹤", "Shelter follow-ups");
