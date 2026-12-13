/**
 * Retro desk + radio scene behind NEX Radio while on air.
 * Pure SVG + CSS keyframes (no assets). The window shows a looping scene per genre.
 */
type Palette = { wall: [string, string]; glow: string; dial: string; beat: number };

const PALETTES: Record<string, Palette> = {
  all: { wall: ["#14182b", "#0a0c16"], glow: "#ffb347", dial: "#ffcf73", beat: 0.6 },
  Pop: { wall: ["#2a1630", "#120a18"], glow: "#ff9ec4", dial: "#ffd0e2", beat: 0.55 },
  Dance: { wall: ["#1c1236", "#0a0718"], glow: "#b48cff", dial: "#d9c7ff", beat: 0.47 },
  Rock: { wall: ["#2a1010", "#110606"], glow: "#ff6a3d", dial: "#ffb08a", beat: 0.5 },
  "Hip-Hop & Rap": { wall: ["#101a26", "#070b12"], glow: "#ffc24a", dial: "#ffe09a", beat: 0.7 },
  Funk: { wall: ["#2b1a0c", "#130b05"], glow: "#ff9f1c", dial: "#ffd27a", beat: 0.55 },
  "Lo-Fi & Chill": { wall: ["#0f2224", "#071113"], glow: "#7fd1c7", dial: "#c8f1ea", beat: 0.8 },
};

const n = (count: number) => Array.from({ length: count }, (_, i) => i);
const W = 640;
const H = 380;

