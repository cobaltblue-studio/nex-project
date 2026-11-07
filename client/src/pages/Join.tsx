import { motion } from "framer-motion";
import { ArrowRight, Headphones, Swords, Trophy } from "lucide-react";
import { Link } from "wouter";
import { buildApiUrl } from "@/lib/apiOrigin";

const steps = [
  {
    title: "Submit a public track",
    body: "Sign in, add the track information requested by NEX, and submit a playable public source. Submissions are reviewed against current service rules.",
    icon: Headphones,
  },
  {
    title: "Enter the battle pool",
    body: "Approved audio tracks can appear in head-to-head battles. Listeners compare the fixed highlight sections and choose the track they prefer.",
    icon: Swords,
  },
  {
    title: "Build a public record",
    body: "Battle results, counted plays and other published engagement signals contribute to the chart. Entry, position and earnings are never guaranteed.",
    icon: Trophy,
  },
];

export function Join() {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-12 pb-12">
      <section className="text-center space-y-6 pt-8">
        <div className="inline-block px-4 py-1.5 rounded-full border border-primary/20 bg-primary/5 text-primary text-[10px] font-bold uppercase tracking-[0.2em]">
          Creator entry
        </div>
        <h1 className="text-4xl md:text-7xl font-display font-bold text-white tracking-tighter leading-tight">
          PUT YOUR AI MUSIC<br /><span className="text-primary">IN THE ARENA</span>
        </h1>
        <p className="text-zinc-400 max-w-2xl mx-auto text-base md:text-lg leading-relaxed">
          NEX gives AI music creators a place to submit a track, meet listeners through direct comparison, and build a visible performance history.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
          <a href={buildApiUrl("/api/auth/login")} className="w-full sm:w-auto flex items-center justify-center gap-3 bg-primary text-black font-bold uppercase tracking-widest px-10 py-4 rounded-sm hover:brightness-110 active:scale-95 transition-all">
            Sign in to submit <ArrowRight className="w-4 h-4" />
          </a>
          <Link href="/battle" className="w-full sm:w-auto text-zinc-300 hover:text-white font-bold uppercase tracking-widest text-sm px-8 py-4 transition-colors">
            Experience a battle
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="How to submit AI music to NEX">
        {steps.map((step, index) => (
          <motion.article key={step.title} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.08 }} className="p-7 border border-white/10 bg-white/[0.03] rounded-sm">
            <step.icon className="w-7 h-7 text-primary mb-5" />
            <p className="text-[10px] text-zinc-600 font-bold tracking-[0.3em] mb-2">0{index + 1}</p>
            <h2 className="text-lg text-white font-bold mb-3">{step.title}</h2>
            <p className="text-sm text-zinc-400 leading-7">{step.body}</p>
          </motion.article>
        ))}
      </section>

      <section className="border border-primary/20 bg-primary/5 rounded-sm p-7 md:p-10 space-y-4">
        <h2 className="text-xl text-white font-bold">Before you submit</h2>
        <ul className="grid md:grid-cols-2 gap-3 text-sm text-zinc-300 leading-6 list-disc pl-5">
          <li>Use a source that listeners can play publicly.</li>
          <li>Submit only music you are authorized to share.</li>
          <li>Describe the creator and AI tool accurately.</li>
          <li>Playback can depend on the external provider.</li>
        </ul>
        <p className="text-xs text-zinc-500">NEX may review, hold or decline a submission under its current service and integrity rules.</p>
      </section>
    </motion.div>
  );
}
