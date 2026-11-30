"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { deck, food, type Move } from "@/lib/points";
import { startGame, finishGame } from "../../actions";
import type { PlayLabels } from "@/features/play/labels";
import { SiteIcon } from "@/components/SiteIcon";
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
    if (record(n)) {
      laneRef.current = n;
      setLane(n);
    }
  }
  useEffect(() => {
    if (!session || !isCatch || result) return;
    let last = 0,
      remaining = 60;
    const timer = setInterval(() => {
      const sec = Math.floor((Date.now() - began.current) / 1000);
      while (last < sec && last < remaining) {
        const drop = food(session.seed, last);
        if (drop.lane === laneRef.current) {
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
      window.removeEventListener("keydown", key);
    }; // fixed session callbacks use refs for live event state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, isCatch, result]);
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
  if (!isCatch)
    return (
      <div className="pm-memory">
        {cards.map((v, i) => (
          <button
            key={i}
            aria-label={m.position + " " + (i + 1)}
            disabled={done.includes(i)}
            onClick={() => void flip(i)}
          >
            {done.includes(i) || first === i || second === i
              ? m.faces[v]
              : m.flip + " " + (i + 1)}
          </button>
        ))}
      </div>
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
            aria-label={m.move + " " + m.lanes[i]}
            onClick={() => move(i)}
          >
            <span key={tick}>
              {f.lane === i ? (f.bad ? m.foods[tick % 3] : m.kibble) : "　"}
            </span>
            <strong>{lane === i ? <SiteIcon name="play" /> : "·"}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
