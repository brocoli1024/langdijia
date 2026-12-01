"use server";
import { db } from "@/server/db";
import { currentUser, requireUser } from "@/server/session";
import { siteLanguage } from "@/components/site-messages";
import { configuredProvider } from "@/server/ai/matching";
import { allow } from "@/server/rate";
import { isRedFlag } from "@/lib/aftercare/redflags";
import { retrieveFaq } from "@/lib/aftercare/search";
import { groundedAnswer, type CareResponse } from "@/lib/aftercare/grounded";
import { saveQuestion, forgetQuestion } from "@/lib/aftercare/history";
import { revalidatePath } from "next/cache";

function refresh() {
  revalidatePath("/aftercare/ask");
  revalidatePath("/me/adopted/[petId]", "page");
}
export async function askCare(
  question: string,
  species?: string,
): Promise<CareResponse> {
  if (typeof question !== "string" || !question.trim())
    return { kind: "invalid" };
  const q = question.trim();
  if (q.length > 600) return { kind: isRedFlag(q) ? "redflag" : "invalid" };
  const emergency = isRedFlag(q);
  const user = await currentUser();
  if (user && !allow("aftercare-ask:" + user.id, 20))
    return { kind: emergency ? "redflag" : "limited" };
  let response: CareResponse;
  if (emergency) response = { kind: "redflag" };
  else {
    const { locale } = await siteLanguage();
    // Dosage, diagnosis and treatment questions are outside this care library.
    const clinical =
      /劑量|幾毫克|用什麼藥|給.{0,5}吃什麼藥|開藥|診斷|什麼病|dosage|diagnos|prescri|how much (?:medicine|medication)|\bmg\b/i.test(
        q,
      );
    const items = clinical
      ? []
      : retrieveFaq(q, await db.faqItem.findMany(), species);
    const sources = items.map((item) => ({
      id: item.id,
      slug: item.sourceSlug,
      question: locale === "en" ? item.questionEn : item.questionZh,
      answer: locale === "en" ? item.answerEn : item.answerZh,
    }));
    // No owner text, IDs, history, or pet details go to the optional provider.
    const provider =
      user && process.env.AFTERCARE_AI === "true"
        ? configuredProvider(
            "Select relevant provided FAQ records only. Return JSON {sources:[{id,answer}]}. Copy the whole approved answer for each ID exactly. Do not generate medical advice.",
          )
        : undefined;
    response = await groundedAnswer(sources, provider);
  }
  if (user) {
    await saveQuestion(db, user.id, q, response);
    refresh();
  }
  return response;
}
export async function deleteCareQuestion(form: FormData) {
  const user = await requireUser(),
    id = form.get("id");
  if (typeof id === "string" && id.length <= 128) {
    await forgetQuestion(db, user.id, id);
    refresh();
  }
}
