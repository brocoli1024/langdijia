"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MATCH_CLIENT_TIMEOUT_MS } from "@/lib/matching/sources";

export function RerunMatchButton({
  matchId,
  en,
  matchMode = "rules",
}: {
  matchId: string;
  en: boolean;
  matchMode?: "llm" | "rules";
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const t = (zh: string, english: string) => (en ? english : zh);

  const waitLabel =
    matchMode === "llm"
      ? t("AI 配對中…", "AI matching…")
      : t("規則配對中…", "Rules matching…");

  async function rerun() {
    if (inFlight.current || busy) return;
    inFlight.current = true;
    setBusy(true);
    setNeedsLogin(false);
    setNotice(
      matchMode === "llm"
        ? t(
            "AI 配對中…（評分與說明最長約 1–2 分鐘，請勿重複點擊）",
            "AI matching in progress… (scoring and notes may take up to 1–2 minutes; please do not click again)",
          )
        : t(
            "規則配對中…（正在重新排序，請勿重複點擊）",
            "Rules-based matching in progress… (please do not click again)",
          ),
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MATCH_CLIENT_TIMEOUT_MS);
    let navigating = false;
    try {
      const response = await fetch("/api/match/rerun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId }),
        signal: controller.signal,
      });
      if (response.status === 401) {
        setNeedsLogin(true);
        setNotice(
          t(
            "登入已逾時。請在新分頁登入後再按「重新配對」。",
            "Your session expired. Sign in in a new tab, then try rerunning again.",
          ),
        );
        return;
      }
      if (response.status === 404) {
        setNotice(
          t(
            "找不到這筆配對紀錄或無權限重跑。",
            "This match record could not be found or is unavailable.",
          ),
        );
        return;
      }
      if (response.status === 422) {
        setNotice(
          t(
            "這組舊答案有必填題尚未完成，請改按「修改答案」補齊後再配對。",
            "Some required questions are incomplete in this record. Choose Edit answers to complete them.",
          ),
        );
        return;
      }
      if (!response.ok) {
        throw new Error("Rerun unavailable");
      }
      const data = (await response.json()) as { id?: string };
      if (!data.id) throw new Error("Missing result id");
      navigating = true;
      setNotice(
        t(
          "已自動保存新配對結果，正在開啟結果頁…",
          "New match saved automatically. Opening results…",
        ),
      );
      router.push("/match/result/" + encodeURIComponent(data.id) + "?saved=1");
    } catch (err) {
      const timedOut =
        err instanceof Error &&
        (err.name === "AbortError" || err.name === "TimeoutError");
      setNotice(
        timedOut
          ? t(
              "配對等待逾時，原答案仍已保留。請稍後再按一次「重新配對」。",
              "Matching timed out. Your answers are preserved; please try rerunning again.",
            )
          : t(
              "暫時無法重新配對，原答案仍已保留。請稍後再試。",
              "Unable to rerun matching right now. Your answers are preserved; please try again shortly.",
            ),
      );
    } finally {
      clearTimeout(timer);
      if (!navigating) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <div className="rerun-match-wrap">
      <button
        type="button"
        className="match-action-btn match-rerun-btn"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void rerun()}
      >
        {busy ? waitLabel : t("重新配對", "Rerun match")}
      </button>
      {notice && (
        <p className="rerun-match-status" role="status" aria-live="polite">
          {notice}{" "}
          {needsLogin && (
            <a href="/auth/login" target="_blank" rel="noopener noreferrer">
              {t("開啟登入頁", "Open sign-in page")}
            </a>
          )}
        </p>
      )}
    </div>
  );
}
