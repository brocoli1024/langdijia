"use client";
import { useLocale } from "next-intl";
import { useState } from "react";
import { evidence } from "@/app/play/actions";
export function SharePet({ petId }: { petId: string }) {
  const en = useLocale() === "en";
  const [msg, set] = useState<"shared" | "copied" | "failed" | null>(null);
  return (
    <button
      onClick={async () => {
        try {
          const native = typeof navigator.share === "function";
          if (native)
            await navigator.share({
              url: location.href,
              title: document.title,
            });
          else await navigator.clipboard.writeText(location.href);
          await evidence("share_pet", petId);
          set(native ? "shared" : "copied");
        } catch {
          set("failed");
        }
      }}
    >
      {msg
        ? (en
            ? {
                shared: "Shared",
                copied: "Link copied",
                failed: "Could not share",
              }
            : { shared: "已分享", copied: "已複製連結", failed: "分享未完成" })[
            msg
          ]
        : en
          ? "Share pet profile"
          : "分享毛孩"}
    </button>
  );
}
export default SharePet;
