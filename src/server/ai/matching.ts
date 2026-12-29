import { z } from "zod";
import { lifestyleGroups } from "@/features/forms/lifestyle";
import { tr, type Answers, type Lang } from "@/features/forms/fields";
import type { rankPets } from "@/lib/matching/engine";
import {
  buildPersonalizedSpeciesAdvice,
  buildPersonalizedSummary,
  formatCandidateFacts,
  type CandidateProfile,
} from "@/lib/matching/rules-analysis";
import { allow } from "../rate";
import { matchPrompt } from "./prompts/matching";
import {
  IAI_MODEL,
  IaiProviderError,
  createIaiProvider,
  isIaiMatchEnabled,
} from "./iai";
type Ranked = ReturnType<typeof rankPets>;
const prose = z.string().trim().min(1).max(900);
const omniText = z.string().trim().min(1).max(600);
const shape = z.object({
  rankings: z
    .array(
      z.object({
        petId: z.string(),
        fitScore: z.number().int().min(0).max(100),
        reasons: z.array(prose).min(1).max(4),
        cautions: z.array(prose).max(4),
        firstWeekTips: z.array(prose).min(1).max(4),
      }),
    )
    .min(1)
    .max(10),
  speciesAdvice: prose,
  overallSummary: prose,
});
const omniShape = z
  .object({
    overallSummary: prose,
    speciesAdvice: prose,
    pets: z
      .array(
        z
          .object({
            id: z.string().regex(/^P(?:[1-9]|10)$/),
            reason: omniText,
            tip: omniText,
          })
          .strict(),
      )
      .min(1)
      .max(5),
  })
  .strict();
const anyAliasTokenPattern = /(?<![A-Za-z0-9_])P\d+(?![A-Za-z0-9_])/i;
const anyAliasTokenGlobalPattern = /(?<![A-Za-z0-9_])P\d+(?![A-Za-z0-9_])/gi;
const OMNI_INCLUDED_ANSWER_KEYS = new Set([
  "hours",
  "work",
  "play",
  "area",
  "experience",
  "groom",
  "independent",
  "kids",
  "other",
  "careCheckup",
]);
const OMNI_QUALITATIVE_MEANINGS: Record<
  string,
  Record<string, readonly [string, string]>
> = {
  hours: {
    "0": ["較少", "Limited"],
    "1": ["中等", "Moderate"],
    "2": ["較充裕", "Generous"],
  },
  play: {
    "0": ["較少", "Limited"],
    "1": ["適中", "Moderate"],
    "2": ["較充裕", "Generous"],
  },
  area: {
    "0": ["緊湊", "Compact"],
    "1": ["適中", "Moderate"],
    "2": ["寬敞", "Spacious"],
  },
};
const omniCautionExcludePattern =
  /過敏|低敏|致敏|allerg|hypoallergen|發出聲音|聲量|噪音|安靜|吠叫|愛叫|\b(?:vocal|noise|noisy|bark(?:ing)?|quiet)\b/i;
const allowedQuietEnvironmentPattern =
  /(?:安靜|平靜)(?:的)?(?:休息)?(?:角落|休息區|休息處|區|處|空間|環境|區域|房間|一角|小窩|窩)|(?:quiet|calm|peaceful)\s+(?:corner|spot|zone|area|space|room|retreat|bed|nook|resting\s+(?:spot|place|zone|area|corner))/gi;
const allowedNoiseValuePattern = /聲量數值/g;
const allowedVocalHabitQuestionPattern = /(?:確認|詢問|聊聊|了解).{0,12}發聲習慣/g;
const omniNoiseRatingPattern =
  /(?:安靜|聲量|噪音|發聲)(?:度|數值|值|等級|評分)?\s*(?:為|是|約|達|:|：)?\s*[1-5]\s*\/\s*5|\b(?:quiet(?:ness)?|noise|volume|vocal(?:ity)?)\s*(?:score|level|rating|value)?\s*(?:is|of|:|=)?\s*[1-5]\s*\/\s*5\b/i;
const omniTimeAreaNumberPattern =
  /(?:\d+|[一二三四五六七八九十兩半]+)(?:\s*[–\-~至到]\s*(?:\d+|[一二三四五六七八九十兩半]+))?\+?\s*(?:個?小時|鐘頭|分鐘|坪|(?:hrs?|hours?|mins?|minutes?|sq\.?\s*m)\b|m²)/i;
