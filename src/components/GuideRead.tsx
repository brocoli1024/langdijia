"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { evidence } from "@/app/play/actions";
export function GuideRead({
  slug,
  english,
  signedIn,
  claimed,
}: {
  slug: string;
  english: boolean;
  signedIn: boolean;
  claimed: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(0),
    [status, setStatus] = useState("reading"),
    [attempt, setAttempt] = useState(0);
  const t = (zh: string, en: string) => (english ? en : zh);
  useEffect(() => {
    if (!signedIn || claimed) return;
    let active = true,
      reached = false,
      timer: ReturnType<typeof setInterval>;
    const fail = () => {
      if (active) setStatus("error");
    };
    void evidence("read_start", slug)
      .then((ok) => {
        if (!active) return;
        if (!ok) return fail();
        const start = performance.now();
        timer = setInterval(() => {
          const elapsed = Math.floor((performance.now() - start) / 1000);
          setSeconds(Math.min(20, elapsed));
          if (
            ref.current &&
            ref.current.getBoundingClientRect().top < window.innerHeight
          )
            reached = true;
          if (elapsed < 20 || !reached) return;
          clearInterval(timer);
          setStatus("saving");
          void evidence("read_guide", slug)
            .then((saved) => {
              if (active) setStatus(saved ? "done" : "error");
            })
            .catch(fail);
        }, 250);
      })
      .catch(fail);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [slug, signedIn, claimed, attempt]);
  const label = t("閱讀任務", "Reading task");
  return (
    <div ref={ref} className="task-feedback">
      <strong>{label}</strong>
      {!signedIn ? (
        <p>
          <Link
            href={"/auth/login?next=" + encodeURIComponent("/guides/" + slug)}
          >
            {t("登入後閱讀，累積應援積分", "Sign in to earn support points")}
          </Link>
        </p>
      ) : claimed ? (
        <p>
          {t("這篇指南已領過積分", "Points already claimed for this guide")}
        </p>
      ) : (
        <>
          {status === "reading" && (
            <>
              <p>
                {t(
                  "閱讀滿 20 秒並到達文章結尾",
                  "Read for 20 seconds and reach the end",
                )}{" "}
                · {seconds} / 20
              </p>
              <progress aria-label={label} max={20} value={seconds} />
            </>
          )}
          <div role="status">
            {status === "saving" ? (
              t("正在儲存…", "Saving…")
            ) : status === "done" ? (
              <Link
                className="primary"
                href={"/play?guide=" + encodeURIComponent(slug) + "#read_guide"}
              >
                {t("已完成，可領取積分", "Completed · Claim points")}
              </Link>
            ) : status === "error" ? (
              <>
                {t("未能記錄閱讀進度。", "Could not save progress.")}{" "}
                <button
                  onClick={() => {
                    setSeconds(0);
                    setStatus("reading");
                    setAttempt(attempt + 1);
                  }}
                >
                  {t("重新計時", "Restart timer")}
                </button>
              </>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
export default GuideRead;
