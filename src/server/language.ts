import { cookies } from "next/headers";
export async function language() {
  const en = (await cookies()).get("NEXT_LOCALE")?.value === "en";
  return (zh: string, eng: string) => (en ? eng : zh);
}
