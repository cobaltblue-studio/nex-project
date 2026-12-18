import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Switch, Route } from "wouter";
import { lazy, Suspense, type ComponentType } from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";

// Components
import { Layout } from "@/components/Layout";
import { OnboardingModal } from "@/components/OnboardingModal";
import { CountrySelectModal } from "@/components/CountrySelectModal";

import { SearchDocumentSync } from "@/components/SearchDocumentSync";
import { AnalyticsBootstrap } from "@/components/AnalyticsBootstrap";

function lazyNamed<T extends Record<string, unknown>>(loader: () => Promise<T>, name: keyof T) {
  return lazy(async () => ({ default: (await loader())[name] as ComponentType }));
}

const Home = lazyNamed(() => import("@/pages/Home"), "Home");
const Join = lazyNamed(() => import("@/pages/Join"), "Join");
const CreatorList = lazyNamed(() => import("@/pages/CreatorList"), "CreatorList");
const ProfileMe = lazyNamed(() => import("@/pages/ProfileMe"), "ProfileMe");
const CreatorAnalytics = lazyNamed(() => import("@/pages/CreatorAnalytics"), "CreatorAnalytics");
const TrackDetail = lazyNamed(() => import("@/pages/WorkDetail"), "TrackDetail");
/** /ko/track/:id — the Korean-language URL of a track page (search engines index it separately). */
function KoTrackDetail() {
  const { i18n } = useTranslation();
  useEffect(() => {
    if (!i18n.language?.startsWith("ko")) void i18n.changeLanguage("ko");
  }, [i18n]);
  return <TrackDetail />;
}
const MVDetail = lazyNamed(() => import("@/pages/MVDetail"), "MVDetail");
const UploadTrack = lazyNamed(() => import("@/pages/UploadTrack"), "UploadTrack");
const MyTracks = lazyNamed(() => import("@/pages/MyTracks"), "MyTracks");
const Library = lazyNamed(() => import("@/pages/Library"), "Library");
const Battle = lazyNamed(() => import("@/pages/Battle"), "Battle");
const Rising = lazyNamed(() => import("@/pages/Rising"), "Rising");
const Music = lazyNamed(() => import("@/pages/Music"), "Music");
const New = lazyNamed(() => import("@/pages/New"), "New");
const MusicVideo = lazyNamed(() => import("@/pages/MusicVideo"), "MusicVideo");
const SubmitTrack = lazy(() => import("@/pages/SubmitTrack"));
const AdminPanel = lazy(() => import("@/pages/AdminPanel"));
const AdminLogin = lazy(() => import("@/pages/AdminLogin"));
const NexRadio = lazy(() => import("@/pages/Radio"));
const Community = lazy(() => import("@/pages/Community"));
const About = lazy(() => import("@/pages/About"));
const Partners = lazy(() => import("@/pages/Partners"));
const DataPolicy = lazy(() => import("@/pages/DataPolicy"));
const ChartMethodology = lazy(() => import("@/pages/ChartMethodology"));
const Auth = lazy(() => import("@/pages/Auth"));
const HallOfFame = lazyNamed(() => import("@/pages/HallOfFame"), "HallOfFame");
const Season = lazyNamed(() => import("@/pages/Season"), "Season");
const BattleReport = lazyNamed(() => import("@/pages/BattleReport"), "BattleReport");
const Guide = lazyNamed(() => import("@/pages/Guide"), "Guide");
const Live = lazyNamed(() => import("@/pages/Live"), "Live");
const NotFound = lazy(() => import("@/pages/not-found"));

function Router() {
  return (
    <Layout>
      <Suspense fallback={<div className="min-h-[45vh] flex items-center justify-center text-xs uppercase tracking-[0.14em] text-zinc-400">Loading NEX</div>}>
       <Switch>
        <Route path="/" component={Home} />
        <Route path="/join" component={Join} />
        <Route path="/auth" component={Auth} />
        <Route path="/new" component={New} />
        <Route path="/music" component={Music} />
        <Route path="/music-video" component={MusicVideo} />
        <Route path="/creators" component={CreatorList} />
        <Route path="/submit" component={SubmitTrack} />
        <Route path="/upload" component={UploadTrack} />
        <Route path="/my-tracks" component={MyTracks} />
        <Route path="/me/library" component={Library} />
        <Route path="/profile" component={CreatorList} />
        <Route path="/profile/me" component={ProfileMe} />
        <Route path="/profile/me/analytics" component={CreatorAnalytics} />
        <Route path="/profile/:name" component={ProfileMe} />
        <Route path="/battle" component={Battle} />
        <Route path="/rising" component={Rising} />
        <Route path="/community/:id" component={Community} />
        <Route path="/community" component={Community} />
        <Route path="/submit-track" component={SubmitTrack} />
        <Route path="/radio" component={NexRadio} />
        <Route path="/admin" component={AdminPanel} />
        <Route path="/admin-login" component={AdminLogin} />
        <Route path="/about" component={About} />
        <Route path="/partners" component={Partners} />
        <Route path="/data-policy" component={DataPolicy} />
        <Route path="/chart-methodology" component={ChartMethodology} />
        <Route path="/track/:id/report" component={BattleReport} />
        <Route path="/track/:id" component={TrackDetail} />
        <Route path="/ko/track/:id" component={KoTrackDetail} />
        <Route path="/hall-of-fame" component={HallOfFame} />
        <Route path="/season" component={Season} />
        <Route path="/guide" component={Guide} />
        <Route path="/pricing" component={Guide} />
        <Route path="/live" component={Live} />
        <Route path="/mv/:id" component={MVDetail} />
        <Route component={NotFound} />
       </Switch>
      </Suspense>
      <OnboardingModal />
      <CountrySelectModal />
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AnalyticsBootstrap />
        <SearchDocumentSync />
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

