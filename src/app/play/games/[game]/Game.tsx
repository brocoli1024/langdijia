"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { deck, food, type Move } from "@/lib/points";
import { startGame, finishGame, abandonGame } from "../../actions";
import type { PlayLabels } from "@/features/play/labels";
import { useRouter } from "next/navigation";
// Pair each pet silhouette with a coat or breed cue, in the order of m.faces.
const memoryFaces = [
  "🐈🍊",
  "🐕⚫",
  "🐈🐯",
  "🐕🦊",
  "🐈🐄",
  "🐕⚪",
  "🐈🧶",
  "🐕🎨",
];

export function Game({
  game,
  petId,
  m,
}: {
  game: string;
  petId: string;
  m: PlayLabels;
}) {
  const [session, setSession] = useState<{
      id: string;
      seed: string;
      started: number;
    } | null>(null),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false),
    [lane, setLane] = useState(1),
    [tick, setTick] = useState(0),
    [end, setEnd] = useState(60),
    [caught, setCaught] = useState(0),
    [first, setFirst] = useState<number | null>(null),
    [second, setSecond] = useState<number | null>(null),
    [done, setDone] = useState<number[]>([]);
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const queued = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const events = useRef<Move[]>([]),
    began = useRef(0),
    settled = useRef(false),
    laneRef = useRef(1);
  const isCatch = game === "catch",
    cards =
      session && !isCatch ? deck(session.seed, Number(game.split("-")[1])) : [];
  async function finish(s: NonNullable<typeof session>) {
    if (settled.current) return;
    settled.current = true;
    try {
      const reward = await finishGame(s.id, petId, events.current);
      setResult(m.result.replace("{n}", String(reward)));
    } catch {
      setResult(m.endError);
    }
  }
  function record(v: number) {
    const at = Date.now() - began.current;
    const last = events.current.at(-1);
    if (last && at - last.at < 80) return false;
    events.current.push({ at, v });
    return true;
  }
  function move(n: number) {
    if (settled.current || laneRef.current === n) return;
    laneRef.current = n;
    clearTimeout(queued.current);
    const commit = () => {
      if (settled.current) return;
      record(n);
      setLane(n);
    };
    const last = events.current.at(-1);
    const delay = last ? last.at + 80 - (Date.now() - began.current) : 0;
    if (delay > 0) queued.current = setTimeout(commit, delay);
    else commit();
  }
  async function exitGame() {
    if (!session || settled.current) return;
    settled.current = true;
    setLeaving(true);
    try {
      await abandonGame(session.id);
      router.replace("/play?petId=" + encodeURIComponent(petId));
    } catch {
      setResult(m.exitError);
    }
  }
  useEffect(() => {
    if (!session || !isCatch || result || leaving) return;
    let last = 0,
      remaining = 60,
      position = 0,
      scoringLane = 1;
    const timer = setInterval(() => {
      const sec = Math.floor((Date.now() - began.current) / 1000);
      while (last < sec && last < remaining) {
        const drop = food(session.seed, last);
        while (
          position < events.current.length &&
          events.current[position].at <= (last + 1) * 1000
        )
          scoringLane = events.current[position++].v;
        if (drop.lane === scoringLane) {
          if (drop.bad) {
            remaining -= 2;
            setEnd(remaining);
          } else setCaught((n) => n + 10);
        }
        last++;
      }
      setTick(last);
      if (last >= remaining) {
        clearInterval(timer);
        void finish(session);
      }
    }, 100);
    function key(e: KeyboardEvent) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        move(
          Math.max(
            0,
            Math.min(2, laneRef.current + (e.key === "ArrowLeft" ? -1 : 1)),
          ),
        );
      }
    }
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(timer);
      clearTimeout(queued.current);
      window.removeEventListener("keydown", key);
    }; // fixed session callbacks use refs for live event state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, isCatch, result, leaving]);
  async function flip(i: number) {
    if (
      !session ||
      done.includes(i) ||
      i === first ||
      second !== null ||
      !record(i)
    )
      return;
    if (first === null) {
      setFirst(i);
      return;
    }
    setSecond(i);
    if (cards[first] === cards[i]) {
      const next = [...done, first, i];
      setDone(next);
      if (next.length === cards.length) await finish(session);
    }
    setTimeout(() => {
      setFirst(null);
      setSecond(null);
    }, 450);
  }
  if (result)
    return (
      <div>
        <p role="status">{result}</p>
        <Link href={"/play?petId=" + petId}>{m.return}</Link>
      </div>
    );
  if (!session)
    return (
      <div>
        <p>{isCatch ? m.catchRules : m.memoryRules}</p>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const s = await startGame(game);
              began.current = Date.now();
              setSession(s);
            } catch {
              setResult(m.startError);
            }
          }}
        >
          {m.start}
        </button>
      </div>
    );
  const exitControls = (
    <div className="pm-game-exit">
      <button type="button" disabled={leaving} onClick={exitGame}>
        {m.exitGame}
      </button>
      <small>{m.exitHint}</small>
    </div>
  );
  if (!isCatch)
    return (
      <>
        <p role="status">
          {m.pairs} {done.length / 2} / {cards.length / 2}
        </p>
        <div className="pm-memory" data-cards={cards.length}>
          {cards.map((v, i) => {
            const matched = done.includes(i);
            const visible = matched || first === i || second === i;
            const position = m.position + " " + (i + 1);
            return (
              <button
                type="button"
                key={i}
                aria-label={visible ? position + " · " + m.faces[v] : position}
                data-revealed={visible}
                disabled={matched || leaving}
                onClick={() => void flip(i)}
              >
                <span aria-hidden="true">
                  {visible ? memoryFaces[v] : "🐾"}
                </span>
              </button>
            );
          })}
        </div>
        {exitControls}
      </>
    );
  const f = food(session.seed, tick);
  return (
    <div>
      <p>
        {m.remain} {Math.max(0, end - tick)} {m.seconds} · {caught} {m.points}
      </p>
      <div className="pm-lanes">
        {[0, 1, 2].map((i) => (
          <button
            key={i}
            type="button"
            aria-label={m.move + " " + m.lanes[i]}
            aria-pressed={lane === i}
            onClick={() => move(i)}
          />
        ))}
        <div className="pm-drop" style={{ left: (f.lane * 100) / 3 + "%" }}>
          <span
            key={tick}
            role="img"
            aria-label={f.bad ? m.foods[tick % 3] : m.kibble}
          >
            {f.bad ? ["🍇", "🧅", "🍫"][tick % 3] : "🦴"}
          </span>
        </div>
        <div
          className="pm-catcher"
          aria-hidden="true"
          style={{ transform: `translateX(${lane * 100}%)` }}
        >
          🥣
        </div>
      </div>
      {exitControls}
    </div>
  );
}
