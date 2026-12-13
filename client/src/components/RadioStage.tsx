/**
 * Photoreal looping night-room scene behind NEX Radio (stars twinkle outside the window).
 * One 7s seamless loop per genre in /public/radio; unknown genres use "all".
 */
const FILES: Record<string, string> = {
  Pop: "pop",
  Dance: "dance",
  Rock: "rock",
  "Hip-Hop & Rap": "hiphop",
  Funk: "funk",
  "Lo-Fi & Chill": "lofi",
};

export function RadioStage({ genre }: { genre: string | null }) {
  const name = (genre && FILES[genre]) || "all";
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const poster = `/radio/${name}.jpg`;
  return reduce ? (
    <img src={poster} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover object-[70%_50%]" />
  ) : (
    <video
      key={name}
      src={`/radio/${name}.mp4`}
      poster={poster}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden
      className="absolute inset-0 h-full w-full object-cover object-[70%_50%]"
    />
  );
}
