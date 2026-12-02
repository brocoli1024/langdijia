const symptoms = [
  /抽[搐筋]|痙攣|癲癇|呼吸(?:起來)?(?:變得|越來越|非常|特別|好像|有點|很|好)?(?:困難|吃力|費力|急促)|吸不到氣|喘不過來|呼吸不了|喘不過氣|喘不[上過]來|不能呼吸|無法呼吸|無法排尿|不能排尿|尿不出|排不出尿/,
  /血尿|尿血|尿.{0,3}(?:帶血|有血)|血便|便血|(?:糞便|便便|大便).{0,3}(?:帶血|有血)|大量(?:流血|出血)|(?:出血|流血)(?:量大|很多)|血流不止|流血不止/,
  /(?:持續|不停|連續|反覆|一直|不斷).{0,6}(?:嘔吐|吐|腹瀉|拉肚子|拉稀)|(?:嘔吐|腹瀉|拉肚子|拉稀|吐).{0,4}(?:不停|不止|好多次)/,
  /\b(?:seizures?|convulsions?|seizing|struggl\w* to breathe|(?:difficulty|trouble) breathing|(?:cannot|can't|unable to) breathe|(?:can't|cannot|unable to) (?:pee|urinate)|blood in (?:the |my (?:cat|dog)'s )?(?:urine|stool|poop)|bloody (?:urine|stool|diarrh\w*)|(?:heavy|excessive|severe) bleeding|bleeding (?:heavily|profusely))\b/i,
  /\b(?:persistent|repeated|continuous|severe|keeps?|nonstop|ongoing)\s+(?:vomit\w*|diarrh\w*|throwing up)|(?:vomit\w*|diarrh\w*).{0,12}(?:repeatedly|won't stop)\b/i,
];
const danger =
  "(?:巧克力|朱古力|洋蔥|葡萄(?:乾)?|藥物|藥品|藥丸|人用藥|止痛藥|成藥|藥片|藥|布洛芬|普拿疼|乙醯胺酚|對乙醯氨基酚|阿斯匹靈|阿司匹林|萘普生|ibuprofen|acetaminophen|paracetamol|aspirin|naproxen)";
const exposure =
  "(?:吞(?:下|了|食)?|誤(?:食|服|吃)|吃(?:到|下|了|過|光|掉)?|偷吃|舔(?:到|了|食|過))";
const toxic = [
  new RegExp(
    exposure +
      ".{0,16}" +
      danger +
      "|" +
      danger +
      ".{0,10}(?:被.{0,4})?" +
      exposure,
  ),
  /\b(?:ate|eats?|swallowed|ingested|licked|got into|consumed|chewed).{0,48}\b(?:chocolate|onions?|grapes?|raisins?|pills?|tablets?|medication|medicines?|drugs?|ibuprofen|acetaminophen|paracetamol|aspirin|naproxen)\b/i,
];
export function isRedFlag(input: string) {
  const text = input
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, "")
    .toLowerCase();
  return [...symptoms, ...toxic].some((pattern) => pattern.test(text));
}
