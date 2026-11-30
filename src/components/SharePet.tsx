"use client";
import { useState } from "react";
import { evidence } from "@/app/play/actions";
export function SharePet({ petId }: { petId: string }) {
  const [msg, set] = useState("");
  return (
    <button
      onClick={async () => {
        try {
          if (navigator.share)
            await navigator.share({
              url: location.href,
              title: document.title,
            });
          else await navigator.clipboard.writeText(location.href);
          await evidence("share_pet", petId);
          set("已分享");
        } catch {
          set("分享未完成");
        }
      }}
    >
      {msg || "分享毛孩"}
    </button>
  );
}
export default SharePet;