function WindowScene({ genre }: { genre: string }) {
  switch (genre) {
    case "Pop":
      return (
        <>
          <rect width={W} height={H} fill="url(#rs-pop)" />
          <circle cx={430} cy={250} r={70} fill="#ffe3b0" opacity={0.9} />
          {n(12).map((i) => (
            <circle key={i} className="rs-rise" cx={(i * 83) % 620 + 10} cy={H + 30} r={8 + (i % 4) * 6}
              fill={i % 2 ? "#ffffff" : "#ffb6d5"} opacity={0.35}
              style={{ animationDuration: `${8 + (i % 5) * 1.6}s`, animationDelay: `${-(i * 1.3)}s` }} />
          ))}
        </>
      );
    case "Dance":
      return (
        <>
          <rect width={W} height={H} fill="#140a2a" />
          {["#ff4fd8", "#4fd8ff", "#b4ff4f", "#ffd84f"].map((c, i) => (
            <polygon key={c} className="rs-sweep" points={`${300 + i * 12},${H} ${200 + i * 60},0 ${240 + i * 60},0`}
              fill={c} opacity={0.35} style={{ animationDelay: `${-i * 0.9}s`, animationDuration: `${3 + i * 0.6}s` }} />
          ))}
          {n(18).map((i) => (
            <circle key={i} className="rs-flash" cx={(i * 71) % 620 + 10} cy={(i * 37) % 200 + 20} r={3}
              fill="#fff" style={{ animationDelay: `${(i * 0.17) % 1.2}s` }} />
          ))}
          <circle cx={320} cy={60} r={34} fill="#cfd3e6" opacity={0.85} />
          <circle className="rs-spin" cx={320} cy={60} r={34} fill="none" stroke="#fff" strokeDasharray="4 7" strokeWidth={6} opacity={0.6} />
        </>
      );
    case "Rock":
      return (
        <>
          <rect width={W} height={H} fill="#170707" />
          {[["#ff3b1f", 140], ["#ffb21f", 320], ["#ff3b1f", 500]].map(([c, x], i) => (
            <polygon key={i} className="rs-swing" points={`${x},0 ${Number(x) - 110},${H} ${Number(x) + 110},${H}`}
              fill={String(c)} opacity={0.22} style={{ animationDelay: `${-i * 1.1}s` }} />
          ))}
          {n(5).map((i) => (
            <ellipse key={i} className="rs-drift" cx={i * 150} cy={H - 40 - (i % 2) * 30} rx={140} ry={34}
              fill="#d9c9c4" opacity={0.12} style={{ animationDelay: `${-i * 3}s` }} />
          ))}
          <rect y={H - 30} width={W} height={30} fill="#0a0303" />
        </>
      );
    case "Hip-Hop & Rap":
      return (
        <>
          <rect width={W} height={H} fill="url(#rs-night)" />
          <circle cx={520} cy={70} r={30} fill="#f4ecd0" opacity={0.9} />
          {n(3).map((i) => (
            <ellipse key={i} className="rs-cloud" cx={-100} cy={50 + i * 40} rx={90} ry={16} fill="#2a3550" opacity={0.7}
              style={{ animationDelay: `${-i * 9}s` }} />
          ))}
          {n(11).map((i) => {
            const w = 44 + (i % 3) * 14;
            const h = 110 + ((i * 47) % 150);
            const x = i * 60 - 10;
            return (
              <g key={i}>
                <rect x={x} y={H - h} width={w} height={h} fill="#0b111c" />
                {n(Math.floor(h / 26)).map((r) =>
                  n(2).map((c) => (
                    <rect key={`${r}-${c}`} className="rs-blink" x={x + 9 + c * (w / 2 - 4)} y={H - h + 12 + r * 26} width={8} height={10}
                      fill="#ffcf5a" style={{ animationDelay: `${((i * 7 + r * 3 + c) % 11) * 0.7}s` }} />
                  )),
                )}
              </g>
            );
          })}
        </>
      );
    case "Funk":
      return (
        <>
          <rect width={W} height={H} fill="#3a1a08" />
          <circle cx={320} cy={210} r={120} fill="#ffb627" />
          {["#ff7b00", "#d94a00", "#8f2d00", "#ffcf4d"].map((c, i) => (
            <path key={c} className="rs-wave" fill={c}
              d={`M0 ${230 + i * 38} ${n(9).map((k) => `Q ${k * 160 + 40} ${200 + i * 38} ${k * 160 + 80} ${230 + i * 38} T ${k * 160 + 160} ${230 + i * 38}`).join(" ")} V ${H} H 0 Z`}
              style={{ animationDuration: `${6 + i * 2}s` }} />
          ))}
        </>
      );
    case "Lo-Fi & Chill":
      return (
        <>
          <rect width={W} height={H} fill="url(#rs-rain)" />
          {n(9).map((i) => (
            <rect key={i} x={i * 74} y={H - 90 - ((i * 31) % 70)} width={60} height={200} fill="#163236" opacity={0.8} />
          ))}
          {n(9).map((i) => (
            <rect key={`w${i}`} x={i * 74 + 22} y={H - 70 - ((i * 31) % 70)} width={8} height={8} fill="#ffd9a0" opacity={0.55} />
          ))}
          {n(40).map((i) => (
            <line key={`r${i}`} className="rs-rainfall" x1={(i * 53) % 660} y1={-40} x2={(i * 53) % 660 - 8} y2={-10}
              stroke="#bfe9ff" strokeWidth={1.4} opacity={0.5}
              style={{ animationDelay: `${-((i * 0.137) % 1.1)}s`, animationDuration: `${0.9 + (i % 4) * 0.12}s` }} />
          ))}
        </>
      );
    default:
      return (
        <>
          <rect width={W} height={H} fill="url(#rs-night)" />
          <path className="rs-wave" d={`M0 150 ${n(9).map((k) => `Q ${k * 160 + 40} 90 ${k * 160 + 80} 150 T ${k * 160 + 160} 150`).join(" ")} V 230 H 0 Z`}
            fill="#3dffb0" opacity={0.16} style={{ animationDuration: "18s" }} />
          {n(26).map((i) => (
            <circle key={i} className="rs-flash" cx={(i * 97) % 620 + 10} cy={(i * 41) % 240 + 10} r={i % 3 ? 1.4 : 2.2}
              fill="#fff" style={{ animationDuration: `${2 + (i % 4)}s`, animationDelay: `${(i * 0.31) % 3}s` }} />
          ))}
          <rect y={H - 60} width={W} height={60} fill="#070a14" />
        </>
      );
  }
}

