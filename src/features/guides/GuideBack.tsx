"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function GuideBack({
  fallback,
  english,
}: {
  fallback: string;
  english: boolean;
}) {
  const router = useRouter();
  return (
    <Link
      className="guide-back"
      href={fallback}
      onNavigate={(event) => {
        const navigation = (
          window as Window & { navigation?: { canGoBack: boolean } }
        ).navigation;
        if (navigation?.canGoBack ?? window.history.length > 1) {
          event.preventDefault();
          router.back();
        }
      }}
    >
      <span aria-hidden="true">← </span>
      {english ? "Go back" : "返回上一頁"}
    </Link>
  );
}
