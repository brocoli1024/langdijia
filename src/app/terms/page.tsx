import { pageTitle } from "@/server/pageTitle";
import { InfoPage } from "../../components/InfoPage";
export default function Page() {
  return <InfoPage page="terms" />;
}

export const generateMetadata = pageTitle("使用條款", "Terms");
