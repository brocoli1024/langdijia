"use client";
import { useAnimate } from "framer-motion/mini";
import { useEffect, useState, useSyncExternalStore } from "react";
import type labels from "../../../messages/promo.en.json";

function ChefScene({
  animated,
  stage = 1,
  title,
}: {
  animated: boolean;
  stage?: number;
  title: string;
}) {
  const [scope, animate] = useAnimate<SVGSVGElement>();
  useEffect(() => {
    if (!animated) return;
    const settings = { repeat: Infinity, duration: 4 };
    const handles = [
      animate(
        ".chef-knife",
        {
          transform: [
            "rotate(-19deg)",
            "rotate(7deg)",
            "rotate(-16deg)",
            "rotate(7deg)",
            "rotate(-12deg)",
            "rotate(7deg)",
            "rotate(0deg)",
            "rotate(0deg)",
          ],
        },
        { ...settings, times: [0, 0.22, 0.38, 0.51, 0.59, 0.67, 0.75, 1] },
      ),
      animate(
        ".chef-slices",
        {
          transform: [
            "translateY(0px)",
            "translateY(-12px)",
            "translateY(0px)",
          ],
        },
        { repeat: Infinity, duration: 1.15 },
      ),
      animate(
        ".chef-heart",
        { opacity: [0, 0, 1, 1, 0] },
        { ...settings, times: [0, 0.6, 0.75, 0.95, 1] },
      ),
    ];
    const node = scope.current;
    const observer = new IntersectionObserver((entries) => {
      for (const handle of handles) {
        if (entries[0].isIntersecting) handle.play();
        else handle.pause();
      }
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      handles.forEach((handle) => handle.stop());
    };
  }, [animated, animate, scope]);
  return (
    <svg
      ref={scope}
      className="chef-art"
      viewBox="0 0 560 300"
      role="img"
      aria-label={title}
    >
      <rect width="560" height="300" rx="18" fill="#f0d7a7" />
      <path
        d="M0 46h560M0 93h560M0 140h560M0 187h560M48 0v46m82-46v46m82-46v46m82-46v46m82-46v46m82-46v46M0 46v47m89-47v47m82-47v47m82-47v47m82-47v47m82-47v47m82-47v47"
        stroke="#e7c998"
        strokeWidth="2"
      />
      <path d="M38 44h114v94H38Z" fill="#895f42" />
      <path d="M44 50h102v82H44Z" fill="#c1d8bd" />
      <circle cx="119" cy="70" r="13" fill="#fff3c5" />
      <path d="M45 119q37-43 62-17 19-18 38-13v43H45Z" fill="#749574" />
      <path d="M94 50v82M44 88h102" stroke="#895f42" strokeWidth="4" />
      <path d="M427 72h101" stroke="#845c40" strokeWidth="5" />
      <g fill="#53795b">
        <path d="M438 70V50h17v20Zm29 0V36h18v34Zm33 0V46h17v24Z" />
      </g>
      <g
        stroke="#593f2d"
        strokeWidth="3.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M225 180q12-34 54-36 49 0 66 39l9 42-137 1Z" fill="#f8dfaa" />
        <path d="M244 163q30 19 65-2l23 63h-105Z" fill="#517a60" />
        <path d="M241 171q32 15 74-4" fill="none" stroke="#fbdfaa" />
        <path
          d="m224 115-4-47 32 17q21-8 55-1l33-19-4 48q8 38-29 51-34 17-67-5-17-10-16-44Z"
          fill="#ffe7b6"
        />
        <path
          d="m222 72 31 16q14 7 3 23-10 14-31 20l1-23Z"
          fill="#ba7549"
          stroke="none"
        />
        <path
          d="m336 70-26 16q-11 10-5 24 8 13 32 13l-3-11Z"
          fill="#545044"
          stroke="none"
        />
        <path
          d="m228 80 16 10-15 9m101-21-15 11 14 8"
          fill="#dcad92"
          stroke="none"
        />
        <path
          d="M245 126q6-8 13-3m42-2q8-5 15 3m-45 8 8 6 8-7Z"
          fill="#503c30"
        />
        <path
          d="M278 138q-2 9-10 7m10-7q3 8 11 6m-46-9-18-4m18 10-21 2m84-8 28-6m-26 13 22 1"
          fill="none"
        />
        <path
          d="m249 82-3-12q-21-8-11-22 6-9 17-8 3-20 20-21 16-1 24 12 23-7 31 8 7 12-7 24l-3 14Z"
          fill="#fffaf0"
        />
        <path
          d="m249 72 68-7m-49-19 4 15m22-19-2 17"
          stroke="#cdbf9d"
          fill="none"
        />
        <path d="M0 212h560v88H0Z" fill="#bd895c" />
        <path
          d="M0 222h560m-535 58q55-7 94 0m283-40q55-7 100-1"
          fill="none"
          stroke="#9f704b"
        />
        <path
          d="m155 246 30-35h165l48 35q5 8-7 9H160q-12-3-5-9Z"
          fill="#ead19a"
        />
        <g fill="#84a86b">
          <circle cx="174" cy="225" r="12" />
          <circle cx="163" cy="225" r="10" />
          <circle cx="169" cy="216" r="12" />
          <circle cx="181" cy="215" r="9" />
        </g>
        <path d="m318 223 53-13 3 11-51 8Z" fill="#d88b4f" />
        <path d="m371 215 10-8m-9 10 14 1" stroke="#5e824e" />
        <g
          className="chef-knife"
          style={{
            transformOrigin: "230px 193px",
            transform: stage === 0 ? "rotate(-20deg)" : undefined,
          }}
        >
          <path d="m210 190 48 11-2 9-50-10Z" fill="#865738" />
          <path d="m255 201 48 7q8 1 4 10-4 8-17 7l-38-11Z" fill="#c6d4c3" />
          <path
            d="M221 176q-16 1-25 16-5 12 10 16l20-3 6-12-8-4Z"
            fill="#f4dbac"
          />
        </g>
        <path d="M325 178q15-4 24 8l8 17q-4 8-16 4l-16-10Z" fill="#f1d2a0" />
        <g className="chef-slices" fill="#8ba75e">
          <ellipse cx="282" cy="234" rx="8" ry="4" />
          <ellipse cx="300" cy="236" rx="7" ry="4" />
        </g>
        <path d="M60 241h68q-4 32-34 33t-34-33Z" fill="#678e77" />
        <path d="M62 240q33-6 63 0" fill="#84a86b" />
        <path
          className="chef-heart"
          d="M401 179q-18-16-27-1-6 12 27 32 32-23 24-34-10-13-24 3Z"
          fill="#c76238"
          stroke="none"
          opacity={stage === 2 ? 1 : 0}
        />
      </g>
    </svg>
  );
}
function observeMotion(update: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
export function CatChefAnimation({ m }: { m: typeof labels }) {
  const reduced = useSyncExternalStore(
    observeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  const [paused, setPaused] = useState(false);
  return (
    <>
      {reduced ? (
        <div className="chef-stills" role="group" aria-label={m.still}>
          {m.frames.map((frame, i) => (
            <figure key={frame}>
              <ChefScene animated={false} stage={i} title={frame} />
              <figcaption>{frame}</figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <>
          <ChefScene animated={!paused} title={m.scene} />
          <button
            className="chef-pause"
            type="button"
            onClick={() => setPaused(!paused)}
          >
            {paused ? m.resume : m.pause}
          </button>
        </>
      )}
    </>
  );
}
