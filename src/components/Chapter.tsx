"use client";
import { usePathname } from "next/navigation";
const groups = [
  ["discover pets match adopt adoption-preferences", "相遇", "Meet", "#c2dafa"],
  ["donate funds volunteer", "一起支持", "Support", "#ffd19d"],
  ["play", "一起玩", "Play", "#e0d2ff"],
  ["guides aftercare stories promo about", "生活故事", "Stories", "#ffe299"],
  ["me auth", "我的浪抵家", "My space", "#cbe5ba"],
  ["admin shelter", "管理工作區", "Workspace", "#c7ded9"],
  ["privacy terms", "網站資訊", "Information", "#ebe3cf"],
];
export function Chapter({ english }: { english: boolean }) {
  const path = usePathname().split("/")[1];
  const group = groups.find(([routes]) => routes.split(" ").includes(path));
  if (!group) return null;
  const [, zh, en, color] = group;
  return (
    <div
      key={path}
      data-section={en}
      className="chapter"
      style={{ backgroundColor: color }}
    >
      <div className="container">
        <span>LANG DI JIA　 /　{english ? en : zh}</span>
        <span className="chapter-art" aria-hidden="true" />
      </div>
    </div>
  );
}