export function RadioStage({ genre }: { genre: string | null }) {
  const key = genre && PALETTES[genre] ? genre : "all";
  const p = PALETTES[key];
  return (
    <div className="rs absolute inset-0" aria-hidden style={{ ["--rs-beat" as string]: `${p.beat}s` }}>
      <style>{CSS}</style>
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
        <defs>
          <linearGradient id="rs-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={p.wall[0]} />
            <stop offset="1" stopColor={p.wall[1]} />
          </linearGradient>
          <linearGradient id="rs-desk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7a4a26" />
            <stop offset="1" stopColor="#3b2212" />
          </linearGradient>
          <linearGradient id="rs-wood" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a8662f" />
            <stop offset="1" stopColor="#5c3215" />
          </linearGradient>
          <linearGradient id="rs-pop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff8fb8" />
            <stop offset="1" stopColor="#ffc89a" />
          </linearGradient>
          <linearGradient id="rs-night" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0b1230" />
            <stop offset="1" stopColor="#25325c" />
          </linearGradient>
          <linearGradient id="rs-rain" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2c5257" />
            <stop offset="1" stopColor="#7aa6a0" />
          </linearGradient>
          <radialGradient id="rs-lamp" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor={p.glow} stopOpacity="0.45" />
            <stop offset="1" stopColor={p.glow} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="rs-grill" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#3a2a1f" />
            <stop offset="1" stopColor="#1c130d" />
          </radialGradient>
          <clipPath id="rs-win"><rect width={W} height={H} rx="6" /></clipPath>
        </defs>

        {/* wall */}
        <rect width="1600" height="900" fill="url(#rs-wall)" />

        {/* window with the genre loop */}
        <g transform="translate(150 70)">
          <rect x="-22" y="-22" width={W + 44} height={H + 44} rx="10" fill="#2b1b10" />
          <g clipPath="url(#rs-win)"><WindowScene genre={key} /></g>
          <rect x={W / 2 - 6} y="0" width="12" height={H} fill="#2b1b10" />
          <rect x="0" y={H / 2 - 6} width={W} height="12" fill="#2b1b10" />
          <rect x="-34" y={H + 14} width={W + 68} height="18" rx="4" fill="#3a2414" />
        </g>

        {/* lamp glow */}
        <ellipse className="rs-lamp" cx="1230" cy="470" rx="520" ry="360" fill="url(#rs-lamp)" />

        {/* desk */}
        <rect y="610" width="1600" height="290" fill="url(#rs-desk)" />
        <rect y="600" width="1600" height="22" fill="#8d5a30" />
        {n(6).map((i) => (
          <path key={i} d={`M0 ${660 + i * 40} C 400 ${650 + i * 40}, 900 ${675 + i * 40}, 1600 ${655 + i * 40}`} stroke="#000" strokeOpacity="0.12" fill="none" strokeWidth="3" />
        ))}

        {/* mug with steam */}
        <g transform="translate(905 505)">
          {n(3).map((i) => (
            <path key={i} className="rs-steam" d={`M${18 + i * 16} -10 c -10 -18, 10 -30, 0 -50`} stroke="#fff" strokeOpacity="0.35" strokeWidth="5" fill="none" strokeLinecap="round"
              style={{ animationDelay: `${-i * 0.9}s` }} />
          ))}
          <rect x="0" y="0" width="70" height="88" rx="10" fill="#d8d1c4" />
          <path d="M70 18 q34 4 26 30 q-6 20 -26 18" stroke="#d8d1c4" strokeWidth="10" fill="none" />
          <rect x="0" y="22" width="70" height="14" fill={p.glow} opacity="0.8" />
        </g>

        {/* cassettes */}
        <g transform="translate(1440 540)">
          {n(3).map((i) => (
            <g key={i} transform={`translate(${i * 6} ${-i * 26})`}>
              <rect width="120" height="26" rx="3" fill={["#e8e1d0", "#2b2b2b", "#c44d2b"][i]} />
              <rect x="10" y="6" width="100" height="10" rx="2" fill="#000" opacity="0.25" />
            </g>
          ))}
        </g>

        {/* radio */}
        <g transform="translate(1010 300)">
          <g className="rs-antenna"><line x1="330" y1="10" x2="440" y2="-160" stroke="#c9c9c9" strokeWidth="6" strokeLinecap="round" /><circle cx="440" cy="-160" r="8" fill="#c9c9c9" /></g>
          <path d="M120 0 q0 -60 60 -60 h80 q60 0 60 60" stroke="#3a2414" strokeWidth="14" fill="none" />
          <rect x="0" y="0" width="440" height="300" rx="34" fill="url(#rs-wood)" />
          <rect x="14" y="14" width="412" height="272" rx="24" fill="none" stroke="#000" strokeOpacity="0.25" strokeWidth="3" />
          {/* speaker */}
          <g className="rs-speaker">
            <circle cx="130" cy="140" r="96" fill="url(#rs-grill)" stroke="#d9b47a" strokeWidth="6" />
            {n(9).map((i) => (
              <line key={i} x1={130 - Math.sqrt(96 * 96 - (i * 20 - 80) ** 2) + 8} y1={140 + i * 20 - 80} x2={130 + Math.sqrt(96 * 96 - (i * 20 - 80) ** 2) - 8} y2={140 + i * 20 - 80}
                stroke="#d9b47a" strokeOpacity="0.55" strokeWidth="4" />
            ))}
          </g>
          {/* dial */}
          <rect x="250" y="56" width="160" height="96" rx="12" fill={p.dial} className="rs-dial" />
          {n(13).map((i) => (
            <line key={i} x1={262 + i * 11} y1="70" x2={262 + i * 11} y2={i % 3 ? 80 : 88} stroke="#3a2414" strokeWidth="2" />
          ))}
          <text x="262" y="132" fontSize="16" fontFamily="monospace" fill="#3a2414">88  96  104 MHz</text>
          <rect className="rs-needle" x="300" y="62" width="4" height="84" fill="#c0262b" />
          {/* knobs */}
          {[285, 375].map((x, i) => (
            <g key={x} className="rs-knob" style={{ animationDelay: `${-i * 2}s` }}>
              <circle cx={x} cy="220" r="30" fill="#e9dcc0" stroke="#3a2414" strokeWidth="4" />
              <rect x={x - 3} y="194" width="6" height="22" rx="3" fill="#3a2414" />
            </g>
          ))}
          <circle className="rs-onair" cx="330" cy="270" r="7" fill="#ff3b3b" />
          <rect x="40" y="300" width="40" height="12" rx="4" fill="#2b1b10" />
          <rect x="360" y="300" width="40" height="12" rx="4" fill="#2b1b10" />
          {/* notes */}
          {["♪", "♫", "♪"].map((c, i) => (
            <text key={i} className="rs-note" x={110 + i * 40} y="20" fontSize="44" fill={p.glow} style={{ animationDelay: `${-i * 1.3}s` }}>{c}</text>
          ))}
        </g>
      </svg>
    </div>
  );
}

