"use client";
import { useEffect } from "react";
import { evidence } from "@/app/play/actions";
export function GuideRead({ slug }: { slug: string }) {
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setInterval>;
    void evidence("read_start", slug).then(() => {
      if (!active) return;
      const began = Date.now();
      timer = setInterval(() => {
        if (
          Date.now() - began >= 20500 &&
          window.scrollY + window.innerHeight >=
            document.documentElement.scrollHeight - 80
        ) {
          clearInterval(timer);
          void evidence("read_guide", slug);
        }
      }, 1000);
    });
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [slug]);
  return null;
}
export default GuideRead;
