"use client";
import { display } from "@/lib/display";
import Link from "next/link";
import { useState } from "react";
import { isRedFlag } from "@/lib/aftercare/redflags";
import type { CareResponse } from "@/lib/aftercare/grounded";
import { askCare } from "./actions";
import { requestHelp } from "@/features/followups/help-actions";
import { CareAnswer } from "./CareAnswer";

type PetChoice = { id: string; name: string };
export function AskForm({
  en,
  species,
  helpHref,
  choices,
}: {
  en: boolean;
  species?: string;
  helpHref: string;
  choices: PetChoice[];
}) {
  const [q, setQ] = useState(""),
    [result, setResult] = useState<CareResponse | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const emergency = isRedFlag(q);
  const shown = emergency ? { kind: "redflag" as const } : result;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      setResult(await askCare(q, species));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form onSubmit={submit} className="care-form">
        <label>
          {en
            ? "What would you like to ask about everyday care?"
            : "想問哪一件日常照護的事？"}
          <textarea
            name="question"
            required
            rows={3}
            maxLength={600}
            value={q}
            disabled={busy}
            onChange={(e) => {
              setQ(e.target.value);
              setResult(null);
              setError(false);
            }}
            placeholder={
              en
                ? "For example, how can I introduce a litter tray?"
                : "例如：貓砂盆該放在哪裡？"
            }
          />
        </label>
        <button disabled={busy}>
          {busy
            ? en
              ? "Looking up…"
              : "查詢中…"
            : en
              ? "Find an answer"
              : "查詢答案"}
        </button>
      </form>
      <div aria-live="polite">
        {shown && <CareAnswer result={shown} en={en} />}
      </div>
      {error && !emergency && (
        <p role="alert">
          {en
            ? "Could not look up this question. Try again."
            : "未能查詢，請再試一次。"}
        </p>
      )}
      {shown?.kind === "uncertain" &&
        (choices.length ? (
          <form action={requestHelp} className="care-form">
            <input type="hidden" name="message" value={q} />
            {choices.length === 1 ? (
              <input type="hidden" name="applicationId" value={choices[0].id} />
            ) : (
              <label>
                {en ? "Choose your pet" : "選擇毛孩"}
                <select name="applicationId">
                  {choices.map((p) => (
                    <option value={p.id} key={p.id}>
                      {display(p.name, en)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p>
              {en
                ? "Sending shares this question with the pet’s original shelter."
                : "送出後，這則問題會分享給毛孩的原收容所。"}
            </p>
            <button>{en ? "Ask the shelter for help" : "向收容所求助"}</button>
          </form>
        ) : (
          <Link className="primary" href={helpHref}>
            {en ? "Ask the shelter for help" : "向收容所求助"}
          </Link>
        ))}
    </>
  );
}
