import { pageTitle } from "@/server/pageTitle";
import { InfoPage } from "../../components/InfoPage";
export default function Page() {
  return <InfoPage page="about" />;
}

export const generateMetadata = pageTitle("關於我們", "About");