const omniNoCompanionshipPattern =
  /(?:適合|可以|能|可|不怕).{0,6}(?:無人|沒人)(?:陪伴|照顧|理會)|(?:無人|沒人)陪伴(?:也|都|完全)?(?:沒關係|沒問題|可以|合適|適合)|(?:不需要|不需|無須|無需|不用)(?:太多|任何)?(?:主?人)?陪伴|\b(?:suitable|suited|good|fine|okay|ok)\s+(?:for\s+being\s+|to\s+be\s+)?left\s+(?:completely\s+)?alone\b|\b(?:no|without|doesn't\s+need|does\s+not\s+need|needs?\s+no)\s+(?:human\s+)?companionship\b/gi;
const omniNoiseInferencePattern =
  /安靜度|偏好安靜|喜歡安靜|需要安靜|適合安靜|(?:很|非常|相當|偏|較|蠻|十分|算|比較|挺|還算|性格|個性|天性|整體|相對)安靜|安靜(?:的)?(?:毛孩|貓|狗|牠|性格|個性|伴侶|同伴|型|傾向|特質|表現|且|又|但|適合|不吵)|聲量|噪音|吵鬧|吵雜|怕吵|會吵|愛吵|較吵|很吵|太吵|偏吵|不吵|耐受度|容忍度|不愛叫|少叫|愛叫|常叫|叫不停|吠叫|\b(?:quietness|quiet\s+(?:level|nature|temperament|personality|profile|trait|preference|pet|cat|dog|companion|type|tendency|score|rating|and)|and\s+quiet|(?:is|are|was|were|seems?|sounds?|stays?|very|quite|fairly|pretty|rather|too|less|more|low|high)\s+quiet|prefer(?:s|red|ring)?\s+(?:a\s+)?quiet|noise|noisy|noises|volume|vocality|vocal\s+(?:level|rating|score|trait|tendency)|sound\s+(?:level|tolerance)|noise\s+tolerance|quiet\s+tolerance|bark(?:ing|s)?\s+(?:a\s+lot|less|little|rarely|often|level|habit))\b/i;
const questionnaireEchoHeaderPattern =
  /(?:依你(?:目前)?的?(?:條件|問卷|填答)|你填寫的|根據你(?:的)?問卷|問卷(?:顯示|內容|整理|列出)|問卷條件|\bbased on your (?:questionnaire|answers|survey)[^.]*[:(（]|\byour (?:answers|questionnaire) (?:list|show|include)s?\b)/i;
const questionnaireTopicPatterns = [
  /在家(?:少於|超過|\d|時間)|\bhours?\s+at\s+home\b|\b(?:under\s+4|4[–-]8|over\s+8)\s*h(?:ours?|\/day)\b/i,
  /陪玩|散步時間|\bplay(?:\s*\/\s*walk)?\s+time\b|\b(?:under\s+15|15[–-]45|45\+)\s*min\b/i,
  /室內空間|未滿\s*10\s*坪|10[–-]25\s*坪|超過\s*25\s*坪|\bindoor\s+(?:area|space)\b|\bm²\b/i,
  /初次飼養|有飼養經驗|曾照顧寵物|\bfirst-time\s+caregiver\b|\bexperienced\s+caregiver\b|\bpet\s+care\s+experience\b/i,
  /家有幼兒|\byoung\s+children\b|\bkids\s+at\s+home\b/i,
  /其他動物|其他寵物|\bother\s+(?:animals|pets)\s+at\s+home\b/i,
  /梳毛頻率|整理頻率|\bgrooming\s+frequency\b/i,
  /每月.{0,4}預算|\bmonthly\s+(?:care\s+)?budget\b/i,
  /定期.{0,2}健檢|\bregular\s+vet\s+check-?ups?\b/i,
  /工作型態|遠距|輪班|\bwork\s+pattern\b|\bshift\s+work\b/i,
  /住宅型態|套房|公寓|透天|\bhome\s+type\b|\bstudio\b|\bapartment\b/i,
  /睡眠作息|早睡|晚睡|\bsleep\s+schedule\b/i,
];
const traitRatingGlobalPattern = /(?<!\d)[1-5]\s*\/\s*5(?!\d)/g;
const multiLineListPattern =
  /(?:^|\n)\s*(?:[-*•]|\d+[.)、])\s+.+\n\s*(?:[-*•]|\d+[.)、])\s+.+/;
const allergyMedicalPattern =
  /過敏|低敏|低致敏|致敏|抗敏|醫療|診斷|處方|allerg|hypoallergen|medical|diagnos|prescri/i;
