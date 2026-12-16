import { motion } from "framer-motion";
import { useAuth } from "@/hooks/use-auth";
import { Loader2, Music, Trophy, TrendingUp, MapPin, Edit3, Check, X, Heart, ImagePlus, Users, Zap, Youtube, Headphones, HandHeart } from "lucide-react";
import { useRoute, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useEffect, type ChangeEvent } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { publicAudioChartSearchParams, isCreatorProfileRole } from "@shared/constants";
import { GuestCheerModal } from "@/components/GuestCheerModal";
import { TrackNewBadge } from "@/components/TrackNewBadge";
import { CreatorChampionBadge } from "@/components/ChampionBits";

type BattleSummary = {
  trackId: number;
  trackTitle: string;
  trackCoverImageUrl: string | null;
  battleId: number;
  opponentTrackId: number;
  opponentTitle: string;
  opponentCoverImageUrl: string | null;
  myVotes: number;
  opponentVotes: number;
  iWon: boolean;
  createdAt: string;
};

const COUNTRY_OPTIONS = [
  "United States", "United Kingdom", "Canada", "Australia", "Germany",
  "France", "Japan", "South Korea", "Brazil", "India", "Netherlands",
  "Sweden", "Norway", "Denmark", "Finland", "Spain", "Italy",
  "Mexico", "Argentina", "Colombia", "Nigeria", "South Africa",
  "Indonesia", "Thailand", "Philippines", "Vietnam", "Turkey",
  "Poland", "Ukraine", "Russia", "China", "Taiwan", "Singapore",
  "Malaysia", "New Zealand", "Ireland", "Belgium", "Austria",
  "Switzerland", "Portugal", "Czech Republic", "Romania", "Hungary",
  "Chile", "Peru", "Egypt", "Kenya", "Ghana", "Other",
];

