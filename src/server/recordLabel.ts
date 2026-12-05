import { cookies } from "next/headers";
import { display } from "@/lib/display";
export async function recordLabel() {
  const en = (await cookies()).get("NEXT_LOCALE")?.value === "en";
  return (text: string) => display(text, en);
}
