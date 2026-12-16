import { HandHeart } from "lucide-react";
import { useTranslation } from "react-i18next";

/** External tip page the creator set on their profile. Money goes straight to the creator; NEX takes nothing. */
export function SupportLink({ url, className = "", testId }: { url?: string | null; className?: string; testId?: string }) {
  const ko = Boolean(useTranslation().i18n.language?.startsWith("ko"));
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      onClick={(e) => e.stopPropagation()}
      data-testid={testId}
      className={`inline-flex items-center gap-1 rounded-full bg-arena px-3 py-1 text-xs font-bold text-[hsl(var(--nex-on-wow))] hover:brightness-110 ${className}`}
    >
      <HandHeart className="h-3.5 w-3.5" aria-hidden /> {ko ? "이 크리에이터 후원하기" : "Support this creator"}
    </a>
  );
}