export function ProfileMe() {
  const [matchMeRoute] = useRoute("/profile/me");
  const [, nameParams] = useRoute("/profile/:name");
  const { isAuthenticated } = useAuth();

  /** Official NEX TOP 100 — same filter as /music (`status=CHART`). */
  const { data: officialChart = [], isLoading: chartLoading } = useQuery<any[]>({
    queryKey: ["/api/tracks", "v3", "rankingScore", 100, "audio", "status-CHART", "profile-best-rank"],
    queryFn: async () => {
      const params = new URLSearchParams(publicAudioChartSearchParams(100, { status: "CHART" }));
      const res = await fetch(`/api/tracks?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load chart");
      return res.json();
    },
  });
  const { toast } = useToast();
  const [followLoading, setFollowLoading] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editUsername, setEditUsername] = useState("");
  const [editCountry, setEditCountry] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editLinks, setEditLinks] = useState({ channelUrl: "", streamingUrl: "", supportUrl: "" });
  const [saving, setSaving] = useState(false);
  const [pendingAvatarDataUrl, setPendingAvatarDataUrl] = useState<string | null>(null);
  const [guestCheerOpen, setGuestCheerOpen] = useState(false);

  const { data: myProfile, isLoading: myProfileLoading } = useQuery({
    queryKey: ["/api/profiles/me"],
    queryFn: async () => {
      const res = await fetch("/api/profiles/me", { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: isAuthenticated,
    retry: false,
  });

  const { data: battleSummaries = [] } = useQuery<BattleSummary[]>({
    queryKey: ["/api/tracks/my/battle-summaries"],
    queryFn: async () => {
      const res = await fetch("/api/tracks/my/battle-summaries", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!matchMeRoute && isAuthenticated && isCreatorProfileRole((myProfile as { role?: string } | null)?.role),
    retry: false,
  });

  const creatorName = matchMeRoute
    ? (myProfile?.username ?? "")
    : (nameParams?.name ?? "");

  const waitingForMyUsername =
    matchMeRoute && isAuthenticated && !(myProfile?.username ?? "") && myProfileLoading;

  const { data: creatorProfile, isLoading: profileLoading } = useQuery({
    queryKey: ["/api/profiles/by-username", creatorName],
    queryFn: async () => {
      if (!creatorName) return null;
      const res = await fetch(`/api/profiles/by-username/${encodeURIComponent(creatorName)}`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!creatorName,
    retry: false,
  });

  const { data: profileTracks, isLoading: creatorTracksLoading } = useQuery<any[]>({
    queryKey: ["/api/profiles", creatorProfile?.id, "tracks"],
    queryFn: async () => {
      const res = await fetch(`/api/profiles/${creatorProfile!.id}/tracks`);
      if (!res.ok) throw new Error("Failed to load creator tracks");
      return res.json();
    },
    enabled: !!creatorProfile?.id,
    retry: false,
  });

  const { data: followStatus } = useQuery({
    queryKey: ["/api/profiles/follow-status", creatorProfile?.id],
    queryFn: async () => {
      if (!creatorProfile?.id) return { isFollowing: false };
      const res = await fetch(`/api/profiles/${creatorProfile.id}/follow`, { credentials: "include" });
      if (!res.ok) return { isFollowing: false };
      return res.json();
    },
    enabled: !!creatorProfile?.id && isAuthenticated,
    retry: false,
  });

  const creatorTracks = profileTracks ?? [];
  const artistAlias = ((creatorTracks.find((t: any) => typeof t?.creatorName === "string" && t.creatorName.trim()) as { creatorName?: string } | undefined)?.creatorName ?? "").trim();
  const displayName = artistAlias || creatorName;

  const chartRankByTrackId = useMemo(() => {
    const m = new Map<number, number>();
    for (let i = 0; i < officialChart.length; i += 1) {
      m.set(officialChart[i].id, i + 1);
    }
    return m;
  }, [officialChart]);

  const bestRank = useMemo(() => {
    let best: number | null = null;
    for (const t of creatorTracks) {
      const r = chartRankByTrackId.get(t.id);
      if (r != null && (best == null || r < best)) best = r;
    }
    return best;
  }, [creatorTracks, chartRankByTrackId]);

  const isLoading =
    waitingForMyUsername ||
    profileLoading ||
    chartLoading ||
    (!!creatorProfile?.id && creatorTracksLoading);
  // /profile/me#support-link (안내 메일·가이드 링크) → 후원 링크 칸을 바로 연다. 훅이라 early return 앞에 둔다.
  const ownLoaded = !isLoading && isAuthenticated && !!creatorProfile && myProfile?.username?.toLowerCase() === creatorName.toLowerCase();
  useEffect(() => {
    if (!ownLoaded || window.location.hash !== "#support-link") return;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    setEditUsername(creatorProfile?.username || "");
    setEditCountry(creatorProfile?.country || "");
    setEditBio(creatorProfile?.bio || "");
    setEditLinks({ channelUrl: creatorProfile?.channelUrl || "", streamingUrl: creatorProfile?.streamingUrl || "", supportUrl: creatorProfile?.supportUrl || "" });
    setIsEditingProfile(true);
    setTimeout(() => {
      const el = document.getElementById("input-supportUrl") as HTMLInputElement | null;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    }, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownLoaded]);
  if (isLoading) return <div className="p-20 flex justify-center"><Loader2 className="w-12 h-12 animate-spin text-primary" /></div>;

  const totalVotes = creatorTracks.reduce((acc, t) => acc + (t.votes || 0), 0);
  const totalLikes = creatorTracks.reduce((acc, t) => acc + (t.likesCount || 0), 0);
  const totalPlays = creatorTracks.reduce((acc, t) => acc + (t.playsCount || t.playCount || 0), 0);
  const totalBattleWins = creatorTracks.reduce((acc, t) => acc + (t.wins || 0), 0);

  const followerCount = creatorProfile?.followerCount || 0;
  const visibleBio = (() => {
    const raw = (creatorProfile?.bio ?? "").trim();
    if (!raw) return "";
    // Hide legacy auto-generated placeholders; only show creator-written intro.
    if (/^Auto-created from artistName:/i.test(raw)) return "";
    return raw;
  })();
  const isOwnProfile = myProfile?.username?.toLowerCase() === creatorName.toLowerCase();
  const isFollowing = followStatus?.isFollowing || false;

  const handleFollow = async () => {
    if (!isAuthenticated) {
      setGuestCheerOpen(true);
      return;
    }
    if (!creatorProfile?.id) return;
    setFollowLoading(true);
    try {
      if (isFollowing) {
        await apiRequest("DELETE", `/api/profiles/${creatorProfile.id}/follow`);
      } else {
        await apiRequest("POST", `/api/profiles/${creatorProfile.id}/follow`);
      }
      queryClient.invalidateQueries({ queryKey: ["/api/profiles/follow-status", creatorProfile.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/profiles/by-username", creatorName] });
      queryClient.invalidateQueries({ queryKey: ["/api/creators"] });
      toast({
        title: isFollowing ? "UNFOLLOWED" : "FOLLOWING",
        description: isFollowing ? `You unfollowed ${displayName}.` : `You are now following ${displayName}.`,
      });
    } catch {
      toast({ title: "ERROR", description: "Failed to update follow status.", variant: "destructive" });
    } finally {
      setFollowLoading(false);
    }
  };

  const startEditing = () => {
    setEditUsername(creatorProfile?.username || "");
    setEditCountry(creatorProfile?.country || "");
    setEditBio(creatorProfile?.bio || "");
    setEditLinks({ channelUrl: creatorProfile?.channelUrl || "", streamingUrl: creatorProfile?.streamingUrl || "", supportUrl: creatorProfile?.supportUrl || "" });
    setPendingAvatarDataUrl(null);
    setIsEditingProfile(true);
  };

  const openSupportLinkEditor = () => {
    startEditing();
    setTimeout(() => {
      const el = document.getElementById("input-supportUrl") as HTMLInputElement | null;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    }, 150);
  };


  const AVATAR_MAX = 500 * 1024;

  const onAvatarFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast({ title: "Invalid file", description: "Choose an image file.", variant: "destructive" });
      return;
    }
    if (f.size > AVATAR_MAX) {
      toast({ title: "Too large", description: "Profile image must be 500KB or less.", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPendingAvatarDataUrl(String(reader.result));
    reader.readAsDataURL(f);
    e.target.value = "";
  };

  const cancelEditing = () => {
    setIsEditingProfile(false);
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      await apiRequest("PATCH", "/api/profiles/me", {
        username: editUsername || creatorProfile?.username || "",
        country: editCountry || null,
        bio: editBio || null,
        ...editLinks,
        ...(pendingAvatarDataUrl != null ? { avatarUrl: pendingAvatarDataUrl } : {}),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/profiles/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/profiles/by-username", creatorName] });
      queryClient.invalidateQueries({ queryKey: ["/api/creators"] });
      toast({ title: "PROFILE UPDATED", description: "Your profile has been saved." });
      setIsEditingProfile(false);
    } catch (err: any) {
      const raw = typeof err?.message === "string" ? err.message : "";
      const detail = raw.replace(/^\d+\s*:\s*/, "").trim();
      toast({
        title: "ERROR",
        description: detail || "Failed to save profile.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-12 pb-20">
      <GuestCheerModal open={guestCheerOpen} onOpenChange={setGuestCheerOpen} />
      {/* HEADER */}
      <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-6">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-16 h-16 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 overflow-hidden mt-3">
              {creatorProfile?.avatarUrl ? (
                <img src={creatorProfile.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-2xl font-display font-bold text-primary uppercase">
                  {creatorName?.[0] || "N"}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 md:gap-3">
                <h1 className="text-3xl md:text-4xl font-display font-bold text-white tracking-tighter uppercase neon-text-strong neon-text-green">
                  {displayName.toUpperCase()}
                </h1>
                {isCreatorProfileRole(creatorProfile?.role) && (
                  <span className="text-[11px] font-bold uppercase tracking-widest border border-primary/40 text-primary px-2 py-0.5 rounded-sm shrink-0">CREATOR</span>
                )}
                <CreatorChampionBadge trackIds={creatorTracks.map((t: any) => Number(t.id))} />
                {!isOwnProfile && isCreatorProfileRole(creatorProfile?.role) && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={handleFollow}
                    disabled={followLoading}
                    data-testid="button-follow-inline"
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[11px] font-bold uppercase tracking-widest transition-all shrink-0 border ${
                      isFollowing
                        ? "bg-primary/10 border-primary/40 text-primary"
                        : "bg-primary/15 border-primary/50 text-primary hover:bg-primary/25"
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${isFollowing ? "fill-current" : ""}`} />
                    {followLoading ? "…" : isFollowing ? "Following" : "Follow"}
                  </motion.button>
                )}
              </div>
              <div className="flex items-center gap-4 mt-1">
                {creatorProfile?.country && (
                  <span className="flex items-center gap-1 text-xs text-zinc-400 uppercase tracking-widest">
                    <MapPin className="w-3 h-3" />
                    {creatorProfile.country}
                  </span>
                )}
                {creatorProfile?.aiToolUsed && (
                  <span className="text-xs text-primary/60 uppercase tracking-widest">{creatorProfile.aiToolUsed}</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isOwnProfile && isAuthenticated && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={startEditing}
              data-testid="button-edit-profile"
              className="flex items-center gap-2 px-4 py-2.5 rounded-sm text-xs font-bold uppercase tracking-widest border border-white/10 text-zinc-400 hover:text-primary hover:border-primary/40 transition-all self-start mt-3"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Profile · 프로필·후원 링크 편집
            </motion.button>
          )}
        </div>
      </div>

      <div className="bg-[#0A0A0A] border border-white/5 p-5 rounded-sm space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">
          Who am I
        </p>
        {visibleBio ? (
          <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">
            {visibleBio}
          </p>
        ) : null}
        {(creatorProfile?.channelUrl || creatorProfile?.streamingUrl || creatorProfile?.supportUrl) && (
          <div className="flex flex-wrap gap-2 pt-2" data-testid="profile-links">
            {creatorProfile?.supportUrl && (
              <a href={creatorProfile.supportUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 rounded-full bg-arena px-3.5 py-1.5 text-xs font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110" data-testid="link-support">
                <HandHeart className="h-3.5 w-3.5" aria-hidden /> Support · 후원하기
              </a>
            )}
            {creatorProfile?.channelUrl && (
              <a href={creatorProfile.channelUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/5">
                <Youtube className="h-3.5 w-3.5" aria-hidden /> Channel · 채널
              </a>
            )}
            {creatorProfile?.streamingUrl && (
              <a href={creatorProfile.streamingUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/5">
                <Headphones className="h-3.5 w-3.5" aria-hidden /> Listen · 스트리밍
              </a>
            )}
          </div>
        )}
        {isOwnProfile && isAuthenticated && !creatorProfile?.supportUrl && !isEditingProfile && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-arena/40 bg-arena/10 px-4 py-3" data-testid="support-link-nudge">
            <p className="text-xs leading-relaxed text-zinc-200">
              <HandHeart className="mr-1.5 inline h-3.5 w-3.5 text-arena" aria-hidden />
              후원 링크를 넣으면 곡 페이지·배틀 결과에 ‘이 크리에이터 후원하기’ 버튼이 생겨요. · Add a support link to show a “Support this creator” button.
            </p>
            <button
              type="button"
              onClick={openSupportLinkEditor}
              data-testid="button-add-support-link"
              className="shrink-0 rounded-full bg-arena px-4 py-2 text-xs font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110"
            >
              후원 링크 넣기 · Add link
            </button>
          </div>
        )}
      </div>

      {/* EDIT PROFILE FORM */}
      {isEditingProfile && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#0A0A0A] border border-primary/20 p-6 rounded-sm space-y-5"
          data-testid="section-edit-profile"
        >
          <h3 className="text-sm font-bold uppercase tracking-widest text-white flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-primary" />
            Edit Profile
          </h3>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold uppercase tracking-widest text-zinc-400 mb-2 block">
                Username
              </label>
              <input
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value.toLowerCase().replace(/\s+/g, ""))}
                data-testid="input-username"
                placeholder="3-24 chars: a-z, 0-9, _"
                className="w-full bg-black border border-white/10 rounded-sm px-3 py-2.5 text-sm text-white focus:border-primary/40 focus:outline-none transition-colors"
              />
              <p className="text-[11px] text-zinc-400 uppercase tracking-widest mt-1">
                lowercase letters, numbers, underscore only
              </p>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-widest text-zinc-400 mb-2 block">
                Profile image (max 500KB)
              </label>
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full border border-white/10 overflow-hidden bg-black/40 flex items-center justify-center shrink-0">
                  {(pendingAvatarDataUrl || creatorProfile?.avatarUrl) ? (
                    <img src={pendingAvatarDataUrl || creatorProfile?.avatarUrl || ""} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <ImagePlus className="w-6 h-6 text-zinc-400" />
                  )}
                </div>
                <label className="cursor-pointer text-xs font-bold uppercase tracking-widest px-4 py-2 border border-white/15 rounded-sm text-zinc-400 hover:text-primary hover:border-primary/40 transition-colors">
                  Upload
                  <input type="file" accept="image/*" className="hidden" onChange={onAvatarFile} data-testid="input-avatar" />
                </label>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-widest text-zinc-400 mb-2 block">
                Country
              </label>
              <select
                value={editCountry}
                onChange={(e) => setEditCountry(e.target.value)}
                data-testid="select-country"
                className="w-full bg-black border border-white/10 rounded-sm px-3 py-2.5 text-sm text-white focus:border-primary/40 focus:outline-none transition-colors"
              >
                <option value="">Select country</option>
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-widest text-zinc-400 mb-2 block">
                Bio
              </label>
              <textarea
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                data-testid="input-bio"
                placeholder="Tell the world about your music..."
                rows={3}
                className="w-full bg-black border border-white/10 rounded-sm px-3 py-2.5 text-sm text-white focus:border-primary/40 focus:outline-none transition-colors resize-none"
              />
            </div>

            {([
              ["channelUrl", "My channel · 내 채널", "https://youtube.com/@..."],
              ["streamingUrl", "Streaming · 스트리밍", "https://open.spotify.com/artist/..."],
              ["supportUrl", "Support link · 후원 링크", "https://ko-fi.com/... · buymeacoffee.com/... · paypal.me/..."],
            ] as const).map(([key, label, ph]) => (
              <div key={key}>
                <label className="text-xs font-bold uppercase tracking-widest text-zinc-400 mb-2 block">{label}</label>
                <input
                  type="url"
                  value={editLinks[key]}
                  onChange={(e) => setEditLinks((l) => ({ ...l, [key]: e.target.value }))}
                  placeholder={ph}
                  maxLength={300}
                  id={`input-${key}`}
                  data-testid={`input-${key}`}
                  className="w-full bg-black border border-white/10 rounded-sm px-3 py-2.5 text-sm text-white focus:border-primary/40 focus:outline-none transition-colors"
                />
              </div>
            ))}
            <p className="text-[11px] leading-relaxed text-zinc-500">Support goes straight from listeners to you. NEX takes no fee and support never affects rankings. · 후원은 리스너가 크리에이터에게 직접 보내며, 넥스는 수수료를 받지 않고 순위에도 영향이 없습니다.</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={saveProfile}
              disabled={saving}
              data-testid="button-save-profile"
              className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black font-bold text-xs uppercase tracking-widest rounded-sm hover:brightness-110 transition-all disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              onClick={cancelEditing}
              data-testid="button-cancel-edit"
              className="flex items-center gap-2 px-5 py-2.5 border border-white/10 text-zinc-400 font-bold text-xs uppercase tracking-widest rounded-sm hover:text-white hover:border-white/30 transition-all"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
          </div>
        </motion.div>
      )}

      {/* STATS GRID */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-4">
        <div className="bg-[#0A0A0A] border border-white/5 p-6 rounded-sm space-y-2 text-center">
          <div className="flex justify-center mb-1"><Music className="w-4 h-4 text-primary/60" /></div>
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">TRACKS</p>
          <p className="text-3xl font-display font-bold text-primary">{creatorTracks.length}</p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 p-6 rounded-sm space-y-2 text-center">
          <div className="flex justify-center mb-1"><TrendingUp className="w-4 h-4 text-primary/60" /></div>
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">TOTAL VOTES</p>
          <p className="text-3xl font-display font-bold text-primary">{totalVotes}</p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 p-6 rounded-sm space-y-2 text-center">
          <div className="flex justify-center mb-1"><Heart className="w-4 h-4 text-primary/60" /></div>
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">TOTAL LIKES</p>
          <p className="text-3xl font-display font-bold text-primary">{totalLikes}</p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 p-6 rounded-sm space-y-2 text-center">
          <div className="flex justify-center mb-1"><TrendingUp className="w-4 h-4 text-primary/60" /></div>
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">TOTAL PLAYS</p>
          <p className="text-3xl font-display font-bold text-primary">{totalPlays}</p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 p-6 rounded-sm space-y-2 text-center">
          <div className="flex justify-center mb-1"><Users className="w-4 h-4 text-primary/60" /></div>
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">FOLLOWERS</p>
          <p className="text-3xl font-display font-bold text-primary">{followerCount}</p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 p-6 rounded-sm space-y-2 text-center">
          <div className="flex justify-center mb-1"><Zap className="w-4 h-4 text-primary/60" /></div>
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">BATTLE WINS</p>
          <p className="text-3xl font-display font-bold text-primary">{totalBattleWins}</p>
        </div>
        <div className="bg-[#0A0A0A] border border-white/5 p-6 rounded-sm space-y-2 text-center">
          <div className="flex justify-center mb-1"><Trophy className="w-4 h-4 text-primary/60" /></div>
          <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">BEST RANK</p>
          <p className="text-3xl font-display font-bold text-primary">
            {bestRank ? `#${bestRank}` : "-"}
          </p>
        </div>
      </div>

      {/* Creator battle snapshot (own profile only) */}
      {matchMeRoute && isCreatorProfileRole(myProfile?.role) && battleSummaries.length > 0 ? (
        <div className="rounded-sm border border-primary/25 bg-gradient-to-br from-primary/[0.07] to-transparent p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-black uppercase tracking-[0.25em] text-primary flex items-center gap-2">
                <Zap className="w-4 h-4" /> Battle pulse
              </h3>
              <p className="text-xs text-zinc-400 mt-1 max-w-xl">
                Your latest arena matchups: vote bar shows listener battle votes for each side (updates as the community votes).
              </p>
            </div>
            <Link
              href="/battle"
              className="text-xs font-bold uppercase tracking-widest text-primary border border-primary/35 px-3 py-2 rounded-sm hover:bg-primary/10 transition-colors shrink-0"
            >
              Open arena →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {battleSummaries.map((b) => {
              const totalVotes = b.myVotes + b.opponentVotes;
              const myPct = totalVotes > 0 ? Math.round((b.myVotes / totalVotes) * 100) : 50;
              const leader = b.opponentVotes === b.myVotes ? "tie" : b.myVotes > b.opponentVotes ? "you" : "opp";
              return (
                <div
                  key={`${b.battleId}-${b.trackId}`}
                  className="border border-white/10 rounded-sm bg-black/50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                      Match · battle #{b.battleId}
                    </span>
                    {leader === "you" ? (
                      <span className="text-[11px] font-black uppercase text-primary">Leading</span>
                    ) : leader === "opp" ? (
                      <span className="text-[11px] font-black uppercase text-zinc-400">Trailing</span>
                    ) : (
                      <span className="text-[11px] font-black uppercase text-zinc-400">Tied</span>
                    )}
                  </div>
                  <div className="flex gap-3">
                    <div className="w-14 h-14 rounded-sm overflow-hidden bg-zinc-900 shrink-0 border border-primary/20">
                      {b.trackCoverImageUrl ? (
                        <img src={b.trackCoverImageUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Music className="w-6 h-6 text-zinc-500 m-auto mt-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link href={`/track/${b.trackId}`} className="text-sm font-bold text-white hover:text-primary line-clamp-2">
                        {b.trackTitle}
                      </Link>
                      <p className="text-xs text-primary font-mono mt-1">{b.myVotes} votes</p>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-800 overflow-hidden flex border border-white/5">
                    <div
                      className="bg-primary h-full transition-all"
                      style={{ width: `${myPct}%` }}
                    />
                    <div className="bg-zinc-600 h-full flex-1 min-w-0" />
                  </div>
                  <div className="flex gap-3 items-center">
                    <div className="w-11 h-11 rounded-sm overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                      {b.opponentCoverImageUrl ? (
                        <img src={b.opponentCoverImageUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Music className="w-5 h-5 text-zinc-500 m-auto mt-3" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link href={`/track/${b.opponentTrackId}`} className="text-xs font-semibold text-zinc-300 hover:text-white line-clamp-2">
                        {b.opponentTitle}
                      </Link>
                      <p className="text-xs text-zinc-400 font-mono mt-0.5">{b.opponentVotes} votes</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* TRACK LIST */}
      <div className="space-y-6">
        <h3 className="text-xl font-display font-bold uppercase tracking-widest text-white border-b border-white/10 pb-4 flex items-center gap-3">
          <Music className="w-5 h-5 text-primary" /> TRACK LIST
        </h3>

        {creatorTracks.length > 0 ? (
          <div className="space-y-2">
            {creatorTracks
              .sort((a, b) => (b.votes || 0) - (a.votes || 0))
              .map((track, idx) => {
                const chartRank = chartRankByTrackId.get(track.id);
                return (
                  <Link key={track.id} href={`/track/${track.id}`}>
                    <motion.div
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.04 }}
                      className="bg-[#0A0A0A] border border-white/5 p-5 rounded-sm flex justify-between items-center group hover:border-primary/20 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-8 h-8 bg-primary/5 border border-white/5 rounded-sm flex items-center justify-center text-xs font-mono font-bold text-zinc-400">
                          {chartRank != null ? String(chartRank).padStart(2, "0") : "—"}
                        </div>
                        <div>
                          <h4 className="text-sm font-bold uppercase text-white group-hover:text-primary transition-colors">
                            <TrackNewBadge createdAt={(track as { createdAt?: string }).createdAt} testId={`badge-new-${track.id}`} className="mr-1.5 align-middle" />
                            {track.title}
                          </h4>
                          <p className="text-xs text-zinc-400 uppercase tracking-widest mt-0.5">{track.aiTool} · {track.genre}</p>
                        </div>
                      </div>
                      <div className="text-right space-y-0.5">
                        <p className="text-xs font-bold text-white">{track.votes} <span className="text-[11px] text-zinc-400">votes</span></p>
                        <p className="text-xs font-bold text-white">{track.likesCount ?? 0} <span className="text-[11px] text-zinc-400">likes</span></p>
                        <p className="text-xs font-bold text-white">{track.playsCount ?? track.playCount ?? 0} <span className="text-[11px] text-zinc-400">plays</span></p>
                        <p className="text-xs font-bold text-white">{track.wins ?? 0} <span className="text-[11px] text-zinc-400">wins</span></p>
                      </div>
                    </motion.div>
                  </Link>
                );
              })}
          </div>
        ) : (
          <div className="py-20 text-center border border-white/5 border-dashed rounded-sm">
            <p className="text-zinc-400 uppercase tracking-widest text-xs font-bold">No tracks yet</p>
          </div>
        )}
      </div>
    </div>
  );
}
