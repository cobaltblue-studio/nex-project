import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bookmark, ListPlus, Plus } from "lucide-react";
import { clsx } from "clsx";
import { useTranslation } from "react-i18next";
import { apiMutationErrorToast, apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { GuestCheerModal } from "@/components/GuestCheerModal";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PLAYLISTS_KEY, SAVES_KEY, usePlaylists, useSavedTracks, type LibraryTrack } from "@/hooks/use-library";
import { MAX_PLAYLIST_TITLE_CHARS } from "@shared/library";

const btn =
  "font-bold uppercase tracking-widest transition-all border rounded-sm flex items-center justify-center gap-1 disabled:opacity-40";
const sizeCls = (compact?: boolean) =>
  compact ? "text-[11px] px-2 py-1 bg-black/30" : "text-[11px] px-3 py-2 bg-black/20";

function toastError(toast: ReturnType<typeof useToast>["toast"], err: Error) {
  if (String(err?.message ?? "").startsWith("401")) {
    void queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
  }
  const { title, description } = apiMutationErrorToast(err);
  toast({ title, description, variant: "destructive" });
}

/** 찜 (bookmark) toggle. Separate from the heart like — does not affect ranking. */
export function SaveButton({
  trackId,
  compact,
  showLabel,
  withPlaylistMenu,
}: {
  trackId: number;
  compact?: boolean;
  showLabel?: boolean;
  /** Adds the "add to playlist" menu next to the bookmark. */
  withPlaylistMenu?: boolean;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();
  const [guestOpen, setGuestOpen] = useState(false);
  const { data: saves = [] } = useSavedTracks();
  const saved = saves.some((s) => s.id === trackId);

  const mutation = useMutation({
    mutationFn: (next: boolean) => apiRequest(next ? "POST" : "DELETE", `/api/tracks/${trackId}/save`),
    onMutate: (next) => {
      queryClient.setQueryData<LibraryTrack[]>(SAVES_KEY, (prev = []) =>
        next ? [{ id: trackId } as LibraryTrack, ...prev] : prev.filter((s) => s.id !== trackId),
      );
    },
    onSuccess: (_r, next) => {
      toast(next ? { title: t("library.savedTitle"), description: t("library.savedDesc") } : { title: t("library.unsavedTitle") });
    },
    onError: (err: Error) => toastError(toast, err),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: SAVES_KEY }),
  });

  const onClick = () => {
    if (!isAuthenticated) {
      setGuestOpen(true);
      return;
    }
    if (!mutation.isPending) mutation.mutate(!saved);
  };

  const label = saved ? t("library.saved") : t("library.save");
  return (
    <>
      <GuestCheerModal open={guestOpen} onOpenChange={setGuestOpen} />
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onClick}
          aria-pressed={saved}
          aria-label={label}
          title={label}
          data-testid={`button-track-save-${trackId}`}
          className={clsx(
            btn,
            sizeCls(compact),
            saved
              ? "text-primary border-primary/40 bg-primary/10"
              : "text-zinc-400 border-white/15 hover:text-primary hover:border-primary/40",
          )}
        >
          <Bookmark className={clsx(compact ? "w-3 h-3" : "w-3.5 h-3.5", saved && "fill-current")} />
          {showLabel ? <span>{label}</span> : null}
        </button>
        {withPlaylistMenu ? <AddToPlaylistMenu trackId={trackId} compact={compact} /> : null}
      </div>
    </>
  );
}

/** Dropdown: add this track to one of my playlists, or create a new one with it. */
export function AddToPlaylistMenu({ trackId, compact }: { trackId: number; compact?: boolean }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();
  const [guestOpen, setGuestOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const { data: playlists = [] } = usePlaylists();

  const add = useMutation({
    mutationFn: (playlistId: number) => apiRequest("POST", `/api/playlists/${playlistId}/tracks`, { trackId }),
    onSuccess: (_r, playlistId) => {
      toast({ title: t("library.addedToPlaylist") });
      void queryClient.invalidateQueries({ queryKey: PLAYLISTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["/api/playlists", String(playlistId)] });
    },
    onError: (err: Error) => toastError(toast, err),
  });

  const create = useMutation({
    mutationFn: async (title: string) =>
      (await apiRequest("POST", "/api/me/playlists", { title })).json() as Promise<{ id: number }>,
    onSuccess: (p) => {
      setCreateOpen(false);
      add.mutate(p.id);
    },
    onError: (err: Error) => toastError(toast, err),
  });

  const trigger = (
    <button
      type="button"
      aria-label={t("library.addToPlaylist")}
      title={t("library.addToPlaylist")}
      data-testid={`button-add-to-playlist-${trackId}`}
      onClick={isAuthenticated ? undefined : () => setGuestOpen(true)}
      className={clsx(btn, sizeCls(compact), "text-zinc-400 border-white/15 hover:text-primary hover:border-primary/40")}
    >
      <ListPlus className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
    </button>
  );

  if (!isAuthenticated) {
    return (
      <>
        <GuestCheerModal open={guestOpen} onOpenChange={setGuestOpen} />
        {trigger}
      </>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="bg-[#0a0a0a] border-white/10 text-white min-w-[12rem]">
          <DropdownMenuLabel className="text-[11px] uppercase tracking-widest text-zinc-400">
            {t("library.addToPlaylist")}
          </DropdownMenuLabel>
          {playlists.map((p) => (
            <DropdownMenuItem
              key={p.id}
              onSelect={() => add.mutate(p.id)}
              className="text-xs cursor-pointer"
              data-testid={`menu-add-to-playlist-${p.id}`}
            >
              <span className="truncate flex-1">{p.title}</span>
              <span className="text-[11px] text-zinc-500 tabular-nums">{p.trackCount}</span>
            </DropdownMenuItem>
          ))}
          {playlists.length > 0 ? <DropdownMenuSeparator className="bg-white/10" /> : null}
          <DropdownMenuItem onSelect={() => setCreateOpen(true)} className="text-xs text-primary cursor-pointer">
            <Plus className="w-3.5 h-3.5 mr-1" />
            {t("library.newPlaylist")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PlaylistNameDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("library.newPlaylist")}
        pending={create.isPending}
        onSubmit={(name) => create.mutate(name)}
      />
    </>
  );
}

/** Small name prompt used for create + rename. */
export function PlaylistNameDialog({
  open,
  onOpenChange,
  title,
  initial = "",
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial?: string;
  pending?: boolean;
  onSubmit: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setName(initial);
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-sm bg-[#0a0a0a] border-white/10 text-white">
        <DialogHeader>
          <DialogTitle className="text-sm font-display uppercase tracking-[0.2em] text-primary">{title}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onSubmit(name.trim());
          }}
          className="space-y-4"
        >
          <input
            autoFocus
            value={name}
            maxLength={MAX_PLAYLIST_TITLE_CHARS}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("library.playlistNamePlaceholder")}
            aria-label={t("library.playlistName")}
            data-testid="input-playlist-name"
            className="w-full rounded-sm border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-primary/50"
          />
          <DialogFooter className="gap-2 sm:gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="text-xs font-bold uppercase tracking-widest text-zinc-400 px-4 py-2 border border-white/10 rounded-sm hover:bg-white/5"
            >
              {t("library.cancel")}
            </button>
            <button
              type="submit"
              disabled={pending || !name.trim()}
              data-testid="button-playlist-name-submit"
              className="text-xs font-bold uppercase tracking-widest bg-primary/15 border border-primary/40 text-primary px-4 py-2 rounded-sm hover:bg-primary/25 disabled:opacity-40"
            >
              {t("library.confirm")}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
