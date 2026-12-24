"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function RerunMatchButton({
  matchId,
  en,
}: {
  matchId: string;
  en: boolean;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const t = (zh: string, english: string) => (en ? english : zh);

  async function rerun() {
    if (inFlight.current || busy) return;
    inFlight.current = true;
    setBusy(true);
    setNeedsLogin(false);
    setNotice(t("正在以這組答案重新配對…", "Rerunning match with these answers…"));
    let navigating = false;
    try {
      const response = await fetch("/api/match/rerun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId }),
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
    } catch {
      setNotice(
        t(
          "暫時無法重新配對，請稍後再試。",
          "Unable to rerun matching right now. Please try again shortly.",
        ),
      );
    } finally {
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
        {busy
          ? t("重新配對中…", "Rerunning…")
          : t("重新配對", "Rerun match")}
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
