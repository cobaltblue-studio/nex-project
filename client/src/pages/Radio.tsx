import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiMutationErrorToast, apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { motion, AnimatePresence } from "framer-motion";
import { clsx } from "clsx";
import { useToast } from "@/hooks/use-toast";
import {
  Radio, SkipForward, Heart, Shuffle, Play,
  Music2, Mic2, Zap, Waves, Bot, ChevronRight,
  Loader2, List
} from "lucide-react";
import { YoutubePlayer, extractYoutubeId } from "@/components/YoutubePlayer";
import { useTranslation } from "react-i18next";
import { classifyStreamingSource } from "@/lib/streamingEmbed";
import { usePlayableStreamingSrc } from "@/hooks/use-playable-streaming-src";
import { SunoInAppPlayer } from "@/components/SunoInAppPlayer";
import { publicAudioChartSearchParams } from "@shared/constants";
import { useRecordPlayAfterListen } from "@/hooks/use-record-play-after-listen";
import { useRecordLikeAfterListen } from "@/hooks/use-record-like-after-listen";
import { getOfficialGenreIcon } from "@/lib/officialGenreIcon";
import { RadioStage } from "@/components/RadioStage";
import { SaveButton } from "@/components/SaveButton";
import { usePlaylist, useSavedTracks } from "@/hooks/use-library";
import { useSearch } from "wouter";

type Track = {
  id: number;
  title: string;
  creatorName: string;
  genre: string;
  audioUrl: string;
  musicVideoUrl?: string;
  coverImageUrl?: string | null;
  lyrics?: string;
  votes: number;
  rankingScore: number;
  neoScore: number;
  status: string;
};

/** Official NEX genre order (same as SubmitTrack); unknown genres go last. */
const GENRE_ORDER = ["Pop", "Dance", "Rock", "Hip-Hop & Rap", "Funk", "Lo-Fi & Chill"];
const genreRank = (g: string) => {
  const i = GENRE_ORDER.indexOf(g);
  return i === -1 ? GENRE_ORDER.length : i;
};

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Remount when switching chart ↔ saved ↔ playlist so a running queue never leaks across sources. */
export default function NexRadioPage() {
  return <NexRadio key={useSearch()} />;
}

