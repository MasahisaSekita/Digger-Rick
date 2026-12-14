import type { CauseOfEnd } from '../game/types';

interface DeathIllustrationProps {
  cause: CauseOfEnd;
}

export function DeathIllustration({ cause }: DeathIllustrationProps) {
  return (
    <div className="death-art-frame" aria-hidden="true">
      <svg viewBox="0 0 240 116" className="death-art-svg">
        <defs>
          <linearGradient id="cardBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#141926" />
            <stop offset="100%" stopColor="#090c12" />
          </linearGradient>
          <linearGradient id="beamCone" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(250, 204, 21, 0.55)" />
            <stop offset="100%" stopColor="rgba(239, 68, 68, 0.08)" />
          </linearGradient>
          <radialGradient id="boomGlow" cx="50%" cy="60%" r="55%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#f97316" />
            <stop offset="100%" stopColor="rgba(220, 38, 38, 0)" />
          </radialGradient>
        </defs>

        <rect width="240" height="116" rx="10" fill="url(#cardBg)" />

        {cause === 'spotlight' && (
          <g>
            {/* Spotlight beam pinning Rick */}
            <polygon points="88,0 152,0 198,116 42,116" fill="url(#beamCone)" />
            {/* Mobster silhouettes at top */}
            <circle cx="92" cy="14" r="8" fill="#05070c" />
            <rect x="80" y="7" width="24" height="3" fill="#05070c" />
            <circle cx="148" cy="14" r="8" fill="#05070c" />
            <rect x="136" y="7" width="24" height="3" fill="#05070c" />
            {/* Rick with hands up */}
            <rect x="108" y="66" width="24" height="28" rx="6" fill="#334155" />
            <circle cx="120" cy="54" r="10" fill="#e2b89b" />
            <ellipse cx="120" cy="44" rx="12" ry="4.5" fill="#475569" />
            <rect x="114" y="55" width="12" height="3.5" fill="#cbd5e1" />
            {/* Arms raised */}
            <path d="M108 72 L94 52 M132 72 L146 52" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
            {/* Dropped shovel on ground */}
            <path d="M148 98 L174 88" stroke="#92400e" strokeWidth="3.5" strokeLinecap="round" />
            <polygon points="174,84 184,88 176,94" fill="#cbd5e1" />
            <text x="120" y="34" textAnchor="middle" fill="#f87171" fontSize="11" fontWeight="900">
              FREEZE!
            </text>
          </g>
        )}

        {cause === 'tommy_gun' && (
          <g>
            {/* Midnight moonlit cemetery lawn */}
            <circle cx="40" cy="24" r="12" fill="rgba(241, 245, 249, 0.8)" />
            <rect x="0" y="88" width="240" height="28" fill="#1d3522" />
            <rect x="0" y="93" width="240" height="23" fill="#4e311d" />
            {/* Mobster firing Tommy gun from the right */}
            <g transform="translate(182, 88)">
              <rect x="-12" y="-36" width="24" height="36" rx="5" fill="#05070c" />
              <circle cx="0" cy="-44" r="8" fill="#05070c" />
              <rect x="-13" y="-50" width="26" height="3" fill="#05070c" />
              <rect x="-8" y="-57" width="16" height="8" fill="#05070c" />
              {/* Tommy gun & drum magazine */}
              <rect x="-32" y="-26" width="26" height="4.5" fill="#1e293b" />
              <circle cx="-18" cy="-19" r="5" fill="#0f172a" />
              {/* Muzzle flash */}
              <polygon
                points="-33,-24 -44,-31 -40,-24 -48,-22 -40,-19 -44,-13 -33,-21"
                fill="#fde047"
              />
            </g>
            {/* Tracer streaks & brass shell casings */}
            <path
              d="M134 64 L78 72 M136 68 L84 82 M132 61 L70 58"
              stroke="#fef08a"
              strokeWidth="2"
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
            <rect x="150" y="54" width="4" height="2" rx="0.5" fill="#fbbf24" transform="rotate(-25 150 54)" />
            <rect x="158" y="48" width="4" height="2" rx="0.5" fill="#fbbf24" transform="rotate(35 158 48)" />
            {/* Rick's dropped flat cap & shovel by the untouched turf */}
            <ellipse cx="64" cy="84" rx="13" ry="5" fill="#475569" transform="rotate(-14 64 84)" />
            <path d="M24 94 L52 80" stroke="#92400e" strokeWidth="3.5" strokeLinecap="round" />
            <polygon points="50,76 61,77 54,85" fill="#cbd5e1" />
            <text x="96" y="34" textAnchor="middle" fill="#fb7185" fontSize="11.5" fontWeight="900">
              RAT-A-TAT!!
            </text>
          </g>
        )}

        {cause === 'cave_in' && (
          <g>
            {/* Ropes & rappelling mobsters descending from overhead */}
            <line x1="68" y1="0" x2="68" y2="30" stroke="#94a3b8" strokeWidth="2" />
            <line x1="172" y1="0" x2="172" y2="26" stroke="#94a3b8" strokeWidth="2" />
            <g transform="translate(68, 30)">
              <rect x="-10" y="-12" width="20" height="22" rx="4" fill="#05070c" />
              <circle cx="0" cy="-16" r="7" fill="#05070c" />
              <rect x="-11" y="-21" width="22" height="3" fill="#05070c" />
              <line x1="6" y1="2" x2="20" y2="16" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
              <circle cx="22" cy="18" r="4" fill="#fde047" />
            </g>
            <g transform="translate(172, 26)">
              <rect x="-10" y="-12" width="20" height="22" rx="4" fill="#05070c" />
              <circle cx="0" cy="-16" r="7" fill="#05070c" />
              <rect x="-11" y="-21" width="22" height="3" fill="#05070c" />
              <line x1="-6" y1="2" x2="-20" y2="18" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
              <circle cx="-22" cy="20" r="4" fill="#fde047" />
            </g>
            {/* Point-blank tracer streaks toward cornered Rick */}
            <path
              d="M90 48 L112 72 M150 46 L128 72 M96 52 L116 80"
              stroke="#fef08a"
              strokeWidth="2"
              strokeDasharray="5 3"
              strokeLinecap="round"
            />
            {/* Cornered Rick with knocked-off hat & dropped shovel */}
            <rect x="109" y="76" width="22" height="24" rx="5" fill="#334155" />
            <circle cx="120" cy="66" r="9.5" fill="#e2b89b" />
            <rect x="114" y="67" width="12" height="3" fill="#cbd5e1" />
            <path d="M109 80 L97 64 M131 80 L143 64" stroke="#334155" strokeWidth="4.5" strokeLinecap="round" />
            <ellipse cx="92" cy="96" rx="11" ry="4" fill="#475569" transform="rotate(-16 92 96)" />
            <text x="120" y="22" textAnchor="middle" fill="#fb7185" fontSize="11" fontWeight="900">
              CORNERED!
            </text>
          </g>
        )}

        {cause === 'falling_rubble' && (
          <g>
            {/* Mound of dirt and boulders */}
            <path d="M22,106 Q68,54 120,58 Q172,54 218,106 Z" fill="#4e311d" />
            <circle cx="88" cy="76" r="16" fill="#64748b" stroke="#1e293b" strokeWidth="2" />
            <circle cx="124" cy="68" r="19" fill="#78716c" stroke="#292524" strokeWidth="2" />
            <circle cx="152" cy="80" r="14" fill="#475569" stroke="#1e293b" strokeWidth="2" />
            <circle cx="102" cy="28" r="7" fill="#a8a29e" stroke="#292524" strokeWidth="1.5" />
            <circle cx="142" cy="20" r="6" fill="#78716c" stroke="#292524" strokeWidth="1.5" />
            <path d="M102 10 L102 20 M142 6 L142 13" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 2" />
            {/* Rick's boots & shovel sticking out */}
            <rect x="64" y="88" width="14" height="8" rx="3" fill="#0f172a" transform="rotate(-14 64 88)" />
            <rect x="158" y="92" width="14" height="8" rx="3" fill="#0f172a" transform="rotate(16 158 92)" />
            <path d="M124 68 L138 30" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="110" cy="54" rx="11" ry="4.5" fill="#475569" transform="rotate(-18 110 54)" />
          </g>
        )}

        {cause === 'steam_pipe' && (
          <g>
            {/* Iron pipe & red valve */}
            <rect x="14" y="84" width="110" height="20" fill="#475569" />
            <rect x="14" y="87" width="110" height="5" fill="#94a3b8" />
            <rect x="64" y="74" width="14" height="12" fill="#b45309" />
            <circle cx="71" cy="94" r="7" fill="#ef4444" stroke="#0f172a" strokeWidth="2" />
            {/* Billowing steam blast */}
            <polygon points="65,76 77,76 116,12 26,12" fill="rgba(241, 245, 249, 0.35)" />
            <circle cx="62" cy="48" r="14" fill="rgba(241, 245, 249, 0.72)" />
            <circle cx="84" cy="36" r="17" fill="rgba(226, 232, 240, 0.65)" />
            <circle cx="60" cy="22" r="12" fill="rgba(248, 250, 252, 0.6)" />
            {/* Flushed red Rick jumping in shock */}
            <g transform="translate(154, 46)">
              <rect x="-11" y="10" width="22" height="24" rx="5" fill="#334155" />
              <circle cx="0" cy="-2" r="10" fill="#f87171" />
              <rect x="-6" y="0" width="12" height="3" fill="#cbd5e1" />
              <ellipse cx="0" cy="-14" rx="11" ry="4" fill="#475569" transform="rotate(12)" />
            </g>
            <text x="155" y="24" textAnchor="middle" fill="#fb7185" fontSize="11" fontWeight="900">
              PSSSHHH!!
            </text>
          </g>
        )}

        {cause === 'dynamite' && (
          <g>
            {/* Big explosion burst */}
            <circle cx="120" cy="68" r="50" fill="url(#boomGlow)" />
            <polygon
              points="120,16 132,42 162,28 148,56 182,66 148,78 164,104 132,90 120,112 108,90 76,104 92,78 58,66 92,56 78,28 108,42"
              fill="#f97316"
              stroke="#fde047"
              strokeWidth="2"
            />
            {/* Rick's soot silhouette & flying flat cap */}
            <g transform="translate(168, 36) rotate(32)">
              <rect x="-8" y="-2" width="16" height="18" rx="4" fill="#1c1917" />
              <circle cx="0" cy="-10" r="7.5" fill="#57534e" />
            </g>
            <ellipse cx="72" cy="26" rx="11" ry="4.5" fill="#475569" transform="rotate(-28 72 26)" />
            <text x="120" y="72" textAnchor="middle" fill="#7f1d1d" fontSize="14" fontWeight="900">
              KABOOM!
            </text>
          </g>
        )}

        {cause === 'tar_fire' && (
          <g>
            {/* Charred hellstone blocks + burning tar pool & flames */}
            <rect x="44" y="88" width="152" height="24" rx="4" fill="#3f1010" stroke="#1c0505" strokeWidth="2" />
            <ellipse cx="120" cy="88" rx="56" ry="8" fill="#09090b" />
            <polygon points="74,88 86,44 98,88" fill="#ef4444" />
            <polygon points="94,88 112,26 128,88" fill="#f97316" />
            <polygon points="118,88 134,34 150,88" fill="#ef4444" />
            <polygon points="140,88 154,48 166,88" fill="#fbbf24" />
            <ellipse cx="164" cy="40" rx="11" ry="4.5" fill="#475569" transform="rotate(20 164 40)" />
            <text x="120" y="76" textAnchor="middle" fill="#fef08a" fontSize="12" fontWeight="900">
              CRISPY!
            </text>
          </g>
        )}

        {cause === 'digworm' && (
          <g>
            {/* Subterranean burrow rim & flying dirt clods */}
            <ellipse cx="86" cy="96" rx="44" ry="12" fill="#291a11" stroke="#573926" strokeWidth="2" />
            <circle cx="52" cy="70" r="3" fill="#a8a29e" />
            <circle cx="128" cy="64" r="3.5" fill="#78716c" />
            <circle cx="62" cy="52" r="2.2" fill="#d6d3d1" />
            {/* Segmented iridescent Digworm bursting upward */}
            <path
              d="M72 96 Q84 72 98 54"
              stroke="#881337"
              strokeWidth="22"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M72 96 Q84 72 98 54"
              stroke="#f43f5e"
              strokeWidth="15"
              strokeDasharray="6 5"
              strokeLinecap="round"
              fill="none"
            />
            {/* Bristle tufts along segments */}
            <path
              d="M66 86 L58 83 M74 74 L65 69 M84 62 L75 56 M88 90 L98 92 M96 78 L106 79"
              stroke="#fda4af"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Armored head, antennae & glowing crimson eyes */}
            <circle cx="101" cy="50" r="11" fill="#4c0519" stroke="#fb7185" strokeWidth="1.8" />
            <circle cx="98" cy="47" r="2.2" fill="#fde047" />
            <circle cx="105" cy="48" r="2.2" fill="#fde047" />
            <path d="M93 41 L82 28 M100 39 L98 22 M107 40 L116 25" stroke="#fda4af" strokeWidth="1.8" strokeLinecap="round" />
            {/* Giant curved scissor mandibles clamping Rick's cap */}
            <path d="M94 42 Q88 24 106 24 Q99 34 101 42 Z" fill="#fef08a" stroke="#78350f" strokeWidth="1.4" />
            <path d="M108 42 Q122 28 118 46 Q111 40 105 44 Z" fill="#fef08a" stroke="#78350f" strokeWidth="1.4" />
            {/* Rick's dropped flat cap & shovel */}
            <ellipse cx="164" cy="88" rx="12" ry="4.5" fill="#475569" transform="rotate(18 164 88)" />
            <path d="M150 96 L184 78" stroke="#92400e" strokeWidth="3.5" strokeLinecap="round" />
            <polygon points="182,74 193,76 186,84" fill="#cbd5e1" />
            <text x="164" y="34" textAnchor="middle" fill="#fb7185" fontSize="11.5" fontWeight="900">
              CHOMP!!
            </text>
          </g>
        )}

        {cause === 'lizard_shot' && (
          <g>
            {/* Xeno-Station alloy deck */}
            <rect x="0" y="90" width="240" height="26" fill="#0f172a" />
            <rect x="0" y="90" width="240" height="3" fill="#38bdf8" />
            {/* Armored Lizard Security firing plasma blaster from the right */}
            <g transform="translate(184, 90)">
              <path d="M4 -8 Q18 -4 22 -14" stroke="#166534" strokeWidth="4.5" strokeLinecap="round" fill="none" />
              <rect x="-8" y="-28" width="16" height="20" rx="3" fill="#334155" stroke="#0f172a" strokeWidth="1.5" />
              <rect x="-6" y="-8" width="5" height="8" fill="#1e293b" />
              <rect x="1" y="-8" width="5" height="8" fill="#1e293b" />
              <circle cx="0" cy="-35" r="6.5" fill="#16a34a" stroke="#052e16" strokeWidth="1.2" />
              <rect x="-11" y="-37" width="10" height="5.5" rx="2.5" fill="#22c55e" />
              <rect x="-9" y="-38" width="8" height="3" rx="1" fill="#f43f5e" />
              {/* Blaster pistol */}
              <rect x="-26" y="-24" width="18" height="5" rx="1.5" fill="#1e293b" stroke="#64748b" strokeWidth="1" />
              <circle cx="-28" cy="-21.5" r="4.5" fill="#4ade80" />
            </g>
            {/* Bright plasma bolt streak */}
            <line x1="152" y1="68" x2="88" y2="68" stroke="#22c55e" strokeWidth="5" strokeLinecap="round" />
            <line x1="152" y1="68" x2="88" y2="68" stroke="#bbf7d0" strokeWidth="2" strokeLinecap="round" />
            {/* Zapped Rick reeling backward */}
            <g transform="translate(66, 70) rotate(-18)">
              <rect x="-10" y="-4" width="20" height="22" rx="5" fill="#334155" />
              <circle cx="0" cy="-14" r="9" fill="#86efac" />
              <rect x="-5.5" y="-13" width="11" height="3" fill="#cbd5e1" />
            </g>
            <ellipse cx="40" cy="40" rx="11" ry="4" fill="#475569" transform="rotate(-26 40 40)" />
            <text x="114" y="34" textAnchor="middle" fill="#4ade80" fontSize="11.5" fontWeight="900">
              ZAP!!
            </text>
          </g>
        )}

        {cause === 'spider_shock' && (
          <g>
            {/* Ancient Ruins stone floor */}
            <rect x="0" y="90" width="240" height="26" fill="#291d12" />
            <rect x="0" y="90" width="240" height="3" fill="#ca8a04" />
            {/* Dwemer-style brass Clockwork Spider on the right */}
            <g transform="translate(174, 88)">
              <path d="M-14 -8 L-26 2 M-10 -6 L-20 4 M14 -8 L26 2 M10 -6 L20 4" stroke="#b45309" strokeWidth="3" strokeLinecap="round" />
              <ellipse cx="0" cy="-12" rx="16" ry="11" fill="#d97706" stroke="#451a03" strokeWidth="2" />
              <ellipse cx="-2" cy="-15" rx="10" ry="5" fill="#fbbf24" />
              <circle cx="-11" cy="-12" r="4" fill="#22d3ee" stroke="#083344" strokeWidth="1.2" />
              <line x1="-2" y1="-23" x2="-5" y2="-31" stroke="#92400e" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="5" y1="-23" x2="8" y2="-31" stroke="#92400e" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="-5" cy="-31" r="2.2" fill="#67e8f9" />
              <circle cx="8" cy="-31" r="2.2" fill="#67e8f9" />
            </g>
            {/* Crackling cyan-gold lightning arcs */}
            <polyline
              points="168,58 142,46 128,60 100,48 76,66"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="168,58 142,46 128,60 100,48 76,66"
              fill="none"
              stroke="#ecfeff"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Electrocuted Rick */}
            <g transform="translate(64, 70)">
              <rect x="-10" y="-4" width="20" height="22" rx="5" fill="#0e7490" />
              <circle cx="0" cy="-14" r="9" fill="#cffafe" />
              <rect x="-5.5" y="-13" width="11" height="3" fill="#0f172a" />
            </g>
            <ellipse cx="44" cy="36" rx="11" ry="4" fill="#475569" transform="rotate(-22 44 36)" />
            <text x="116" y="30" textAnchor="middle" fill="#67e8f9" fontSize="11.5" fontWeight="900">
              BZZZT!!
            </text>
          </g>
        )}

        {cause === 'bile_spider' && (
          <g>
            {/* Flesh Abyss meat wall & floor */}
            <rect x="0" y="90" width="240" height="26" fill="#4c0519" />
            <rect x="136" y="14" width="104" height="76" fill="#881337" opacity="0.55" />
            {/* Toxic yellow-green + tar gas cloud billowing behind explosion */}
            <circle cx="152" cy="56" r="34" fill="#eab308" opacity="0.25" />
            <circle cx="136" cy="48" r="24" fill="#84cc16" opacity="0.22" />
            <circle cx="164" cy="64" r="22" fill="#18181b" opacity="0.32" />
            {/* Tumor of eyes & pulsating yellow sacs on twitching legs */}
            <g transform="translate(168, 56)">
              <path d="M-10 -6 L-24 -16 M-8 4 L-22 15 M8 -7 L22 -17 M9 5 L23 16" stroke="#450a0a" strokeWidth="3" strokeLinecap="round" />
              {/* Gnarled crimson flesh tumor core */}
              <ellipse cx="0" cy="0" rx="15" ry="11.5" fill="#881337" stroke="#2e0210" strokeWidth="1.8" />
              <ellipse cx="-6" cy="-3" rx="9" ry="7.5" fill="#be123c" />
              {/* Multiple bulbous yellow pus sacs erupting out of the tumor */}
              <ellipse cx="11" cy="-6" rx="8" ry="6.5" fill="#eab308" stroke="#422006" strokeWidth="1.5" />
              <ellipse cx="13" cy="-8" rx="3.5" ry="2" fill="#fef08a" />
              <ellipse cx="10" cy="7" rx="7.2" ry="6" fill="#eab308" stroke="#422006" strokeWidth="1.5" />
              <ellipse cx="-3" cy="-10" rx="6" ry="4.5" fill="#eab308" stroke="#422006" strokeWidth="1.4" />
              <ellipse cx="-4" cy="9.5" rx="5.2" ry="4" fill="#eab308" stroke="#422006" strokeWidth="1.4" />
              {/* Tumor cluster of bloodshot Flesh-Abyss eyes */}
              <ellipse cx="-11" cy="-3.5" rx="3.8" ry="2.9" fill="#fef3c7" stroke="#881337" strokeWidth="1.2" />
              <ellipse cx="-4" cy="1.8" rx="3.4" ry="2.6" fill="#fef3c7" stroke="#881337" strokeWidth="1.2" />
              <ellipse cx="-13" cy="3.2" rx="2.8" ry="2.1" fill="#fef3c7" stroke="#881337" strokeWidth="1.1" />
              <ellipse cx="3" cy="-2.2" rx="3.0" ry="2.3" fill="#fef3c7" stroke="#881337" strokeWidth="1.1" />
              <ellipse cx="4" cy="4.2" rx="2.4" ry="1.9" fill="#fef3c7" stroke="#881337" strokeWidth="1.1" />
              <circle cx="-12.2" cy="-3.3" r="1.6" fill="#991b1b" />
              <circle cx="-12.2" cy="-3.3" r="0.7" fill="#09090b" />
              <circle cx="-5.1" cy="2.0" r="1.45" fill="#a16207" />
              <circle cx="-5.1" cy="2.0" r="0.65" fill="#09090b" />
              <circle cx="-14.0" cy="3.3" r="1.2" fill="#991b1b" />
              <circle cx="-14.0" cy="3.3" r="0.55" fill="#09090b" />
              <circle cx="2.0" cy="-2.0" r="1.3" fill="#991b1b" />
              <circle cx="2.0" cy="-2.0" r="0.55" fill="#09090b" />
            </g>
            {/* Bile & tar staggered Rick */}
            <g transform="translate(64, 70)">
              <rect x="-10" y="-4" width="20" height="22" rx="5" fill="#713f12" />
              <circle cx="0" cy="-14" r="9" fill="#bef264" />
              <rect x="-5.5" y="-14" width="11" height="4" fill="#18181b" />
            </g>
            <ellipse cx="44" cy="36" rx="11" ry="4" fill="#475569" transform="rotate(-22 44 36)" />
            <text x="112" y="28" textAnchor="middle" fill="#facc15" fontSize="11.5" fontWeight="900">
              RUPTURED!!
            </text>
          </g>
        )}

        {cause === 'escaped' && (
          <g>
            {/* Glowing green exit hatch & escape tunnel */}
            <rect x="0" y="92" width="240" height="24" fill="#1e293b" />
            <path d="M84,92 L84,36 A36,30 0 0,1 156,36 L156,92 Z" fill="#064e3b" stroke="#34d399" strokeWidth="3" />
            <text x="120" y="54" textAnchor="middle" fill="#a7f3d0" fontSize="10" fontWeight="900">
              EXIT
            </text>
            {/* Rick tipping his cap as he walks out */}
            <rect x="110" y="62" width="20" height="24" rx="5" fill="#334155" />
            <circle cx="120" cy="52" r="8.5" fill="#e2b89b" />
            <ellipse cx="124" cy="40" rx="10" ry="4" fill="#475569" transform="rotate(14 124 40)" />
            {/* Gold sparkle accents */}
            <circle cx="56" cy="40" r="3" fill="#fbbf24" />
            <circle cx="184" cy="34" r="3.5" fill="#34d399" />
            <circle cx="196" cy="64" r="2.5" fill="#fbbf24" />
          </g>
        )}
      </svg>
    </div>
  );
}
