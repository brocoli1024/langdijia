"use client";
import { useCallback, type ReactNode, type SyntheticEvent } from "react";

export function CinemaVideo({
  src,
  poster,
  label,
  children,
}: {
  src: string;
  poster: string;
  label: string;
  children: ReactNode;
}) {
  const handlePlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
      const current = event.currentTarget;
      document
        .querySelectorAll<HTMLVideoElement>(".promo-section video")
        .forEach((video) => {
          if (video !== current && !video.paused) {
            video.pause();
          }
        });
    },
    [],
  );

  return (
    <video
      controls
      playsInline
      preload="none"
      width={800}
      height={450}
      poster={poster}
      src={src}
      aria-label={label}
      onPlay={handlePlay}
    >
      {children}
    </video>
  );
}