const negationPrefixPattern =
  /(?:不|非|勿|別|避免|不可|無法|未必|無須|並非|不是|不是說|\bnot\b|\bno\b|\bnever\b|\bcannot\b|\bcan't\b|\bavoid\b|\bdo not\b|\bdon't\b|\bdoesn't\b)/i;
const adopterAgePattern =
  /(?:飼主|領養人|你|您|你們)(?:可能|應該|想必|大概|似乎|也許|或許|感覺|看起來)?(?:的)?(?:年紀|年齡|歲數)|(?:飼主|領養人|你|您|你們)(?:可能|應該|想必|大概|似乎|屬於|正值|已|較|偏|偏向)?(?:年輕|年長|高齡|退休|中年|長輩|銀髮)|(?:年輕|年長|高齡|退休|中年|長輩|銀髮)(?:的)?(?:飼主|領養人|族群|人士|你|您)|\b(?:your|adopter(?:'s)?|owner(?:'s)?)\s+age\b|\b(?:you|adopter|owner)\s+(?:are|is|may be|might be|seem(?:s)? to be|probably)\s+(?:young|older|elderly|senior|retired|middle[- ]aged)\b|\b(?:elderly|senior|retired|young)\s+(?:adopter|owner)s?\b/gi;
const sheddingPattern = /掉毛|脫毛|落毛|\bshed(?:ding|s)?\b/i;
const badShelterTermPattern =
  /人獸(?:收容所|庇護所|機構)?|獸人收容所|人與動物收容所|\b(?:human[- ]?(?:and[- ]?)?animal\s+shelter|anthro\s+shelter)\b/i;
const weeklyOrExercisePattern =
  /(?:每週|每周|(?<!第)一週|(?<!第)一周|每禮拜).{0,12}(?:運動|遛狗|溜狗|散步|陪玩|活動|分鐘|min)|(?:每天|每日).{0,10}(?:運動|遛狗|溜狗|散步|陪玩|分鐘|min)|(?:運動|遛狗|溜狗|散步|陪玩).{0,12}(?:每週|每周|(?<!第)一週|(?<!第)一周|每禮拜|分鐘|min|\d+\s*[–\-~至到]?\s*\d*\s*(?:次|回|趟)|足夠|夠了|已經夠|很夠|完全夠)|(?:分鐘|min).{0,6}(?:的)?(?:運動|遛狗|溜狗|散步|陪玩)|(?:足夠|夠).{0,8}(?:運動|遛狗|溜狗|散步|活動量|體力|精力)|\b(?:weekly|per week|a week|daily)\b.{0,20}\b(?:exercise|walk(?:ing|s)?|play|min(?:utes?)?)\b|\b(?:exercise|walk(?:ing|s)?|play)\b.{0,20}\b(?:weekly|per week|a week|daily|\d+\s*(?:min(?:utes?)?|times?)|enough|sufficient)\b/i;
const tipOrdinalPrefixPattern =
  /第\s*(?:\d+|[一二三四五六七八九十]+)\s*(?:週|周|天|日|階段|步)|\b(?:week\s+(?:one|1)|first\s+week)\b/gi;
const tipTimeNumberPattern =
  /(?:\d+|[一二三四五六七八九十兩半]+)\s*(?:分鐘|分|小時|鐘頭|秒|次|回|趟|週|周|天|日|min(?:utes?)?|hrs?|hours?|secs?|seconds?|times?|days?|weeks?)/i;
const genericTipPattern =
  /無法(?:根據|依|從)(?:現有|目前|上述)?資料|資料(?:不足|未提供)|視情況調整|依實際狀況調整|自行評估|\b(?:cannot (?:be )?determin(?:e|ed) from (?:the )?(?:data|provided)|insufficient data|adjust as needed|depends on (?:the )?situation)\b/i;
const catOutdoorPattern =
  /(?:帶|讓|陪|牽|遛|溜)(?:這隻|家裡|你的|牠們?)?(?:貓咪|貓兒|成貓|幼貓|貓)(?:去|到)?(?:外出|出門|散步|遛彎|放風|戶外|透氣)|(?:貓咪|貓兒|貓)(?:可以|適合|需要|建議)?(?:外出|出門|散步|戶外活動|放風)|遛貓|溜貓|貓牽繩|\b(?:take|taking|bring|bringing|walk|walking|let|letting)\s+(?:the\s+|your\s+|this\s+)?cats?\s+(?:outside|outdoors|for\s+a\s+walk|on\s+a\s+leash)\b|\b(?:outdoor|outside)\s+(?:walks?|trips?|adventures?|time)\s+for\s+(?:the\s+|your\s+|this\s+)?cats?\b|\bwalk(?:ing)?\s+(?:your\s+|the\s+|this\s+)?cats?\b/gi;
const catPetOutdoorPattern =
  /(?:帶|牽|陪|讓)\s*(?:這隻毛孩|這隻|牠|他|她|毛孩)?\s*(?:去|到)?(?:外出|出門|戶外|放風|遛彎|遛)|牽繩散步|(?:外出|出門|戶外)(?:散步|放風|活動)|(?:遛狗|溜狗)|\b(?:take|taking|bring|bringing|let|letting)\s+(?:this\s+pet|it|them|him|her)\s+(?:outside|outdoors|out\s+for\s+a\s+walk|on\s+a\s+leash)\b|\b(?:walk|walking)\s+(?:this\s+pet|it|them)\s+(?:outside|outdoors|on\s+a\s+leash)\b|\bleash\s+walks?\b|\boutdoor\s+walks?\b/gi;
const omniCatWalkPattern = /散步|\bwalk(?:s|ing)?\b/i;
const omniSpeciesGeneralizationPattern = /貓(?:咪)?適合.{0,25}狗(?:狗)?(?:適合|需)/;
const omniUnsupportedReasonPattern =
  /溫馨的?(?:貓咪?|狗狗?|毛孩|寵物)?特質|穩定的?體型|體型穩定|(?:最少|極少)的?(?:互動|陪伴)/;
const omniOtherPetFitPattern = /適合(?:有|與|跟)?其他(?:寵物|動物)/g;
const trailingPunctOrSpacePattern =
  /[\s。！？!?；;、，,."'`”’）」』】）):：]+$/;
function isUnsupportedOmniReason(text: string): boolean {
  return (
    omniUnsupportedReasonPattern.test(text) ||
    hasUnnegatedMatch(text, omniOtherPetFitPattern)
  );
}
function trailingZhClause(text: string): string | null {
  const trimmed = text.replace(trailingPunctOrSpacePattern, "");
  const commaIdx = trimmed.lastIndexOf("，");
  if (commaIdx === -1) return null;
  const tail = trimmed.slice(commaIdx + 1).replace(/\s+/g, "");
  const zhCount = (tail.match(/[\u4e00-\u9fff]/g) ?? []).length;
  return zhCount >= 9 ? tail : null;
}
const quietHomePattern =
  /(?:你家|您家|你的家|您的家|飼主家|領養人家|你家裡|您家裡|你的居家|您的居家|你的居住環境|您的居住環境)(?:應該|可能|想必|大概|似乎|本來就|一向|環境)?(?:很|非常|相當|偏|蠻|比較|十分|還算|算是)?安靜|(?:家中|家裡|居住環境|住處)(?:應該|可能|想必|大概|似乎|很|非常|相當|蠻|十分|本來就|一向)安靜|\b(?:your|the\s+adopter(?:'s)?)\s+(?:home|house|apartment|flat|place)\s+(?:is|seems|must\s+be|sounds)\s+quiet\b|\bsuits?\s+your\s+quiet\s+(?:home|house|apartment|flat|place)\b/gi;
function hasUnnegatedMatch(text: string, pattern: RegExp): boolean {
  const regex = new RegExp(
    pattern.source,
    pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
  );
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 24), match.index);
    const clause = before.split(/[，。；！？,.;!?:：]/).pop() ?? "";
    if (!negationPrefixPattern.test(clause)) {
      return true;
    }
  }
  return false;
}
export function isUnreliableOmniText(
  text: string,
  options?: { isCat?: boolean },
): boolean {
  if (
    allergyMedicalPattern.test(text) ||
    sheddingPattern.test(text) ||
    badShelterTermPattern.test(text) ||
    weeklyOrExercisePattern.test(text)
  ) {
    return true;
  }
  if (
    hasUnnegatedMatch(text, adopterAgePattern) ||
    hasUnnegatedMatch(text, catOutdoorPattern) ||
    hasUnnegatedMatch(text, quietHomePattern)
  ) {
    return true;
  }
  if (options?.isCat && hasUnnegatedMatch(text, catPetOutdoorPattern)) {
    return true;
  }
  return false;
}
function isUnreliableTipText(text: string, options?: { isCat?: boolean }): boolean {
  if (isUnreliableOmniText(text, options) || genericTipPattern.test(text)) {
    return true;
  }
  const withoutOrdinals = text.replace(tipOrdinalPrefixPattern, "");
  return tipTimeNumberPattern.test(withoutOrdinals);
}
function buildLocalTraitTip(
  profile: CandidateProfile | undefined,
  lang: Lang,
  usedTips: Set<string>,
): string {
  const en = lang === "en";
  const speciesLabel = !profile
    ? en
      ? "pet"
      : "毛孩"
    : profile.species === "CAT"
      ? en
        ? "cat"
        : "貓咪"
      : profile.species === "DOG"
        ? en
          ? "dog"
          : "狗狗"
        : en
          ? "pet"
          : "毛孩";
  const candidates: string[] = [];
  if (profile) {
    const byKey: Record<string, string> = {
      specialNeeds: en
        ? `This ${speciesLabel} has special care needs—what daily routines or signs did staff watch for?`
        : `這隻${speciesLabel}有特殊照護需求，過去在收容所通常需要哪些固定照顧或觀察重點？`,
      noise:
        profile.noise >= 3
          ? en
            ? `With noise rated ${profile.noise}/5, how did this ${speciesLabel} vocalize around feeding, visitors, or alone time?`
            : `這隻${speciesLabel}聲量數值為 ${profile.noise}/5，過去在等餐、門鈴響或獨處時通常怎麼叫？`
          : en
            ? `With noise rated ${profile.noise}/5, how did this ${speciesLabel} react to sudden sounds or unfamiliar visitors?`
            : `這隻${speciesLabel}聲量數值為 ${profile.noise}/5，過去遇到突然聲響或陌生人時通常有什麼反應？`,
      energy:
        profile.energy >= 4
          ? profile.species === "CAT"
            ? en
              ? `With energy rated ${profile.energy}/5, which indoor games or enrichment kept this cat engaged?`
              : `這隻貓咪活動數值為 ${profile.energy}/5，過去最常用哪些室內遊戲或互動方式消耗精力？`
            : en
              ? `With energy rated ${profile.energy}/5, what play or walking routines suited this ${speciesLabel} best?`
              : `這隻${speciesLabel}活動數值為 ${profile.energy}/5，過去在收容所偏好的互動遊戲與散步節奏為何？`
          : profile.energy <= 2
            ? en
              ? `With energy rated ${profile.energy}/5, did this ${speciesLabel} mostly rest or prefer gentle play?`
              : `這隻${speciesLabel}活動數值為 ${profile.energy}/5，過去平時偏愛休息還是哪類溫和互動？`
            : en
              ? `With energy rated ${profile.energy}/5, when was this ${speciesLabel} usually most active and playful?`
              : `這隻${speciesLabel}活動數值為 ${profile.energy}/5，過去一天裡通常什麼時段最有精神想互動？`,
      independence: en
        ? `With independence rated ${profile.independence}/5, how did this ${speciesLabel} behave when left alone briefly?`
        : `這隻${speciesLabel}獨立度為 ${profile.independence}/5，過去短暫獨處時有哪些安穩習慣或黏人表現？`,
      grooming: en
        ? `With grooming rated ${profile.grooming}/5, how comfortable was this ${speciesLabel} during brushing or nail trims?`
        : `這隻${speciesLabel}梳理需求為 ${profile.grooming}/5，過去幫牠梳毛或剪指甲時接受度如何？`,
      friendliness: en
        ? `With friendliness rated ${profile.friendliness}/5, how did this ${speciesLabel} typically approach new people or animals?`
        : `這隻${speciesLabel}友善度為 ${profile.friendliness}/5，過去第一次接觸陌生人或同伴時通常怎麼靠近？`,
      trainability: en
        ? `With trainability rated ${profile.trainability}/5, which cues or rewards worked best with this ${speciesLabel}?`
        : `這隻${speciesLabel}可訓練度為 ${profile.trainability}/5，過去學會哪類引導指令或獎勵方式反應最好？`,
    };
    const order: string[] = [];
    if (profile.specialNeeds) order.push("specialNeeds");
    if (profile.noise >= 4 || profile.noise <= 2) order.push("noise");
    if (profile.energy >= 4 || profile.energy <= 2) order.push("energy");
    if (profile.independence >= 4 || profile.independence <= 2)
      order.push("independence");
    order.push(
      "noise",
      "energy",
      "independence",
      "grooming",
      "friendliness",
      "trainability",
    );
    const seen = new Set<string>();
    for (const key of order) {
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(byKey[key]);
    }
  } else {
    candidates.push(
      en
        ? `What daily feeding, rest, and interaction habits did this ${speciesLabel} show at the shelter?`
        : `這隻${speciesLabel}過去在收容所有哪些固定的進食、休息與互動習慣？`,
      en
        ? `How did this ${speciesLabel} typically respond to unfamiliar sounds or new people?`
        : `這隻${speciesLabel}過去遇到陌生聲音或新朋友時通常有什麼反應？`,
    );
  }
  for (const tip of candidates) {
    const key = normalizeProse(tip);
    if (!usedTips.has(key)) {
      usedTips.add(key);
      return tip;
    }
  }
  const last = candidates[0];
  usedTips.add(normalizeProse(last));
  return last;
}
function isOmniNoiseInference(text: string): boolean {
  if (omniNoiseRatingPattern.test(text)) return true;
  const scrubbed = text
    .replace(allowedNoiseValuePattern, "")
    .replace(allowedQuietEnvironmentPattern, "")
    .replace(allowedVocalHabitQuestionPattern, "");
  return omniNoiseInferencePattern.test(scrubbed);
}
function isOmniQuestionnaireList(text: string): boolean {
  if (
    questionnaireEchoHeaderPattern.test(text) ||
    multiLineListPattern.test(text)
  ) {
    return true;
  }
  const ratings = text.match(traitRatingGlobalPattern);
  if (ratings && ratings.length >= 3) {
    return true;
  }
  let matchedTopics = 0;
  for (const pattern of questionnaireTopicPatterns) {
    if (pattern.test(text)) {
      matchedTopics++;
      if (matchedTopics >= 3) return true;
    }
  }
  return false;
}
function isOmniFieldBlocked(
  text: string,
  options?: { isCat?: boolean },
): boolean {
  return (
    isUnreliableOmniText(text, options) ||
    isOmniNoiseInference(text) ||
    isOmniQuestionnaireList(text) ||
    omniTimeAreaNumberPattern.test(text) ||
    hasUnnegatedMatch(text, omniNoCompanionshipPattern)
  );
}
function formatOmniCandidateFacts(
  profile: CandidateProfile,
  lang: Lang,
): Omit<ReturnType<typeof formatCandidateFacts>, "noise"> {
  const facts = formatCandidateFacts(profile, lang);
  return {
    species: facts.species,
    size: facts.size,
    ageStage: facts.ageStage,
    energy: facts.energy,
    independence: facts.independence,
    friendliness: facts.friendliness,
    grooming: facts.grooming,
    trainability: facts.trainability,
    specialNeeds: facts.specialNeeds,
  };
}
function pickKeys<T>(
  record: Record<string, T>,
  included: ReadonlySet<string>,
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => included.has(key)),
  );
}
function buildOmniAnswerSummary(answers: Answers, lang: Lang) {
  const summary = pickKeys(
    semanticAnswers(answers, lang),
    OMNI_INCLUDED_ANSWER_KEYS,
  );
  for (const [key, meanings] of Object.entries(OMNI_QUALITATIVE_MEANINGS)) {
    const value = answers[key];
    const replacement = value !== undefined ? meanings[value] : undefined;
    if (replacement && summary[key]) {
      summary[key] = {
        label: summary[key].label,
        meaning: tr([replacement[0], replacement[1]], lang),
      };
    }
  }
  return summary;
}
function sanitizePetAliasText(
  text: string,
  ownId: string,
  lang: Lang,
): string | null {
  const ownUpper = ownId.toUpperCase();
  const selfLabel = lang === "en" ? "this pet" : "這隻毛孩";
  let hasCrossAlias = false;
  const replaced = text.replace(anyAliasTokenGlobalPattern, (token) => {
    if (token.toUpperCase() !== ownUpper) {
      hasCrossAlias = true;
      return token;
    }
    return selfLabel;
  });
  if (hasCrossAlias) return null;
  const trimmed = replaced.trim();
  if (!trimmed || anyAliasTokenPattern.test(trimmed)) return null;
  return trimmed;
}
function normalizeProse(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}
function mergeUniqueLines(lines: readonly string[], max: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeProse(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
}
export function anonymousSummary(a: Answers) {
  return Object.fromEntries(
    lifestyleGroups
      .flatMap((g) => g.fields)
      .flatMap((f) => {
        const val = a[f.key];
        return val !== undefined &&
          /^\d$/.test(val) &&
          Number(val) < (f.values?.length ?? 2)
          ? [[f.key, Number(val)]]
          : [];
      }),
  );
}
export function semanticAnswers(a: Answers, lang: Lang = "zh-TW") {
  const entries: Record<string, { label: string; meaning: string }> = {};
  for (const field of lifestyleGroups.flatMap((g) => g.fields)) {
    const val = a[field.key];
    if (
      val === undefined ||
      !/^\d$/.test(val) ||
      Number(val) >= (field.values?.length ?? 2)
    ) {
      continue;
    }
    const index = Number(val);
    const meaning = field.values
      ? tr(field.values[index], lang)
      : index === 1
        ? tr(["是", "Yes"], lang)
        : tr(["否", "No"], lang);
    entries[field.key] = {
      label: tr(field.label, lang),
      meaning,
    };
  }
  return entries;
}
export interface AiProvider {
  explain: (payload: string) => Promise<unknown>;
  readonly mode?: "omni";
}
export async function explainMatches(
  answers: Answers,
  rankings: Ranked,
  lang: Lang,
  provider?: AiProvider,
  profiles: readonly CandidateProfile[] = [],
  options?: { maxAttempts?: number },
) {
  const candidates = rankings.slice(0, 10);
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const fallback = {
    provider: "rules",
    rankings: candidates.slice(0, 5),
    speciesAdvice: buildPersonalizedSpeciesAdvice(
      answers,
      candidates,
      profiles,
      lang,
    ),
    overallSummary: buildPersonalizedSummary(
      answers,
      candidates,
      profiles,
      lang,
    ),
  };
  if (!provider || !candidates.length) return fallback;
  const maxAttempts =
    options?.maxAttempts === undefined
      ? 2
      : Math.max(1, Math.min(2, Math.floor(options.maxAttempts)));
  if (provider.mode === "omni") {
    const topCount = Math.min(5, candidates.length);
    const expectedIds = Array.from(
      { length: topCount },
      (_, idx) => `P${idx + 1}`,
    );
    const compactCandidates = candidates.slice(0, topCount).map((c, idx) => {
      const profile = profileById.get(c.petId);
      const entry: {
        id: string;
        score: number;
        hard: boolean;
        cautions: string[];
        facts?: ReturnType<typeof formatOmniCandidateFacts>;
      } = {
        id: `P${idx + 1}`,
        score: c.fitScore,
        hard: c.hard,
        cautions: c.cautions.filter(
          (msg) => !omniCautionExcludePattern.test(msg),
        ),
      };
      if (profile) {
        entry.facts = formatOmniCandidateFacts(profile, lang);
      }
      return entry;
    });
    const severeAllergy = answers.allergy === "2";
    const rulesNote =
      lang === "en"
        ? " (Summarized from your questionnaire.)"
        : "（依問卷整理）";
    const severeAllergySummaryPrefix =
      lang === "en"
        ? "Scores reflect lifestyle compatibility only, not allergy safety; consult a doctor first before adopting. "
        : "分數僅生活條件相容，不代表過敏安全，領養前請優先詢問醫師。";
    const severeAllergySpeciesPrefix =
      lang === "en"
        ? "Scores reflect lifestyle compatibility only, not allergy safety; consult a doctor first, and do not choose or recommend any species based on allergies. "
        : "分數僅生活條件相容，不代表過敏安全，請優先詢問醫師，禁止以過敏推薦任一物種。";
    const severeAllergySummarySuffix =
      lang === "en"
        ? "Observe each pet's comfort and interaction during your visit; shelter staff make the final adoption decision."
        : "建議見面時觀察毛孩互動與適應反應，最終領養結果由收容所人員裁定。";
    const severeAllergySpeciesSuffix =
      lang === "en"
        ? "Compare individual routines and care needs during your visit rather than choosing by species alone."
        : "請依實際相處與照護安排評估，勿僅憑物種決定。";
    const omniFallback = severeAllergy
      ? {
          ...fallback,
          overallSummary: `${severeAllergySummaryPrefix}${severeAllergySummarySuffix}`,
          speciesAdvice: `${severeAllergySpeciesPrefix}${severeAllergySpeciesSuffix}`,
        }
      : fallback;
    const baseOmniPayload = {
      language: lang,
      outputIds: expectedIds,
      answers: pickKeys(anonymousSummary(answers), OMNI_INCLUDED_ANSWER_KEYS),
      answerSummary: buildOmniAnswerSummary(answers, lang),
      candidates: compactCandidates,
    };
    let lastValidationIssue = "";
    for (let i = 0; i < maxAttempts; i++) {
      const omniPayload =
        i === 0
          ? JSON.stringify(baseOmniPayload)
          : JSON.stringify({
              ...baseOmniPayload,
              retryCorrection: `Retry attempt ${i + 1}: previous output failed validation (${lastValidationIssue || "invalid_format"}). Return ONLY valid JSON matching the schema with outputIds ${expectedIds.join(",")} in exact order, distinct natural reason linking one concrete trait to daily life or a trade-off (no numeric values like 3/5 or questionnaire lists), distinct past-habit question tip (${lang === "en" ? "ending with ?" : "以？結尾"}) with zero time numbers, concise overallSummary and speciesAdvice with concrete visit observation tips (no generalizing cats/dogs or questionnaire lists, human shelter staff make the final adoption decision), no P-number alias codes, no allergy/hypoallergenic/medical claims, no quietness/noise/volume/tolerance claims, no adopter age/shedding/quiet-home speculation, keep cats strictly indoor, and never write 人獸收容所.`,
            });
      try {
        const parsed = omniShape.parse(await provider.explain(omniPayload));
        if (parsed.pets.length !== expectedIds.length) {
          lastValidationIssue = "pet_count_mismatch";
          continue;
        }
        const seenIds = new Set<string>();
        let validOrder = true;
        for (let idx = 0; idx < expectedIds.length; idx++) {
          const id = parsed.pets[idx].id;
          if (id !== expectedIds[idx] || seenIds.has(id)) {
            validOrder = false;
            break;
          }
          seenIds.add(id);
        }
        if (!validOrder) {
          lastValidationIssue = "pet_id_order_or_duplicate";
          continue;
        }
        const sanitizedPets: { reason: string; tip: string }[] = [];
        let petFailedReason = "";
        for (let idx = 0; idx < expectedIds.length; idx++) {
          const rawPet = parsed.pets[idx];
          const reason = sanitizePetAliasText(
            rawPet.reason,
            expectedIds[idx],
            lang,
          );
          const tip = sanitizePetAliasText(rawPet.tip, expectedIds[idx], lang);
          if (!reason || !tip) {
            petFailedReason = "cross_pet_or_blank_alias_in_pet";
            break;
          }
          sanitizedPets.push({ reason, tip });
        }
        if (petFailedReason) {
          lastValidationIssue = petFailedReason;
          continue;
        }
        if (sanitizedPets.length >= 2) {
          const uniqueReasons = new Set(
            sanitizedPets.map((p) => normalizeProse(p.reason)),
          );
          const uniqueTips = new Set(
            sanitizedPets.map((p) => normalizeProse(p.tip)),
          );
          if (uniqueReasons.size === 1 || uniqueTips.size === 1) {
            lastValidationIssue = "duplicate_pet_text";
            continue;
          }
        }
        let keptAiCount = 0;
        const usedReasons = new Set<string>();
        const usedReasonTails = new Set<string>();
        const usedTips = new Set<string>();
        const filteredPets: {
          reason: string | null;
          aiTip: string | null;
          localTip: string | null;
        }[] = sanitizedPets.map((aiPet, idx) => {
          const profile = profileById.get(candidates[idx].petId);
          const isCat = profile?.species === "CAT";
          const reasonKey = normalizeProse(aiPet.reason);
          const reasonTail = trailingZhClause(aiPet.reason);
          const reason =
            !usedReasons.has(reasonKey) &&
            !(reasonTail && usedReasonTails.has(reasonTail)) &&
            !isOmniFieldBlocked(aiPet.reason, { isCat }) &&
            !isUnsupportedOmniReason(aiPet.reason) &&
            !(isCat && omniCatWalkPattern.test(aiPet.reason))
              ? aiPet.reason
              : null;
          const tipKey = normalizeProse(aiPet.tip);
          const tipValid =
            !usedTips.has(tipKey) &&
            !isUnreliableTipText(aiPet.tip, { isCat }) &&
            !isOmniFieldBlocked(aiPet.tip, { isCat }) &&
            !(isCat && omniCatWalkPattern.test(aiPet.tip));
          if (reason) {
            usedReasons.add(reasonKey);
            if (reasonTail) usedReasonTails.add(reasonTail);
            keptAiCount++;
          }
          if (tipValid) {
            usedTips.add(tipKey);
            keptAiCount++;
          }
          return {
            reason,
            aiTip: tipValid ? aiPet.tip : null,
            localTip: null,
          };
        });
        for (let idx = 0; idx < filteredPets.length; idx++) {
          if (!filteredPets[idx].aiTip) {
            filteredPets[idx].localTip = buildLocalTraitTip(
              profileById.get(candidates[idx].petId),
              lang,
              usedTips,
            );
          }
        }
        const overallHasAlias = anyAliasTokenPattern.test(
          parsed.overallSummary,
        );
        const overallBlocked = isOmniFieldBlocked(parsed.overallSummary);
        const keepOverallSummary =
          !severeAllergy && !overallHasAlias && !overallBlocked;
        const overallSummary = severeAllergy
          ? omniFallback.overallSummary
          : keepOverallSummary
            ? parsed.overallSummary
            : overallHasAlias && !overallBlocked
              ? `${fallback.overallSummary}${rulesNote}`
              : `${severeAllergySummarySuffix}${rulesNote}`;
        if (keepOverallSummary) keptAiCount++;
        const speciesHasAlias = anyAliasTokenPattern.test(parsed.speciesAdvice);
        const speciesBlocked =
          isOmniFieldBlocked(parsed.speciesAdvice) ||
          omniSpeciesGeneralizationPattern.test(parsed.speciesAdvice);
        const keepSpeciesAdvice =
          !severeAllergy && !speciesHasAlias && !speciesBlocked;
        const speciesAdvice = severeAllergy
          ? omniFallback.speciesAdvice
          : keepSpeciesAdvice
            ? parsed.speciesAdvice
            : speciesHasAlias && !speciesBlocked
              ? `${fallback.speciesAdvice}${rulesNote}`
              : `${severeAllergySpeciesSuffix}${rulesNote}`;
        if (keepSpeciesAdvice) keptAiCount++;
        if (keptAiCount === 0) {
          lastValidationIssue = "all_ai_text_filtered";
          continue;
        }
        const mergedRankings = candidates.slice(0, topCount).map((c, idx) => {
          const aiPet = filteredPets[idx];
          return {
            petId: c.petId,
            fitScore: c.fitScore,
            hard: c.hard,
            reasons: mergeUniqueLines(
              aiPet.reason
                ? [...c.reasons.slice(0, 1), aiPet.reason, ...c.reasons.slice(1)]
                : [...c.reasons],
              4,
            ),
            cautions: [...c.cautions],
            firstWeekTips: mergeUniqueLines(
              aiPet.aiTip
                ? [
                    ...c.firstWeekTips.slice(0, 1),
                    aiPet.aiTip,
                    ...c.firstWeekTips.slice(1),
                  ]
                : aiPet.localTip
                  ? [aiPet.localTip, ...c.firstWeekTips]
                  : [...c.firstWeekTips],
              4,
            ),
          };
        });
        return {
          provider: "llm",
          rankings: mergedRankings,
          speciesAdvice,
          overallSummary,
        };
      } catch (err) {
        if (err instanceof IaiProviderError && !err.retryable) break;
        lastValidationIssue =
          err instanceof IaiProviderError
            ? err.category
            : "schema_validation_failed";
        /* Retry once on format or validation failure before returning rules fallback. */
      }
    }
    return omniFallback;
  }
  const enrichedCandidates = candidates.map((c) => {
    const profile = profileById.get(c.petId);
    return profile
      ? { ...c, facts: formatCandidateFacts(profile, lang) }
      : c;
  });
  const payload = JSON.stringify({
    language: lang,
    answers: anonymousSummary(answers),
    answerSummary: semanticAnswers(answers, lang),
    candidates: enrichedCandidates,
  });
  for (let i = 0; i < maxAttempts; i++)
    try {
      const result = shape.parse(await provider.explain(payload));
      const byId = new Map<string, (typeof result.rankings)[number]>();
      let hasDuplicate = false;
      for (const item of result.rankings) {
        if (byId.has(item.petId)) {
          hasDuplicate = true;
          break;
        }
        byId.set(item.petId, item);
      }
      if (
        hasDuplicate ||
        result.rankings.length !== candidates.length ||
        byId.size !== candidates.length ||
        candidates.some((c) => !byId.has(c.petId))
      )
        continue;
      const sorted = candidates
        .map((c) => {
          const item = byId.get(c.petId)!;
          return {
            ...item,
            hard: c.hard,
            fitScore: Math.min(
              c.hard ? c.fitScore : 100,
              c.fitScore + 10,
              Math.max(c.fitScore - 10, item.fitScore),
            ),
            cautions: [...new Set([...c.cautions, ...item.cautions])].slice(
              0,
              4,
            ),
          };
        })
        .sort(
          (a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId),
        );
      return { ...result, provider: "llm", rankings: sorted.slice(0, 5) };
    } catch (err) {
      if (err instanceof IaiProviderError && !err.retryable) break;
      /* Retry once before returning deterministic explanations. */
    }
  return fallback;
}
function createOpenAiCompatibleProvider(
  endpoint: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
): AiProvider {
  return {
    async explain(payload) {
      const r = await fetch(endpoint, {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + apiKey,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: payload },
          ],
          response_format: { type: "json_object" },
        }),
      });
      if (!r.ok) throw Error("Provider unavailable");
      const body = await r.json();
      return JSON.parse(body.choices[0].message.content);
    },
  };
}
export function configuredProvider(
  systemPrompt = matchPrompt,
): AiProvider | undefined {
  const { AI_PROVIDER, AI_ENDPOINT, AI_API_KEY, AI_MODEL } = process.env;
  if (AI_PROVIDER !== "llm" || !AI_ENDPOINT || !AI_MODEL || !AI_API_KEY) return;
  return createOpenAiCompatibleProvider(
    AI_ENDPOINT,
    AI_API_KEY,
    AI_MODEL,
    systemPrompt,
  );
}
export interface SelectedMatchProvider {
  provider: AiProvider;
  model: string;
}
const IAI_PROD_RATE_MAX = 6;
const IAI_PROD_RATE_WINDOW_MS = 60_000;