function NexRadio() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();

  /** "Play all" from 내 보관함: /radio?saved=1 or /radio?playlist=<id> — same player, in-order queue, no genres. */
  const search = new URLSearchParams(useSearch());
  const listSaved = search.get("saved") === "1";
  const listPlaylistId = Number(search.get("playlist")) || null;
  const listMode = listSaved || listPlaylistId != null;
  const { data: savedList } = useSavedTracks();
  const { data: playlistDetail } = usePlaylist(listPlaylistId);
  const listName = listSaved ? t("library.tabSaved") : (playlistDetail?.title ?? "");

  const [playlist, setPlaylist] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [radioStarted, setRadioStarted] = useState(listMode);
  const [liked, setLiked] = useState<Set<number>>(new Set());
  const [showQueue, setShowQueue] = useState(false);
  /** True once current YouTube track reaches PLAYING — clears stall skip. */
  const [ytStarted, setYtStarted] = useState(false);
  /** null = all genres. */
  const [genre, setGenre] = useState<string | null>(null);
  const playerKey = useRef(0);

  const playlistRef = useRef<Track[]>([]);
  const currentIndexRef = useRef(0);

  useEffect(() => { playlistRef.current = playlist; }, [playlist]);
  useEffect(() => { currentIndexRef.current = currentIndex; }, [currentIndex]);

  const radioQs = publicAudioChartSearchParams(100);
  const { data: chartTracks = [], isLoading: chartLoading } = useQuery<Track[]>({
    queryKey: ["/api/tracks", "radio", "music-chart-sync", "rankingScore", "audio", 100],
    queryFn: async () => {
      const res = await fetch(`/api/tracks?${radioQs}`);
      if (!res.ok) throw new Error("Failed to load chart for radio");
      return res.json();
    },
    staleTime: 60 * 1000,
    /** Refetch while idle only — mid-stream refetch used to reshuffle & reset index, which stopped radio. */
    refetchInterval: radioStarted ? false : 60 * 1000,
    enabled: !listMode,
  });
  const listSource = listSaved ? savedList : playlistDetail?.tracks;
  const tracks = useMemo<Track[]>(
    () => (listMode ? ((listSource ?? []).filter((tr) => tr.playable) as unknown as Track[]) : chartTracks),
    [listMode, listSource, chartTracks],
  );
  const isLoading = listMode ? !listSource : chartLoading;

  const genreCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const tr of tracks) m.set(tr.genre, (m.get(tr.genre) ?? 0) + 1);
    return Array.from(m.entries()).sort((a, b) => genreRank(a[0]) - genreRank(b[0]) || b[1] - a[1]);
  }, [tracks]);
  const pool = useMemo(
    () => (genre ? tracks.filter((tr) => tr.genre === genre) : tracks),
    [tracks, genre],
  );

  useEffect(() => {
    if (!pool.length) return;
    const shuffled = listMode ? [...pool] : shuffle(pool);
    if (!radioStarted) {
      setPlaylist(shuffled);
      setCurrentIndex(0);
      playerKey.current += 1;
      return;
    }
    // On air: fill playlist if chart arrived late; never replace a running queue.
    setPlaylist((prev) => {
      if (prev.length > 0) return prev;
      playerKey.current += 1;
      return shuffled;
    });
  }, [pool, radioStarted, listMode]);

  const currentTrack = playlist[currentIndex] ?? null;
  useRecordPlayAfterListen(currentTrack?.id ?? null, radioStarted && !!currentTrack);
  useRecordLikeAfterListen(currentTrack?.id ?? null, radioStarted && isAuthenticated && !!currentTrack && !listMode); // 찜·플레이리스트 반복 재생이 좋아요(순위)를 올리지 않게
  const musicChartRank = currentTrack && !listMode
    ? tracks.findIndex((t) => t.id === currentTrack.id) + 1
    : null;

  const activeUrl = radioStarted && currentTrack
    ? (currentTrack.musicVideoUrl || currentTrack.audioUrl)
    : null;
  const ytVideoId = activeUrl ? extractYoutubeId(activeUrl) : null;
  const iframeKind = activeUrl && !ytVideoId ? classifyStreamingSource(activeUrl) : "other";
  const isSuno = iframeKind === "suno";
  const rawForIframe = activeUrl && !ytVideoId && !isSuno ? activeUrl : null;
  const {
    iframeSrc: iframeUrl,
    loading: iframeLoading,
    error: iframeError,
  } = usePlayableStreamingSrc(rawForIframe, { autoplay: true, enableJsApi: false });

  const advanceTrack = useCallback(() => {
    const len = Math.max(playlistRef.current.length, 1);
    const next = (currentIndexRef.current + 1) % len;
    playerKey.current += 1;
    setYtStarted(false);
    setCurrentIndex(next);
  }, []);

  const advanceTrackRef = useRef(advanceTrack);
  useEffect(() => {
    advanceTrackRef.current = advanceTrack;
  }, [advanceTrack]);

  /** Iframe embeds (SoundCloud, …) do not fire onEnded — cap playback so radio keeps moving. */
  const RADIO_IFRAME_MAX_MS = 7 * 60 * 1000;
  /** YouTube embed error UI: skip if PLAYING never starts (onError + stall). */
  const RADIO_YT_STALL_MS = 10_000;

  const skipBrokenTrack = useCallback(() => {
    window.setTimeout(() => advanceTrackRef.current(), 400);
  }, []);

  useEffect(() => {
    if (!radioStarted || !currentTrack) return;
    if (isSuno) return; // SunoInAppPlayer advances via onEnded / duration

    if (ytVideoId) {
      if (ytStarted) return;
      const id = window.setTimeout(() => advanceTrackRef.current(), RADIO_YT_STALL_MS);
      return () => window.clearTimeout(id);
    }

    if (iframeLoading) return;

    if (iframeUrl) {
      const id = window.setTimeout(() => advanceTrackRef.current(), RADIO_IFRAME_MAX_MS);
      return () => window.clearTimeout(id);
    }

    if (!activeUrl) return;
    const delayMs = iframeError ? 2500 : 4000;
    const id = window.setTimeout(() => advanceTrackRef.current(), delayMs);
    return () => window.clearTimeout(id);
  }, [
    radioStarted,
    currentTrack?.id,
    activeUrl,
    ytVideoId,
    ytStarted,
    iframeUrl,
    iframeLoading,
    iframeError,
    isSuno,
  ]);

  /** Switch genre: reshuffle that genre's tracks and restart from the first one (also while on air). */
  const selectGenre = (g: string | null) => {
    if (g === genre) return;
    setGenre(g);
    setPlaylist(shuffle(g ? tracks.filter((tr) => tr.genre === g) : tracks));
    setCurrentIndex(0);
    setYtStarted(false);
    playerKey.current += 1;
  };

  /** `scroll`: one swipeable row on mobile (on-air), wraps from sm up. */
  const genreChips = (scroll = false) => (
    <div
      className={clsx(
        "flex gap-2",
        scroll
          ? "flex-nowrap overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:justify-center sm:overflow-visible"
          : "flex-wrap justify-center",
      )}
      role="group"
      aria-label={t("radio.pickGenre")}
      data-testid="radio-genre-chips"
    >
      {([[null, tracks.length] as [string | null, number], ...genreCounts]).map(([g, n]) => {
        const Icon = g ? getOfficialGenreIcon(g) : Radio;
        const active = genre === g;
        return (
          <button
            key={g ?? "all"}
            type="button"
            onClick={() => selectGenre(g)}
            aria-pressed={active}
            data-testid={`button-radio-genre-${g ?? "all"}`}
            className={clsx(
              "flex shrink-0 items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-bold whitespace-nowrap transition-all",
              active
                ? "border-primary bg-primary/15 text-primary"
                : "border-white/10 text-zinc-300 hover:border-primary/40 hover:text-white",
            )}
          >
            <Icon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden />
            {g ?? t("radio.allGenres")}
            <span className="text-[11px] opacity-60">{n}</span>
          </button>
        );
      })}
    </div>
  );

  const startRadio = () => {
    setRadioStarted(true);
    playerKey.current += 1;
  };

  const handleNext = () => {
    playerKey.current += 1;
    setYtStarted(false);
    const len = Math.max(playlist.length, 1);
    setCurrentIndex((i) => (i + 1) % len);
  };

  const likeMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest("POST", `/api/tracks/${id}/like`).then((r) => r.json()),
    onSuccess: (_, id) => {
      setLiked((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      toast({ title: t("likes.savedTitle"), description: t("likes.savedDesc") });
    },
    onError: (err: Error, id: number) => {
      if (String(err?.message ?? "").startsWith("401")) {
        void queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      }
      if (String(err?.message ?? "").startsWith("409")) {
        setLiked((prev) => {
          const next = new Set(prev);
          next.add(id);
          return next;
        });
        toast({ title: t("likes.alreadyTodayTitle"), description: t("likes.alreadyTodayDesc") });
        return;
      }
      const { title, description } = apiMutationErrorToast(err);
      toast({ title, description, variant: "destructive" });
    },
  });

  const handleLike = () => {
    if (!currentTrack) return;
    if (!isAuthenticated) {
      toast({
        title: t("apiErrors.loginToLikeTitle"),
        description: t("apiErrors.loginToLikeDesc"),
        variant: "destructive",
      });
      return;
    }
    if (!liked.has(currentTrack.id)) {
      likeMutation.mutate(currentTrack.id);
    }
  };

  return (
    <div className="max-w-4xl mx-auto radio-page-container" style={{ display: "flex", flexDirection: "column" }}>
      {!radioStarted ? (
        <div className="relative isolate flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 px-6 py-12 text-center gap-0 radio-pre-start sm:min-h-[560px]" data-testid="radio-intro-stage">
            <RadioStage genre={genre} />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-black/45 to-black/80" />
            <div className="relative z-10 flex flex-col items-center">
            <div className="w-16 h-16 rounded-full border border-primary/20 bg-primary/5 flex items-center justify-center mb-5">
              <Radio className="w-7 h-7 text-primary" strokeWidth={1.5} />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary/60 mb-2">
              {t("radio.platform")}
            </p>
            <h2 className="text-sm md:text-xl font-black uppercase tracking-[0.15em] text-white mb-6 neon-text-green">
              {t("radio.title")}
            </h2>
            <p className="text-sm text-zinc-200 font-bold mb-3">{t("radio.step1")}</p>
            <div className="mb-6 max-w-xl">{genreChips()}</div>
            <p className="text-sm text-zinc-200 font-bold mb-1">{t("radio.step2")}</p>
            <button
              onClick={startRadio}
              data-testid="button-start-radio"
              className="flex items-center gap-3 px-8 py-3 border border-primary/60 text-primary bg-black/50 backdrop-blur hover:bg-primary/25 rounded-sm text-xs font-black uppercase tracking-[0.14em] transition-all mt-2"
              aria-label="Start Radio"
            >
              <Play className="w-4 h-4" />
              {genre ? t("radio.startGenre", { genre }) : t("radio.start")}
            </button>
            <button
              onClick={startRadio}
              data-testid="button-radio-play-inline"
              className="sr-only"
              aria-label="Start Radio"
            />
            <p className="text-[11px] text-zinc-300 uppercase tracking-widest mt-4">
              {isLoading ? t("radio.loadingTracks") : t("radio.tracksAvailable", { count: pool.length })}
            </p>
            </div>
        </div>
      ) : (
        <div className="flex flex-col flex-1 overflow-hidden gap-2">
          <div className="text-center shrink-0" style={{ minHeight: "10vh" }}>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary/60 mb-1">{t("radio.platform")}</p>
            <h1 data-testid="heading-radio" className="text-xl md:text-4xl font-black uppercase tracking-[0.15em] text-white neon-text-green">
              <Radio className="w-6 h-6 text-primary inline mr-3" />
              {listMode ? listName : t("radio.title")}
            </h1>
            <p className="text-xs text-zinc-400 mt-2">{t(listMode ? "radio.listHint" : "radio.onAirHint")}</p>
          </div>

            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-primary animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                  {t("radio.onAir")}
                </span>
                <span className="text-xs font-bold text-white" data-testid="text-radio-channel">
                  {listMode ? listName : t("radio.channel", { genre: genre ?? t("radio.allGenres") })}
                </span>
              </div>
              {!listMode && (
                <div className="flex items-center gap-1 text-[11px] text-zinc-500 uppercase tracking-widest">
                  <Shuffle className="w-3 h-3" />
                  {t("radio.shuffled")}
                </div>
              )}
            </div>

            {!listMode && <div className="shrink-0">{genreChips(true)}</div>}

            <div className="relative shrink-0 overflow-hidden rounded-2xl border border-white/10 aspect-[4/3] sm:aspect-video" data-testid="radio-stage">
              <RadioStage genre={genre} />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
              <div className="absolute bottom-3 left-3 right-3 flex items-end gap-3 sm:bottom-5 sm:left-5 sm:gap-4">
            <div className="relative aspect-video w-[46%] max-w-[360px] shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black shadow-2xl shadow-black/60">
              {isLoading ? (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 text-zinc-500 animate-spin" />
                </div>
              ) : ytVideoId ? (
                <YoutubePlayer
                  key={playerKey.current}
                  videoId={ytVideoId}
                  autoplay={true}
                  onEnded={advanceTrack}
                  onPlaying={() => setYtStarted(true)}
                  onError={skipBrokenTrack}
                />
              ) : isSuno ? (
                <div className="absolute inset-0">
                  <SunoInAppPlayer
                    compact
                    key={playerKey.current}
                    shareUrl={activeUrl}
                    coverImageUrl={currentTrack?.coverImageUrl}
                    title={currentTrack?.title}
                    autoplay
                    active={radioStarted}
                    onEnded={advanceTrack}
                  />
                </div>
              ) : rawForIframe && iframeLoading && !iframeUrl ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-8 h-8 text-primary/60 animate-spin" />
                  <p className="text-[11px] text-zinc-400 uppercase tracking-widest">{t("suno.resolving")}</p>
                </div>
              ) : iframeUrl ? (
                <div className="absolute inset-0">
                  <iframe
                    key={`${playerKey.current}-${iframeUrl}`}
                    src={iframeUrl}
                    data-testid="iframe-radio-player"
                    className="w-full h-full"
                    allow="autoplay; encrypted-media; fullscreen; clipboard-write; picture-in-picture"
                    allowFullScreen
                    title={`Radio: ${currentTrack?.title ?? "Track"}`}
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3">
                  {currentTrack?.coverImageUrl ? <img src={currentTrack.coverImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" /> : null}
                  <Music2 className="relative w-8 h-8 text-zinc-500" strokeWidth={1} />
                  <p className="relative text-[11px] text-zinc-300 uppercase tracking-widest text-center leading-relaxed">
                    {iframeError
                      ? iframeError
                      : playlist.length === 0
                        ? t("radio.noTracks")
                        : t("radio.noPlayableLink")}
                  </p>
                  {playlist.length > 0 && !iframeError && (
                    <button onClick={handleNext} className="relative text-[11px] text-primary/70 hover:text-primary uppercase tracking-widest transition-colors">
                      {t("radio.tryNext")}
                    </button>
                  )}
                </div>
              )}
            </div>
                {currentTrack ? (
                  <div className="min-w-0 flex-1 pb-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-arena sm:text-xs">{t("radio.nowPlaying")}</p>
                    <h2 data-testid="text-now-playing-title" className="mt-1 line-clamp-2 break-keep text-base font-black normal-case leading-tight tracking-tight text-white drop-shadow sm:text-2xl">
                      {currentTrack.title}
                    </h2>
                    <p data-testid="text-now-playing-artist" className="mt-1 truncate text-xs text-zinc-300 sm:text-sm">
                      {currentTrack.creatorName}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>

            {currentTrack ? (
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentTrack.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25 }}
                  className="border border-white/5 rounded-sm bg-black/20 p-5"
                >
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {musicChartRank ? (
                          <span
                            className="text-[11px] font-black text-primary/60 border border-primary/20 px-1.5 py-0.5 rounded-sm"
                            title="Position on NEX Music Chart (ranking score)"
                            data-testid="text-radio-chart-rank"
                          >
                            {t("radio.chartRank", { rank: musicChartRank })}
                          </span>
                        ) : null}
                        <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest border border-white/5 px-1.5 py-0.5 rounded-sm whitespace-nowrap">
                          {currentTrack.genre}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <SaveButton trackId={currentTrack.id} showLabel withPlaylistMenu />
                      <button
                        onClick={handleLike}
                        disabled={liked.has(currentTrack.id) || likeMutation.isPending}
                        data-testid="button-like"
                        title={liked.has(currentTrack.id) ? "Liked" : "Like this track"}
                        className={clsx(
                          "flex items-center gap-1.5 px-3 py-2 border rounded-sm text-[11px] font-bold uppercase tracking-widest transition-all",
                          liked.has(currentTrack.id)
                            ? "text-pink-400 border-pink-400/40 bg-pink-400/10"
                            : "text-zinc-400 border-white/10 hover:text-pink-400 hover:border-pink-400/30 hover:bg-pink-400/5"
                        )}
                      >
                        <Heart className={clsx("w-3.5 h-3.5", liked.has(currentTrack.id) && "fill-current")} />
                        {liked.has(currentTrack.id) ? t("radio.liked") : t("radio.like")}
                      </button>
                      <button
                        onClick={handleNext}
                        data-testid="button-next-track"
                        className="flex items-center gap-1.5 px-3 py-2 border border-white/10 rounded-sm text-[11px] font-bold uppercase tracking-widest text-zinc-400 hover:text-primary hover:border-primary/30 hover:bg-primary/5 transition-all"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        {t("radio.next")}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-[11px] text-zinc-400 uppercase tracking-widest border-t border-white/5 pt-3 mb-4">
                    <span>{t("radio.votes", { count: currentTrack.votes })}</span>
                    <span className="ml-auto">{t("radio.position", { current: currentIndex + 1, total: playlist.length })}</span>
                  </div>

                  {currentTrack.lyrics && (
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-[0.16em] text-zinc-500 mb-3 flex items-center gap-2">
                        <ChevronRight className="w-3 h-3" />
                        {t("radio.lyrics")}
                      </p>
                      <div className="max-h-48 overflow-y-auto pr-2 scrollbar-thin">
                        <pre
                          data-testid="text-lyrics"
                          className="text-xs text-zinc-400 leading-relaxed font-sans whitespace-pre-wrap"
                        >
                          {currentTrack.lyrics}
                        </pre>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            ) : !isLoading && playlist.length === 0 ? (
              <div className="border border-white/5 rounded-sm bg-black/10 p-6 text-center">
                <Music2 className="w-8 h-8 text-zinc-800 mx-auto mb-3" strokeWidth={1} />
                <p className="text-xs text-zinc-400 uppercase tracking-widest">
                  {t("radio.noTracks")}
                </p>
              </div>
            ) : null}

            {radioStarted && playlist.length > 0 && (
              <button
                onClick={() => setShowQueue((v) => !v)}
                data-testid="button-toggle-queue"
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-[11px] font-bold uppercase tracking-widest text-zinc-400 hover:text-zinc-300 border border-white/5 rounded-sm transition-all shrink-0"
              >
                <List className="w-3 h-3" />
                {showQueue ? t("radio.hideQueue") : t("radio.queue", { count: playlist.length })}
              </button>
            )}

            <AnimatePresence>
              {showQueue && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="border border-white/5 rounded-sm overflow-hidden bg-black/20 flex-1 min-h-0"
                >
                  <div className="max-h-48 overflow-y-auto">
                    {playlist.slice(0, 20).map((tr, i) => (
                      <button
                        key={tr.id}
                        onClick={() => { setCurrentIndex(i); setYtStarted(false); playerKey.current += 1; }}
                        data-testid={`button-queue-item-${tr.id}`}
                        className={clsx(
                          "w-full flex items-center gap-2 px-3 py-2 text-left transition-all border-b border-white/5 last:border-0",
                          i === currentIndex
                            ? "bg-primary/10 text-primary"
                            : "text-zinc-400 hover:text-white hover:bg-white/3"
                        )}
                      >
                        <span className="text-[11px] font-mono w-4 shrink-0">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider truncate">{tr.title}</p>
                          <p className="text-[11px] opacity-60 truncate">{tr.genre} · {tr.creatorName}</p>
                        </div>
                      </button>
                    ))}
                    {playlist.length > 20 && (
                      <div className="px-3 py-2 text-[11px] text-zinc-500 uppercase tracking-widest text-center">
                        {t("radio.moreTracks", { count: playlist.length - 20 })}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
        </div>
      )}
    </div>
  );
}
