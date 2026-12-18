import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { clsx } from "clsx";
import { useTranslation } from "react-i18next";
import { Bookmark, ChevronDown, ChevronUp, ListMusic, Loader2, Music2, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import { apiMutationErrorToast, apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { getLoginUrl } from "@/lib/loginRedirect";
import {
  PLAYLISTS_KEY,
  usePlaylist,
  usePlaylists,
  useSavedTracks,
  type LibraryTrack,
  type PlaylistDetail,
} from "@/hooks/use-library";
import { AddToPlaylistMenu, PlaylistNameDialog, SaveButton } from "@/components/SaveButton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { moveItem } from "@shared/library";

const actionBtn =
  "flex items-center gap-1.5 px-3 py-2 border border-white/10 rounded-sm text-[11px] font-bold uppercase tracking-widest text-zinc-400 hover:text-primary hover:border-primary/30 hover:bg-primary/5 transition-all disabled:opacity-40";
const iconBtn =
  "w-7 h-7 flex items-center justify-center border border-white/10 rounded-sm text-zinc-400 hover:text-primary hover:border-primary/40 transition-all disabled:opacity-30";

function TrackRow({ track, index, actions }: { track: LibraryTrack; index: number; actions: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div
      className={clsx(
        "flex items-center gap-3 p-3 border-b border-white/5 last:border-0",
        !track.playable && "opacity-50",
      )}
      data-testid={`row-library-track-${track.id}`}
    >
      <span className="w-5 shrink-0 text-[11px] font-mono text-zinc-500">{index + 1}</span>
      <div className="w-10 h-10 shrink-0 overflow-hidden rounded-sm border border-white/10 bg-black/40">
        {track.coverImageUrl ? (
          <img src={track.coverImageUrl} alt="" className={clsx("h-full w-full object-cover", !track.playable && "grayscale")} />
        ) : (
          <Music2 className="w-4 h-4 m-3 text-zinc-600" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <Link href={`/track/${track.id}`}>
          <p className="truncate text-xs font-bold text-white hover:text-primary cursor-pointer">{track.title}</p>
        </Link>
        <p className="truncate text-[11px] text-zinc-400">
          {track.creatorName}
          {track.genre ? ` · ${track.genre}` : ""}
        </p>
        {!track.playable && (
          <p className="text-[11px] text-zinc-500" data-testid={`text-unplayable-${track.id}`}>
            {t("library.unavailable")}
          </p>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">{actions}</div>
    </div>
  );
}

function SavedTab() {
  const { t } = useTranslation();
  const [, navigate] = useLocation();
  const { data: saves = [], isLoading } = useSavedTracks();
  const playableCount = saves.filter((s) => s.playable).length;

  if (isLoading) return <Loader2 className="w-6 h-6 mx-auto my-12 animate-spin text-primary" />;
  if (!saves.length) {
    return (
      <div className="border border-white/5 border-dashed rounded-sm p-10 text-center space-y-2">
        <Bookmark className="w-8 h-8 mx-auto text-zinc-600" />
        <p className="text-sm text-zinc-300">{t("library.emptySaved")}</p>
        <p className="text-xs text-zinc-500">{t("library.emptySavedHint")}</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-widest text-zinc-400">{t("library.trackCount", { count: saves.length })}</p>
        <button
          type="button"
          disabled={!playableCount}
          onClick={() => navigate("/radio?saved=1")}
          className={actionBtn}
          data-testid="button-play-all-saved"
        >
          <Play className="w-3.5 h-3.5" />
          {t("library.playAll")}
        </button>
      </div>
      <div className="border border-white/5 rounded-sm bg-black/20">
        {saves.map((s, i) => (
          <TrackRow
            key={s.id}
            track={s}
            index={i}
            actions={
              <>
                <AddToPlaylistMenu trackId={s.id} compact />
                <SaveButton trackId={s.id} compact />
              </>
            }
          />
        ))}
      </div>
    </div>
  );
}

function PlaylistPanel({ playlist, onDeleted }: { playlist: PlaylistDetail; onDeleted: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const detailKey = ["/api/playlists", String(playlist.id)];

  const onError = (err: Error) => {
    const { title, description } = apiMutationErrorToast(err);
    toast({ title, description, variant: "destructive" });
  };
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: detailKey });
    void queryClient.invalidateQueries({ queryKey: PLAYLISTS_KEY });
  };

  const rename = useMutation({
    mutationFn: (title: string) => apiRequest("PATCH", `/api/playlists/${playlist.id}`, { title }),
    onSuccess: () => {
      setRenameOpen(false);
      refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/playlists/${playlist.id}`),
    onSuccess: () => {
      toast({ title: t("library.playlistDeleted") });
      queryClient.removeQueries({ queryKey: detailKey });
      void queryClient.invalidateQueries({ queryKey: PLAYLISTS_KEY });
      onDeleted();
    },
    onError,
  });
  const removeTrack = useMutation({
    mutationFn: (trackId: number) => apiRequest("DELETE", `/api/playlists/${playlist.id}/tracks/${trackId}`),
    onSuccess: refresh,
    onError,
  });
  const reorder = useMutation({
    mutationFn: (trackIds: number[]) => apiRequest("PATCH", `/api/playlists/${playlist.id}/order`, { trackIds }),
    onMutate: (trackIds) => {
      const byId = new Map(playlist.tracks.map((tr) => [tr.id, tr]));
      queryClient.setQueryData<PlaylistDetail>(detailKey, { ...playlist, tracks: trackIds.map((id) => byId.get(id)!) });
    },
    onError,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: detailKey }),
  });

  const move = (from: number, to: number) =>
    reorder.mutate(moveItem(playlist.tracks, from, to).map((tr) => tr.id));

  return (
    <div className="space-y-3" data-testid={`panel-playlist-${playlist.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto min-w-0 truncate text-base font-black text-white">{playlist.title}</h2>
        <button
          type="button"
          disabled={!playlist.tracks.some((tr) => tr.playable)}
          onClick={() => navigate(`/radio?playlist=${playlist.id}`)}
          className={actionBtn}
          data-testid="button-play-all-playlist"
        >
          <Play className="w-3.5 h-3.5" />
          {t("library.playAll")}
        </button>
        <button type="button" onClick={() => setRenameOpen(true)} className={actionBtn} data-testid="button-rename-playlist">
          <Pencil className="w-3.5 h-3.5" />
          {t("library.rename")}
        </button>
        <button type="button" onClick={() => setDeleteOpen(true)} className={actionBtn} data-testid="button-delete-playlist">
          <Trash2 className="w-3.5 h-3.5" />
          {t("library.delete")}
        </button>
      </div>
      {playlist.tracks.length === 0 ? (
        <p className="border border-white/5 border-dashed rounded-sm p-8 text-center text-xs text-zinc-400">
          {t("library.emptyPlaylist")}
        </p>
      ) : (
        <div className="border border-white/5 rounded-sm bg-black/20">
          {playlist.tracks.map((tr, i) => (
            <TrackRow
              key={tr.id}
              track={tr}
              index={i}
              actions={
                <>
                  <button
                    type="button"
                    className={iconBtn}
                    disabled={i === 0 || reorder.isPending}
                    onClick={() => move(i, i - 1)}
                    aria-label={t("library.moveUp")}
                    data-testid={`button-move-up-${tr.id}`}
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    className={iconBtn}
                    disabled={i === playlist.tracks.length - 1 || reorder.isPending}
                    onClick={() => move(i, i + 1)}
                    aria-label={t("library.moveDown")}
                    data-testid={`button-move-down-${tr.id}`}
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    className={iconBtn}
                    disabled={removeTrack.isPending}
                    onClick={() => removeTrack.mutate(tr.id)}
                    aria-label={t("library.removeFromPlaylist")}
                    title={t("library.removeFromPlaylist")}
                    data-testid={`button-remove-from-playlist-${tr.id}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              }
            />
          ))}
        </div>
      )}
      <PlaylistNameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title={t("library.rename")}
        initial={playlist.title}
        pending={rename.isPending}
        onSubmit={(name) => rename.mutate(name)}
      />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="bg-[#0a0a0a] border-white/10 text-white max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm text-white">{t("library.deleteConfirmTitle", { title: playlist.title })}</AlertDialogTitle>
            <AlertDialogDescription className="text-zinc-400 text-sm">{t("library.deleteConfirmDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-white/10 text-zinc-300">{t("library.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-500/80 text-white hover:bg-red-500"
              onClick={() => remove.mutate()}
              data-testid="button-confirm-delete-playlist"
            >
              {t("library.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PlaylistsTab() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: playlists = [], isLoading } = usePlaylists();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const activeId = selectedId ?? playlists[0]?.id ?? null;
  const { data: detail } = usePlaylist(activeId);

  const create = useMutation({
    mutationFn: async (title: string) =>
      (await apiRequest("POST", "/api/me/playlists", { title })).json() as Promise<{ id: number }>,
    onSuccess: (p) => {
      setCreateOpen(false);
      setSelectedId(p.id);
      void queryClient.invalidateQueries({ queryKey: PLAYLISTS_KEY });
    },
    onError: (err: Error) => {
      const { title, description } = apiMutationErrorToast(err);
      toast({ title, description, variant: "destructive" });
    },
  });

  if (isLoading) return <Loader2 className="w-6 h-6 mx-auto my-12 animate-spin text-primary" />;
  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {playlists.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setSelectedId(p.id)}
            aria-pressed={p.id === activeId}
            data-testid={`button-playlist-${p.id}`}
            className={clsx(
              "flex shrink-0 items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-bold whitespace-nowrap transition-all",
              p.id === activeId
                ? "border-primary bg-primary/15 text-primary"
                : "border-white/10 text-zinc-300 hover:border-primary/40 hover:text-white",
            )}
          >
            <ListMusic className="w-3.5 h-3.5" />
            {p.title}
            <span className="text-[11px] opacity-60">{p.trackCount}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          data-testid="button-new-playlist"
          className="flex shrink-0 items-center gap-1.5 px-3 py-2 rounded-full border border-dashed border-primary/40 text-xs font-bold text-primary whitespace-nowrap hover:bg-primary/10"
        >
          <Plus className="w-3.5 h-3.5" />
          {t("library.newPlaylist")}
        </button>
      </div>
      {playlists.length === 0 ? (
        <div className="border border-white/5 border-dashed rounded-sm p-10 text-center space-y-2">
          <ListMusic className="w-8 h-8 mx-auto text-zinc-600" />
          <p className="text-sm text-zinc-300">{t("library.emptyPlaylists")}</p>
          <p className="text-xs text-zinc-500">{t("library.emptyPlaylistsHint")}</p>
        </div>
      ) : detail ? (
        <PlaylistPanel key={detail.id} playlist={detail} onDeleted={() => setSelectedId(null)} />
      ) : (
        <Loader2 className="w-6 h-6 mx-auto my-12 animate-spin text-primary" />
      )}
      <PlaylistNameDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("library.newPlaylist")}
        pending={create.isPending}
        onSubmit={(name) => create.mutate(name)}
      />
    </div>
  );
}

export function Library() {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();
  const [tab, setTab] = useState<"saved" | "playlists">("saved");

  if (isLoading) return <Loader2 className="w-8 h-8 mx-auto my-40 animate-spin text-primary" />;
  if (!isAuthenticated) {
    return (
      <div className="py-32 text-center space-y-6">
        <Bookmark className="w-10 h-10 mx-auto text-primary" />
        <p className="text-sm text-zinc-300">{t("library.loginPrompt")}</p>
        <a
          href={getLoginUrl("/me/library")}
          className="inline-block border border-primary/30 text-primary px-6 py-3 text-xs font-bold uppercase tracking-widest rounded-sm hover:bg-primary/10 transition-all"
          data-testid="button-library-login"
        >
          {t("library.loginCta")}
        </a>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto pb-20 space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold tracking-tight text-white" data-testid="heading-library">
          {t("library.title")}
        </h1>
        <p className="text-xs text-zinc-400">{t("library.subtitle")}</p>
      </div>
      <div className="flex gap-2 border-b border-white/10" role="tablist">
        {(["saved", "playlists"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            data-testid={`tab-library-${k}`}
            className={clsx(
              "px-4 py-2 text-xs font-bold uppercase tracking-widest border-b-2 -mb-px transition-all",
              tab === k ? "border-primary text-primary" : "border-transparent text-zinc-400 hover:text-white",
            )}
          >
            {k === "saved" ? t("library.tabSaved") : t("library.tabPlaylists")}
          </button>
        ))}
      </div>
      {tab === "saved" ? <SavedTab /> : <PlaylistsTab />}
    </div>
  );
}
