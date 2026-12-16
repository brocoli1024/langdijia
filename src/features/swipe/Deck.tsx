"use client";
import { useLocale } from "next-intl";
import { display, ageLabel, reasonLabel } from "@/lib/display";
import { useState, useRef, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import type { Card } from "@/server/discovery";
import type { SwipeText } from "./messages";
import FavoriteButton from "./FavoriteButton";

type Action = "PASS" | "LIKE" | "SUPERLIKE";
function direction(x: number, y: number): Action | null {
  if (Math.abs(y) > Math.abs(x)) return y < -65 ? "SUPERLIKE" : null;
  return Math.abs(x) > 65 ? (x > 0 ? "LIKE" : "PASS") : null;
}
export default function Deck({
  initial,
  lockedCity,
  cities,
  t,
}: {
  initial: {
    species: string;
    age: string;
    size: string;
    sex: string;
    city: string;
  };
  lockedCity: boolean;
  cities: string[];
  t: SwipeText;
}) {
  const en = useLocale() === "en";
  const localize = (v: string) => display(v, en);
  const [gesture, setGesture] = useState<Action | null>(null);
  const [filter, setFilter] = useState(initial),
    [cards, setCards] = useState<Card[]>([]),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [err, setErr] = useState(false),
    [more, setMore] = useState(true);
  const [last, setLast] = useState<{
      card: Card;
      id: string;
      action: Action;
    } | null>(null),
    [likes, setLikes] = useState(0),
    [photo, setPhoto] = useState(0),
    [retry, setRetry] = useState(0);
  const locked = useRef(false),
    started = useRef(0),
    pending = useRef<{ pet: string; action: Action; id: string } | null>(null),
    first = cards[0],
    reduced = useReducedMotion(),
    serialized = new URLSearchParams(filter).toString(),
    queueIds = cards.map((c) => c.id).join(",");
  useEffect(() => {
    started.current = Date.now();
  }, [first?.id]);
  useEffect(() => {
    if (!more || cards.length > 3) return;
    const ac = new AbortController();
    fetch("/api/discover?" + serialized + "&exclude=" + queueIds, {
      signal: ac.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const { pets }: { pets: Card[] } = await r.json();
        if (ac.signal.aborted) return;
        setCards((prev) => [
          ...prev,
          ...pets.filter((p) => !prev.some((c) => c.id === p.id)),
        ]);
        setMore(pets.length === 10);
        setErr(false);
      })
      .catch(() => {
        if (!ac.signal.aborted) setErr(true);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [serialized, queueIds, cards.length, more, retry]);
  const swipe = useCallback(
    async (action: Action) => {
      if (!first || locked.current) return;
      locked.current = true;
      setBusy(true);
      setErr(false);
      const attempt = pending.current;
      if (!attempt || attempt.pet !== first.id || attempt.action !== action)
        pending.current = { pet: first.id, action, id: crypto.randomUUID() };
      try {
        const r = await fetch("/api/swipes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            petId: first.id,
            action,
            source: first.source,
            dwellMs: Math.min(86400000, Date.now() - started.current),
            clientEventId: pending.current!.id,
          }),
        });
        if (!r.ok) throw Error();
        const { id } = await r.json();
        pending.current = null;
        setLast({ card: first, id, action });
        setCards((prev) => prev.filter((c) => c.id !== first.id));
        setPhoto(0);
        if (action !== "PASS") setLikes((n) => n + 1);
      } catch {
        setErr(true);
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [first],
  );
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof Element &&
          e.target.closest("select,input,textarea,button,a"))
      )
        return;
      const act = (
        { ArrowLeft: "PASS", ArrowRight: "LIKE", ArrowUp: "SUPERLIKE" } as const
      )[e.key as "ArrowLeft" | "ArrowRight" | "ArrowUp"];
      if (act) {
        e.preventDefault();
        void swipe(act);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [swipe]);
  async function undo() {
    if (!last || locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const r = await fetch("/api/swipes?id=" + last.id, { method: "DELETE" });
      if (!r.ok) throw Error();
      setCards((prev) => [
        last.card,
        ...prev.filter((c) => c.id !== last.card.id),
      ]);
      setPhoto(0);
      if (last.action !== "PASS") setLikes((n) => n - 1);
      setLast(null);
      setErr(false);
    } catch {
      setErr(true);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const options = {
    species: [
      ["CAT", t.cat],
      ["DOG", t.dog],
    ],
    sex: [
      ["M", t.male],
      ["F", t.female],
    ],
    city: cities.map((v) => [v, localize(v)]),
    size: [
      ["S", t.small],
      ["M", t.medium],
      ["L", t.large],
    ],
    age: [
      ["baby", t.baby],
      ["young", t.young],
      ["adult", t.adult],
      ["senior", t.senior],
    ],
  };
  return (
    <div className="deck-layout">
      <aside>
        <h2>{t.filters}</h2>
        {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
          <label key={k}>
            {t[k]}
            <select
              value={filter[k]}
              disabled={busy || (k === "city" && lockedCity)}
              onChange={(e) => {
                setFilter({ ...filter, [k]: e.target.value });
                setCards([]);
                setMore(true);
                setLoading(true);
                setErr(false);
                setLast(null);
                setPhoto(0);
              }}
            >
              <option value="">{t.any}</option>
              {options[k].map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <small className="session-note">{t.sessionFilters}</small>
        <section className="saved-options">
          <h2>
            <Link href="/adoption-preferences">
              {t.optionsTitle} <span aria-hidden="true">→</span>
            </Link>
          </h2>
          <small>{t.savedOptionsHint}</small>
        </section>
      </aside>
      <div className="deck-main">
        <nav className="pet-actions">
          <Link prefetch={false} className="secondary" href="/me/likes">
            {t.history}
          </Link>
          <Link href="/me/favorites">{t.favs}</Link>
        </nav>
        <p className="swipe-instructions">{t.hint}</p>
        <p className="superlike-hint">{t.superHint}</p>
        {first ? (
          <>
            <div className="deck-stack" data-count={Math.min(3, cards.length)}>
              <motion.article
                key={first.id}
                drag={busy ? false : true}
                dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
                dragElastic={reduced ? 0 : 0.42}
                dragMomentum={false}
                dragTransition={{ bounceStiffness: 500, bounceDamping: 34 }}
                initial={reduced ? false : { opacity: 0.7, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15 }}
                onDrag={(_, i) => setGesture(direction(i.offset.x, i.offset.y))}
                onPointerCancel={() => setGesture(null)}
                onDragEnd={(_, i) => {
                  setGesture(null);
                  const action = direction(i.offset.x, i.offset.y);
                  if (action) void swipe(action);
                }}
              >
                <div className="deck-portrait">
                  {gesture && (
                    <strong
                      aria-hidden="true"
                      className="gesture-label"
                      data-action={gesture}
                    >
                      {gesture === "LIKE"
                        ? t.like
                        : gesture === "PASS"
                          ? t.pass
                          : t.super}
                    </strong>
                  )}
                  <Image
                    src={first.photos[photo % first.photos.length]}
                    alt={localize(first.name)}
                    width={512}
                    height={468}
                    priority
                    unoptimized
                    draggable={false}
                  />
                  {first.photos.length > 1 &&
                    [0, 1].map((side) => (
                      <button
                        key={side}
                        className={"photo-side side-" + side}
                        aria-label={t.photo + (side ? " ›" : " ‹")}
                        onClick={() =>
                          setPhoto(
                            (n) =>
                              (n + (side ? 1 : -1) + first.photos.length) %
                              first.photos.length,
                          )
                        }
                      >
                        {side ? "›" : "‹"}
                      </button>
                    ))}
                  {first.photos[0]?.startsWith("/pets/portraits/") && (
                    <span>{t.demo}</span>
                  )}
                </div>
                <div className="deck-info">
                  <div className="pet-actions">
                    <h2>
                      <Link href={"/pets/" + first.id}>
                        {localize(first.name)}
                      </Link>
                    </h2>
                    <Link href={"/pets/" + first.id}>
                      {t.detail} <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                  <p>
                    {[
                      localize(first.breed),
                      first.sex === "F"
                        ? t.female
                        : first.sex === "M"
                          ? t.male
                          : t.providers.UNKNOWN,
                      first.ageMonths < 0
                        ? t.providers.UNKNOWN
                        : ageLabel(first.ageMonths, en),
                    ].join(" / ")}
                  </p>
                  <p>
                    {localize(first.city)}　{localize(first.shelter)}
                  </p>
                  <div className="pet-tags">
                    {first.tags.map((v, i) => (
                      <span key={i}>{localize(v)}</span>
                    ))}
                  </div>
                  <p>
                    <b>{t.why}</b>　
                    {first.reasons
                      .map((s) => reasonLabel(s, en))
                      .join(en ? ", " : "、")}
                  </p>
                </div>
              </motion.article>
            </div>
            <div className="swipe-controls">
              {(
                [
                  ["PASS", "×", t.pass],
                  ["SUPERLIKE", "★", t.super],
                  ["LIKE", "♡", t.like],
                ] as const
              ).map(([a, icon, label]) => (
                <button
                  key={a}
                  data-action={a}
                  disabled={busy}
                  onClick={() => void swipe(a)}
                >
                  <b aria-hidden="true">{icon}</b>
                  {label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p role="status">{loading ? t.loading : !err ? t.empty : ""}</p>
        )}
        {cards[1] && (
          <link rel="preload" as="image" href={cards[1].photos[0]} />
        )}
        {last && (
          <button className="undo" disabled={busy} onClick={undo}>
            {t.undo}
          </button>
        )}
        {last && last.action !== "PASS" && (
          <div
            className="deck-last"
            data-action={last.action}
            aria-live="polite"
          >
            <p>
              {last.action === "SUPERLIKE" ? (
                <>
                  <span className="superlike-star" aria-hidden="true">
                    ★
                  </span>{" "}
                  {t.superLiked} {localize(last.card.name)}
                </>
              ) : (
                <>
                  {t.liked} {localize(last.card.name)}
                </>
              )}
            </p>
            {last.action === "SUPERLIKE" && (
              <small className="deck-last-note">{t.superLikedNote}</small>
            )}
            <div className="pet-actions">
              <Link href={"/pets/" + last.card.id}>
                {t.detail} · {localize(last.card.name)}
              </Link>
              <FavoriteButton key={last.card.id} petId={last.card.id} t={t} />
              <Link href="/match">{t.match}</Link>
            </div>
          </div>
        )}
        {likes > 0 && likes % 10 === 0 && (
          <p role="status">
            {t.summary} <Link href="/me/preferences">{t.pref}</Link>
          </p>
        )}
        {err && (
          <p role="alert">
            {t.error}{" "}
            <button onClick={() => setRetry((r) => r + 1)}>{t.retry}</button>
          </p>
        )}
      </div>
    </div>
  );
}
