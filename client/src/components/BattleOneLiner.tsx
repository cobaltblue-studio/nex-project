import { useState } from "react";
import { useTranslation } from "react-i18next";
import { apiRequest, queryClient } from "@/lib/queryClient";

/** After a vote: one line on why you picked it, posted as a comment on that track. */
export function BattleOneLiner({ trackId, title }: { trackId: number; title: string }) {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  if (state === "done")
    return <p className="text-sm text-verdict">{ko ? "코멘트가 곡 페이지에 올라갔어요." : "Posted on the track page."}</p>;
  const send = async () => {
    if (!text.trim() || state === "sending") return;
    setState("sending");
    try {
      await apiRequest("POST", `/api/tracks/${trackId}/comments`, { content: text.trim() });
      void queryClient.invalidateQueries({ queryKey: [`/api/tracks/${trackId}/comments`] });
      setState("done");
    } catch {
      setState("error");
    }
  };
  return (
    <form
      className="mx-auto flex w-full max-w-md gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 120))}
        placeholder={ko ? `「${title}」을 고른 이유 한 줄` : `One line on why you picked "${title}"`}
        className="min-w-0 flex-1 rounded-full border border-white/15 bg-black/40 px-4 py-2 text-sm text-white placeholder:text-zinc-500"
        data-testid="battle-one-liner"
      />
      <button type="submit" disabled={!text.trim() || state === "sending"} className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
        {ko ? "남기기" : "Post"}
      </button>
      {state === "error" ? <span className="self-center text-xs text-red-400">{ko ? "실패" : "Failed"}</span> : null}
    </form>
  );
}
