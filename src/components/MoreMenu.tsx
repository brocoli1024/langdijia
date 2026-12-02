"use client";
import { usePathname } from "next/navigation";
export function MoreMenu({ children }: { children: React.ReactNode }) {
  return (
    <details
      key={usePathname()}
      className="more-nav"
      onClick={(e) => {
        if ((e.target as Element).closest("a")) e.currentTarget.open = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.open = false;
      }}
    >
      {children}
    </details>
  );
}