const CSS = `
.rs svg *{transform-box:fill-box}
.rs .rs-rise{animation:rs-rise 10s linear infinite}
@keyframes rs-rise{from{transform:translateY(0)}to{transform:translateY(-460px)}}
.rs .rs-sweep{transform-origin:50% 100%;animation:rs-sweep 3s ease-in-out infinite alternate}
@keyframes rs-sweep{from{transform:rotate(-28deg)}to{transform:rotate(28deg)}}
.rs .rs-swing{transform-origin:50% 0%;animation:rs-sweep 4s ease-in-out infinite alternate}
.rs .rs-flash{animation:rs-flash 1.2s ease-in-out infinite}
@keyframes rs-flash{0%,100%{opacity:.1}50%{opacity:1}}
.rs .rs-spin{transform-origin:50% 50%;animation:rs-spin 6s linear infinite}
@keyframes rs-spin{to{transform:rotate(360deg)}}
.rs .rs-drift{animation:rs-drift 12s ease-in-out infinite alternate}
@keyframes rs-drift{from{transform:translateX(-60px)}to{transform:translateX(60px)}}
.rs .rs-cloud{animation:rs-cloud 28s linear infinite}
@keyframes rs-cloud{from{transform:translateX(0)}to{transform:translateX(860px)}}
.rs .rs-blink{animation:rs-blink 7s steps(1) infinite}
@keyframes rs-blink{0%,62%{opacity:.85}63%,100%{opacity:.15}}
.rs .rs-wave{animation:rs-wave 8s linear infinite}
@keyframes rs-wave{from{transform:translateX(0)}to{transform:translateX(-160px)}}
.rs .rs-rainfall{animation:rs-rain 1s linear infinite}
@keyframes rs-rain{from{transform:translate(0,0)}to{transform:translate(-40px,440px)}}
.rs .rs-lamp{animation:rs-lamp 5s ease-in-out infinite}
@keyframes rs-lamp{0%,100%{opacity:.85}50%{opacity:1}}
.rs .rs-steam{animation:rs-steam 2.7s ease-out infinite}
@keyframes rs-steam{from{transform:translateY(0);opacity:0}30%{opacity:1}to{transform:translateY(-40px);opacity:0}}
.rs .rs-antenna{transform-origin:0% 100%;animation:rs-ant 4s ease-in-out infinite alternate}
@keyframes rs-ant{from{transform:rotate(-2deg)}to{transform:rotate(2deg)}}
.rs .rs-speaker{transform-origin:50% 50%;animation:rs-beat var(--rs-beat) ease-out infinite}
@keyframes rs-beat{0%{transform:scale(1.035)}60%,100%{transform:scale(1)}}
.rs .rs-dial{animation:rs-lamp 3s ease-in-out infinite}
.rs .rs-needle{animation:rs-needle 9s ease-in-out infinite alternate}
@keyframes rs-needle{from{transform:translateX(-24px)}to{transform:translateX(70px)}}
.rs .rs-knob{transform-origin:50% 50%;animation:rs-knob 9s ease-in-out infinite alternate}
@keyframes rs-knob{from{transform:rotate(-40deg)}to{transform:rotate(60deg)}}
.rs .rs-onair{animation:rs-flash 1.6s ease-in-out infinite}
.rs .rs-note{opacity:0;animation:rs-note 4s ease-out infinite}
@keyframes rs-note{0%{transform:translate(0,0);opacity:0}15%{opacity:.9}100%{transform:translate(-50px,-150px) rotate(-15deg);opacity:0}}
@media (prefers-reduced-motion:reduce){.rs svg *{animation:none!important}}
`;
