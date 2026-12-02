import { pageTitle } from "@/server/pageTitle";
import { InfoPage } from "../../components/InfoPage";
export default function Page() {
  return <InfoPage page="privacy" />;
}

export const generateMetadata = pageTitle("隱私權政策", "Privacy policy");
