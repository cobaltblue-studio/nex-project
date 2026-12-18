import { ReactNode, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Home, Music, LogOut, ChevronDown, Send, Swords, ShieldCheck, Users, CircleUserRound, Sparkles, Video, TrendingUp, Radio, BarChart3, MessageSquare, Trophy, Instagram, Youtube, Bookmark } from "lucide-react";
import { clsx } from "clsx";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { isCreatorStudioRole } from "@shared/constants";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationBell } from "@/components/NotificationBell";
import { useTranslation } from "react-i18next";

interface LayoutProps {
  children: ReactNode;
}

type Profile = {
  id: number;
  username: string;
  role: string;
  country: string | null;
  followerCount?: number;
};

type UiBranchKey = "guest" | "member" | "creator" | "admin";
type UiBranchRule = {
  showLoginButton: boolean;
  showUserMenu: boolean;
  showAdminPanelNav: boolean;
  showSubmitTrackNav: boolean;
};

// UI decision table: role/auth state -> what appears in header/nav.
const UI_BRANCH_TABLE: Record<UiBranchKey, UiBranchRule> = {
  guest: {
    showLoginButton: true,
    showUserMenu: false,
    showAdminPanelNav: false,
    showSubmitTrackNav: false,
  },
  member: {
    showLoginButton: false,
    showUserMenu: true,
    showAdminPanelNav: false,
    showSubmitTrackNav: true,
  },
  creator: {
    showLoginButton: false,
    showUserMenu: true,
    showAdminPanelNav: false,
    showSubmitTrackNav: true,
  },
  admin: {
    showLoginButton: false,
    showUserMenu: true,
    showAdminPanelNav: true,
    showSubmitTrackNav: true,
  },
};

