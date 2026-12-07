"use client";
import { useLocale } from "next-intl";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const en = useLocale() === "en";
  return (
    <section className="pm-panel">
      <h1>{en ? "This page could not load" : "暫時無法載入頁面"}</h1>
      <p>
        {en
          ? "If you just submitted a form, check its status before submitting again."
          : "如果剛才已送出表單，請先確認進度，避免重複送出。"}
      </p>
      <button className="primary" onClick={reset}>
        {en ? "Try again" : "重新載入"}
      </button>
    </section>
  );
}