export function detectMatchMode(
  env: Readonly<Record<string, string | undefined>> = process.env,
  userId?: string,
): "llm" | "rules" {
  if (isIaiMatchEnabled(env, userId)) return "llm";
  const { AI_PROVIDER, AI_ENDPOINT, AI_API_KEY, AI_MODEL } = env;
  if (AI_PROVIDER === "llm" && AI_ENDPOINT && AI_MODEL && AI_API_KEY) {
    return "llm";
  }
  return "rules";
}

export function configuredMatchProvider(
  env: Readonly<Record<string, string | undefined>> = process.env,
  userId?: string,
): SelectedMatchProvider | undefined {
  if (isIaiMatchEnabled(env, userId)) {
    if (env.NODE_ENV === "production") {
      if (
        !userId ||
        !allow(
          `iai-match:${userId}`,
          IAI_PROD_RATE_MAX,
          IAI_PROD_RATE_WINDOW_MS,
        )
      ) {
        return undefined;
      }
    }
    return {
      provider: createIaiProvider({ apiKey: env.IAI_API_KEY!.trim() }),
      model: IAI_MODEL,
    };
  }
  const { AI_PROVIDER, AI_ENDPOINT, AI_API_KEY, AI_MODEL } = env;
  if (AI_PROVIDER !== "llm" || !AI_ENDPOINT || !AI_MODEL || !AI_API_KEY) {
    return undefined;
  }
  return {
    provider: createOpenAiCompatibleProvider(
      AI_ENDPOINT,
      AI_API_KEY,
      AI_MODEL,
      matchPrompt,
    ),
    model: AI_MODEL,
  };
}