export function Layout({ children }: LayoutProps) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const { user, isAuthenticated, logout, isLoading } = useAuth();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const isUserAuthenticated = isAuthenticated;
  let returnPath = location && location.startsWith("/") ? location : "/";
  if (returnPath === "/auth" || returnPath.startsWith("/auth?")) returnPath = "/";
  const loginHref = `/auth?returnTo=${encodeURIComponent(returnPath)}`;

  const { data: profile } = useQuery<Profile>({
    queryKey: ["/api/profiles/me"],
    enabled: isUserAuthenticated,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!isUserAuthenticated) return;
    const today = new Date().toISOString().slice(0, 10);
    const key = "nex_visit_ping";
    if (sessionStorage.getItem(key) === today) return;
    void fetch("/api/activity/visit", { method: "POST", credentials: "include" })
      .then((res) => {
        if (res.ok) sessionStorage.setItem(key, today);
      })
      .catch(() => {});
  }, [isUserAuthenticated]);

  const isAdmin = user?.role === "admin";
  /** Admin 계정도 크리에이터 인사이트(본인 스냅샷) 경로를 쓸 수 있게 노출 */
  const showInsightsLink =
    isAdmin || isCreatorStudioRole(user?.role) || isCreatorStudioRole(profile?.role);
  const roleLabel = isAdmin
    ? t("layout.roleAdmin")
    : isCreatorStudioRole(user?.role)
      ? t("layout.roleCreator")
      : t("layout.roleListener");
  const uiBranch: UiBranchKey = !isUserAuthenticated
    ? "guest"
    : isAdmin
      ? "admin"
      : isCreatorStudioRole(user?.role)
        ? "creator"
        : "member";
  const ui = UI_BRANCH_TABLE[uiBranch];

  const handleLogout = async () => {
    setUserMenuOpen(false);
    logout();
  };

  const navItems = useMemo(() => {
    const core = [
      { path: "/", icon: Home, label: t("layout.nav.home") },
      { path: "/new", icon: Sparkles, label: t("layout.nav.new") },
      { path: "/music", icon: Music, label: t("layout.nav.music") },
      { path: "/music-video", icon: Video, label: t("layout.nav.musicVideo") },
      { path: "/battle", icon: Swords, label: t("layout.nav.battle") },
      { path: "/hall-of-fame", icon: Trophy, label: t("layout.nav.hallOfFame") },
      { path: "/community", icon: MessageSquare, label: t("layout.nav.community") },
      { path: "/rising", icon: TrendingUp, label: t("layout.nav.rising") },
      { path: "/creators", icon: Users, label: t("layout.nav.creators") },
      { path: "/radio", icon: Radio, label: t("layout.nav.radio") },
    ];
    const tail: { path: string; icon: typeof Home; label: string }[] = [];
    if (ui.showSubmitTrackNav) {
      tail.push({ path: "/submit-track", icon: Send, label: t("layout.nav.submitTrack") });
    }
    if (ui.showAdminPanelNav) {
      tail.push({ path: "/admin", icon: ShieldCheck, label: t("layout.nav.adminPanel") });
    }
    return [...core, ...tail];
  }, [t, ui]);

  /** Submit lives in account menu; admin panel stays in top nav for admins. */
  const desktopNavItems = useMemo(
    () => navItems.filter((item) => item.path !== "/submit-track"),
    [navItems],
  );

  const isHome = location === "/";
  const isCommunity = location === "/community" || location.startsWith("/community/");

  return (
    <div
      className={clsx(
        "min-h-screen flex flex-col relative overflow-x-hidden font-sans",
        isHome ? "bg-transparent text-white" : isCommunity ? "bg-[#DAE0E6] text-neutral-900 h-dvh overflow-hidden" : "bg-[#050505] text-white",
      )}
      data-home-atmosphere={isHome ? "on" : "off"}
    >
      {!isHome && !isCommunity ? (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-primary/5 rounded-full blur-[120px]" />
          <div className="absolute top-[20%] -right-[5%] w-[30%] h-[30%] bg-blue-500/5 rounded-full blur-[100px]" />
        </div>
      ) : null}

      <header
        className={clsx(
          "fixed top-0 left-0 right-0 h-20 border-b z-50 grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 sm:px-6 lg:px-8 xl:px-12",
          isHome
            ? "border-white/10 bg-black/20 backdrop-blur-md"
            : "border-white/5 bg-black/40 backdrop-blur-xl",
        )}
      >
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 justify-self-start text-primary font-display font-bold tracking-tighter group border-none shadow-none outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
        >
          <img
            src="/brand/nex-logo.svg"
            alt="NEX"
            width={74}
            height={30}
            className="h-6 md:h-7 w-auto"
          />
        </Link>

        <nav className="hidden md:flex items-center justify-center gap-x-2 lg:gap-x-3 xl:gap-x-4 max-w-full overflow-x-auto [scrollbar-width:thin] px-1">
          {desktopNavItems.map((item) => {
            const isActive =
              item.path === "/"
                ? location === "/"
                : location === item.path || location.startsWith(`${item.path}/`);
            return (
              <Link key={item.path} href={item.path} className={clsx(
                "text-xs xl:text-xs font-bold uppercase tracking-[0.1em] xl:tracking-[0.18em] transition-all relative py-2 whitespace-nowrap shrink-0",
                isActive ? "text-white" : "text-white/85 hover:text-white"
              )}>
                {item.label}
                {isActive && (
                  <motion.div
                    layoutId="nav-underline"
                    className="absolute bottom-0 left-0 right-0 h-px bg-primary shadow-[0_0_10px_rgba(0,240,255,1)]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0 justify-self-end gap-2 md:gap-3">
          <div className="block">
            <LanguageSwitcher />
          </div>
          {isLoading ? (
            <div
              className="h-9 min-w-[5.5rem] rounded-sm bg-white/[0.06] animate-pulse"
              aria-hidden
            />
          ) : ui.showLoginButton ? (
            <Link href={loginHref}
              data-testid="button-login"
              className="text-xs font-bold uppercase tracking-widest border border-primary/30 text-primary px-5 py-2 rounded-sm bg-primary/5 hover:bg-primary/20 transition-all whitespace-nowrap"
            >
              {t("layout.login")}
            </Link>
          ) : null}

          {/* NEX 공식 SNS: 로그인 버튼 바로 아래 네모 아이콘 */}
          <div className="absolute top-full right-4 sm:right-6 lg:right-8 xl:right-12 mt-2 flex items-center gap-1.5" data-testid="header-social">
            {([
              ["https://www.instagram.com/nexmusic.ai/", "NEX Instagram", Instagram, "bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af]"],
              ["https://www.youtube.com/@nexmusic_ai", "NEX YouTube", Youtube, "bg-[#ff0033]"],
            ] as const).map(([href, label, Icon, bg]) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}
                className={clsx("flex h-8 w-8 items-center justify-center rounded-md text-white shadow-lg shadow-black/40 transition hover:brightness-110 hover:scale-105", bg)}>
                <Icon className="h-4 w-4" aria-hidden />
              </a>
            ))}
          </div>

          {!isLoading && ui.showUserMenu && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                data-testid="button-user-menu"
                className={clsx(
                  "flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-widest border border-primary/30 text-primary rounded-sm bg-primary/5 hover:bg-primary/20 transition-all whitespace-nowrap",
                  isAdmin ? "px-2.5 py-2" : "px-4 py-2 gap-2",
                )}
                aria-expanded={userMenuOpen}
                aria-haspopup="true"
                aria-label={isAdmin ? t("layout.accountMenuAria") : t("layout.myPageMenuAria")}
              >
                <CircleUserRound className="w-4 h-4 text-primary shrink-0" />
                {!isAdmin && <span>{t("layout.myPage")}</span>}
                <ChevronDown className={clsx("w-3 h-3 text-primary/80 shrink-0 transition-transform", userMenuOpen && "rotate-180")} />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-[calc(100%+6px)] z-[60] bg-[#0A0A0A] border border-white/10 rounded-sm shadow-[0_8px_32px_rgba(0,0,0,0.6)] min-w-[220px] py-1">

                    {/* Role header */}
                    <div className={clsx(
                      "px-4 py-3 border-b border-white/5 rounded-t-sm",
                      isAdmin ? "bg-primary/5" : ""
                    )}>
                      <div className="flex items-center gap-2 min-h-[1rem]">
                        {isAdmin && <ShieldCheck className="w-3 h-3 text-primary shrink-0" strokeWidth={2} />}
                        <p
                          data-testid="text-dropdown-role"
                          className={clsx(
                            "text-xs font-black uppercase tracking-[0.12em] leading-normal",
                            isAdmin ? "text-primary" : "text-white"
                          )}
                        >
                          {roleLabel}
                        </p>
                      </div>
                      {!isAdmin && profile?.username && (
                        <p className="text-[11px] text-zinc-400 mt-0.5 lowercase tracking-wider">
                          @{profile.username}
                        </p>
                      )}
                    </div>

                    {!isAdmin && (
                      <Link
                        href="/profile/me"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        <div
                          data-testid="link-my-profile"
                          className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-zinc-300 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                        >
                          <CircleUserRound className="w-3 h-3" />
                          {t("layout.viewProfile")}
                        </div>
                      </Link>
                    )}
                    <Link
                      href="/me/library"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      <div
                        data-testid="link-my-library"
                        className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-zinc-300 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                      >
                        <Bookmark className="w-3 h-3" />
                        {t("layout.myLibrary")}
                      </div>
                    </Link>
                    {showInsightsLink && (
                      <Link
                        href="/profile/me/analytics"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        <div
                          data-testid="link-creator-analytics"
                          className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-zinc-300 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                        >
                          <BarChart3 className="w-3 h-3" />
                          {t("layout.creatorAnalytics")}
                        </div>
                      </Link>
                    )}
                    {!isAdmin && ui.showSubmitTrackNav && (
                      <Link
                        href="/submit-track"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        <div
                          data-testid="link-submit-track"
                          className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-primary hover:text-white hover:bg-primary/10 transition-all cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {t("layout.submitTrackMenu")}
                        </div>
                      </Link>
                    )}

                    {/* Admin Panel link — only for admin */}
                    {ui.showAdminPanelNav && (
                      <Link
                        href="/admin"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        <div
                          data-testid="link-admin-panel"
                          className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-primary hover:text-white hover:bg-primary/10 transition-all cursor-pointer"
                        >
                          <ShieldCheck className="w-3 h-3" />
                          {t("layout.adminPanelMenu")}
                        </div>
                      </Link>
                    )}

                    <div className={clsx("border-t border-white/5 mt-1 pt-1", isAdmin ? "" : "")}>
                      <button
                        onClick={handleLogout}
                        data-testid="button-logout"
                        className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-zinc-400 hover:text-red-400 hover:bg-red-500/5 transition-all"
                      >
                        <LogOut className="w-3 h-3" />
                        {t("layout.logout")}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <main
        className={clsx(
          "flex-1 w-full min-w-0 relative z-10",
          isCommunity ? "flex min-h-0 flex-col overflow-hidden pt-20" : "pt-28",
          isHome || isCommunity ? "px-0 md:px-0" : "px-6 md:px-12",
        )}
      >
        <div
          className={clsx(
            "min-w-0",
            isHome || isCommunity ? "max-w-none w-full" : "max-w-7xl mx-auto",
            isCommunity && "flex min-h-0 flex-1 flex-col overflow-hidden",
          )}
        >
          {children}
        </div>
      </main>

      {/* Footer — hidden on community so sidebars can stay fixed while the feed scrolls */}
      {!isCommunity ? (
      <footer className={clsx(
        "relative z-10 mt-20 mb-20 md:mb-0 border-t px-8 md:px-12 py-8",
        location === "/battle" && "battle-page-footer",
        "border-white/5 bg-black/30 backdrop-blur-sm",
      )}>
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="text-center md:text-left">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-white">© 2026 NEX</p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400 mt-0.5">{t("layout.footerTagline")}</p>
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {[
              { href: "/guide", label: t("layout.footerGuide") },
              { href: "/pricing", label: t("layout.footerPricing") },
              { href: "/live", label: "LIVE MIX" },
              { href: "/about", label: t("layout.footerAbout") },
              { href: "/partners", label: t("layout.footerPartners") },
              { href: "/data-policy", label: t("layout.footerDataPolicy") },
              { href: "/chart-methodology", label: t("layout.footerMethodology") },
              ...(ui.showSubmitTrackNav ? [{ href: "/submit-track", label: t("layout.footerSubmit") }] as const : []),
              { href: "mailto:d9ckoblack@gmail.com", label: t("layout.footerContact") },
            ].map(({ href, label }) => (
              href.startsWith("mailto:") ? (
                <a
                  key={label}
                  href={href}
                  className="text-[11px] font-bold uppercase tracking-widest text-zinc-400 hover:text-primary transition-colors"
                >
                  {label}
                </a>
              ) : (
                <Link
                  key={label}
                  href={href}
                  className="text-[11px] font-bold uppercase tracking-widest text-zinc-400 hover:text-primary transition-colors"
                >
                  {label}
                </Link>
              )
            ))}
          </nav>
        </div>
      </footer>
      ) : null}

      <nav className="mobile-bottom-nav md:hidden fixed bottom-0 left-0 right-0 h-20 border-t border-white/5 bg-black/80 backdrop-blur-2xl z-50 flex items-center overflow-x-auto px-1 [scrollbar-width:none]">
        {navItems.map((item) => {
          const isActive = location === item.path;
          return (
            <Link key={item.path} href={item.path} className={clsx(
              "flex w-[70px] shrink-0 flex-col items-center gap-1.5 transition-all",
              isActive ? "text-primary" : "text-zinc-400"
            )}>
              <item.icon className="w-5 h-5" />
              <span className="whitespace-nowrap text-center text-[11px] font-semibold">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
