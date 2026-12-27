import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export interface JourneyWordTiming {
  word: string;
  start: number;
  end: number;
}

export interface JourneyCaptionChunk {
  start: number;
  end: number;
  words: JourneyWordTiming[];
}

export interface HeartJourneyProps {
  series: string;
  topicTitle: string;
  durationSeconds: number;
  captions: JourneyCaptionChunk[];
}

interface ActCues {
  t0: number;
  t1: number;
  t2: number;
  t3: number;
  t4: number;
  t5: number;
  tEnd: number;
}

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

const smootherstep = (x: number): number => {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const isHeartAttackEpisode = (
  topicTitle: string,
  captions: JourneyCaptionChunk[],
  sceneHeadlines: string[]
): boolean => {
  const blob = [
    topicTitle || "",
    ...sceneHeadlines,
    ...captions.flatMap((c) => c.words.map((w) => w.word)),
  ]
    .join(" ")
    .toLowerCase();
  const hits = [
    "jantung",
    "koroner",
    "ulu hati",
    "masuk angin",
    "plak",
    "kolesterol",
    "gumpalan darah",
  ].filter((k) => blob.includes(k)).length;
  return hits >= 2;
};

const extractActCues = (
  duration: number,
  captions: JourneyCaptionChunk[]
): ActCues => {
  const allWords = captions.flatMap((c) => c.words || []);
  const findFirstTime = (
    keywords: string[],
    minTime: number,
    defaultFrac: number
  ): number => {
    for (const w of allWords) {
      if (w.start < minTime) continue;
      const clean = w.word.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (keywords.some((k) => clean.includes(k))) {
        return w.start;
      }
    }
    return duration * defaultFrac;
  };

  const raw1 = findFirstTime(
    ["aliran", "terhenti", "mendadak", "koroner"],
    duration * 0.12,
    0.19
  );
  const t1 = clamp(raw1, duration * 0.14, duration * 0.27);

  const raw2 = findFirstTime(
    ["plak", "kolesterol", "biang", "menumpuk"],
    t1 + 3.2,
    0.34
  );
  const t2 = clamp(Math.max(raw2, t1 + 4.5), duration * 0.29, duration * 0.44);

  const raw3 = findFirstTime(
    ["pecah", "gumpalan", "menyumbat", "seketika"],
    t2 + 2.8,
    0.48
  );
  const t3 = clamp(Math.max(raw3, t2 + 4.0), duration * 0.43, duration * 0.60);

  const raw4 = findFirstTime(
    ["kenapa", "bawah", "saraf", "lambung", "mual"],
    t3 + 3.8,
    0.64
  );
  const t4 = clamp(Math.max(raw4, t3 + 5.0), duration * 0.58, duration * 0.77);

  const raw5 = findFirstTime(
    ["bagikan", "keluarga", "pertolongan", "medis"],
    t4 + 4.8,
    0.84
  );
  const t5 = clamp(Math.max(raw5, t4 + 5.5), duration * 0.78, duration * 0.90);

  return { t0: 0, t1, t2, t3, t4, t5, tEnd: duration };
};

const getHeartbeatScale = (t: number, intensity = 1.0): number => {
  const phase = t % 0.92;
  if (phase < 0.14) {
    return 1 + Math.sin((phase / 0.14) * Math.PI) * 0.052 * intensity;
  }
  if (phase > 0.22 && phase < 0.34) {
    return 1 + Math.sin(((phase - 0.22) / 0.12) * Math.PI) * 0.028 * intensity;
  }
  return 1;
};

// ---------------------------------------------------------------------------
// ELEMEN GRAFIS KHAS KURZGESAGT (RINGAN 100% DI CPU)
// ---------------------------------------------------------------------------
const SunburstRays: React.FC<{
  cx: number;
  cy: number;
  radius: number;
  color: string;
  opacity: number;
  rotDeg: number;
  rayCount?: number;
}> = ({ cx, cy, radius, color, opacity, rotDeg, rayCount = 12 }) => {
  const rays = [];
  const step = 360 / rayCount;
  for (let i = 0; i < rayCount; i++) {
    const a1 = ((i * step) * Math.PI) / 180;
    const a2 = ((i * step + step * 0.44) * Math.PI) / 180;
    const x1 = cx + Math.cos(a1) * radius;
    const y1 = cy + Math.sin(a1) * radius;
    const x2 = cx + Math.cos(a2) * radius;
    const y2 = cy + Math.sin(a2) * radius;
    rays.push(
      <polygon
        key={i}
        points={`${cx},${cy} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
        fill={color}
      />
    );
  }
  return (
    <g
      opacity={opacity}
      transform={`rotate(${rotDeg.toFixed(2)} ${cx} ${cy})`}
    >
      {rays}
    </g>
  );
};

const SparkleStar: React.FC<{
  x: number;
  y: number;
  size: number;
  color: string;
  t: number;
  phase: number;
}> = ({ x, y, size, color, t, phase }) => {
  const pulse = 0.55 + Math.sin(t * 4.2 + phase) * 0.45;
  const s = size * (0.7 + pulse * 0.45);
  return (
    <path
      d={`M ${x} ${y - s} Q ${x} ${y}, ${x + s} ${y} Q ${x} ${y}, ${x} ${y + s} Q ${x} ${y}, ${x - s} ${y} Q ${x} ${y}, ${x} ${y - s} Z`}
      fill={color}
      opacity={0.35 + pulse * 0.65}
    />
  );
};

// Label pita solid ringkas ala Kurzgesagt (terkunci aman di dalam 1080px agar 0% terpotong!)
const KurzTag: React.FC<{
  px: number;
  py: number;
  lx: number;
  ly: number;
  label: string;
  bg: string;
  fg?: string;
  opacity: number;
}> = ({ px, py, lx, ly, label, bg, fg = "#0B1024", opacity }) => {
  if (opacity <= 0.02) return null;
  const w = Math.max(132, label.length * 13.5 + 34);
  const safeLx = clamp(lx, w / 2 + 28, 1080 - w / 2 - 28);
  const bx = safeLx - w / 2;
  return (
    <g opacity={opacity}>
      <line
        x1={px}
        y1={py}
        x2={safeLx}
        y2={ly}
        stroke={bg}
        strokeWidth={4}
        strokeLinecap="round"
      />
      <circle cx={px} cy={py} r={9} fill={bg} />
      <circle cx={px} cy={py} r={4} fill="#FFFFFF" />
      <rect
        x={bx + 5}
        y={ly - 20}
        width={w}
        height={44}
        rx={22}
        fill="rgba(8, 10, 24, 0.36)"
      />
      <rect x={bx} y={ly - 24} width={w} height={44} rx={22} fill={bg} />
      <text
        x={safeLx}
        y={ly + 6}
        fill={fg}
        fontSize={21}
        fontWeight={900}
        textAnchor="middle"
        fontFamily="Segoe UI, Inter, system-ui, sans-serif"
      >
        {label}
      </text>
    </g>
  );
};

// ---------------------------------------------------------------------------
// ACT 1 (FULL-BLEED 1080x1920): KARAKTER KURZGESAGT + X-RAY DADA & ULU HATI
// ---------------------------------------------------------------------------
const Act1CharacterFullBleed: React.FC<{
  t: number;
  dive12: number;
}> = ({ t, dive12 }) => {
  const beat = getHeartbeatScale(t, 1.0);
  const breath = Math.sin(t * 2.4) * 5;
  const pulse = (t * 1.05) % 1;
  const calloutOp = smootherstep(clamp(t / 0.9, 0, 1)) * (1 - dive12);
  const ekgShift = (t * 170) % 240;

  const camZoom = lerp(1.0, 1.48, dive12);
  const camFocusY = lerp(960, 1015, dive12);

  const sweats = [
    { x: 405, baseY: 590, off: 0.0, s: 1.05 },
    { x: 675, baseY: 615, off: 0.42, s: 0.92 },
    { x: 375, baseY: 660, off: 0.74, s: 0.8 },
  ];

  return (
    <svg
      viewBox="0 0 1080 1920"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    >
      <defs>
        <radialGradient id="k1Bg" cx="50%" cy="48%" r="72%">
          <stop offset="0%" stopColor="#FFB703" />
          <stop offset="48%" stopColor="#FB5607" />
          <stop offset="100%" stopColor="#9B1B30" />
        </radialGradient>
        <linearGradient id="k1Shirt" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#264653" />
          <stop offset="100%" stopColor="#14213D" />
        </linearGradient>
        <linearGradient id="k1Skin" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFD6A5" />
          <stop offset="100%" stopColor="#E9A178" />
        </linearGradient>
        <clipPath id="k1XrayWindow">
          <circle cx="540" cy="1065" r="228" />
        </clipPath>
        <clipPath id="k1EkgClip">
          <rect x="230" y="1352" width="620" height="62" rx="14" />
        </clipPath>
      </defs>

      {/* Latar Oranye-Koral Cerah Penuh + Sunburst Berputar */}
      <rect x="0" y="0" width="1080" height="1920" fill="url(#k1Bg)" />
      <SunburstRays
        cx={540}
        cy={960}
        radius={1300}
        color="#FFF3B0"
        opacity={0.14}
        rotDeg={t * 7}
        rayCount={14}
      />

      {/* Lapisan bukit kertas dekoratif bawah */}
      <path
        d="M -40 1560 Q 260 1440, 560 1540 T 1140 1480 L 1140 1960 L -40 1960 Z"
        fill="#6A0F28"
        opacity="0.55"
      />
      <path
        d="M -40 1650 Q 340 1555, 700 1635 T 1140 1590 L 1140 1960 L -40 1960 Z"
        fill="#4A0A1E"
        opacity="0.72"
      />

      <g
        transform={`translate(540 ${camFocusY}) scale(${camZoom}) translate(-540 ${-camFocusY})`}
      >
        <ellipse cx="558" cy="1535" rx="340" ry="44" fill="rgba(45, 6, 20, 0.42)" />

        {/* KARAKTER KURZGESAGT (Lineless, Split-Shaded, Rim-Light Dada!) */}
        <g transform={`translate(0 ${breath})`}>
          <circle cx="540" cy="595" r="146" fill="#1D1B38" />

          <path
            d="M 248 1530 L 274 965 C 284 820, 385 758, 540 758 C 695 758, 796 820, 806 965 L 832 1530 Z"
            fill="url(#k1Shirt)"
          />
          <path
            d="M 248 1530 L 274 965 C 284 820, 385 758, 540 758 L 540 1530 Z"
            fill="#345F70"
            opacity="0.55"
          />

          <rect x="492" y="700" width="96" height="92" rx="34" fill="#D98B62" />

          <circle cx="540" cy="618" r="126" fill="url(#k1Skin)" />
          {/* Pantulan cahaya hangat dari dada ke dagu & pipi bawah */}
          <path
            d="M 436 668 C 468 732, 612 732, 644 668 C 610 706, 470 706, 436 668 Z"
            fill="#FF5C77"
            opacity="0.52"
          />
          <circle cx="412" cy="624" r="24" fill="#F2B88B" />
          <circle cx="668" cy="624" r="24" fill="#DC8F66" />
          <path
            d="M 412 602 C 414 495, 666 495, 668 602 C 625 556, 565 544, 512 566 C 468 584, 434 576, 412 602 Z"
            fill="#1D1B38"
          />

          {/* Ekspresi wajah meringis */}
          <path d="M 476 592 L 516 604" stroke="#1D1B38" strokeWidth="10" strokeLinecap="round" />
          <path d="M 604 592 L 564 604" stroke="#1D1B38" strokeWidth="10" strokeLinecap="round" />
          <circle cx="496" cy="628" r="11" fill="#1D1B38" />
          <circle cx="584" cy="628" r="11" fill="#1D1B38" />
          <circle cx="492" cy="624" r="3.5" fill="#FFFFFF" />
          <circle cx="580" cy="624" r="3.5" fill="#FFFFFF" />
          <path
            d="M 514 678 Q 540 662, 566 678"
            fill="none"
            stroke="#8A2B36"
            strokeWidth="9"
            strokeLinecap="round"
          />

          {/* Lengan memegang area dada dan ulu hati */}
          <path
            d="M 278 960 C 218 1095, 255 1230, 392 1218"
            fill="none"
            stroke="#2B5261"
            strokeWidth="84"
            strokeLinecap="round"
          />
          <circle cx="406" cy="1215" r="44" fill="#FFD6A5" />

          <path
            d="M 802 960 C 862 1105, 818 1255, 672 1245"
            fill="none"
            stroke="#1A3242"
            strokeWidth="84"
            strokeLinecap="round"
          />
          <circle cx="658" cy="1242" r="44" fill="#E9A178" />
        </g>

        {/* JENDELA X-RAY MELINGKAR DI DADA & ULU HATI */}
        <circle cx="540" cy="1065" r="252" fill="rgba(255, 209, 102, 0.28)" />
        <circle cx="540" cy="1065" r="236" fill="#1B0A2E" stroke="#FFD166" strokeWidth="10" />

        <g clipPath="url(#k1XrayWindow)">
          <circle cx="540" cy="1065" r="228" fill="#230E3D" />
          {[940, 995, 1050].map((ry, i) => (
            <g key={i} opacity="0.34">
              <path d={`M 330 ${ry} Q 430 ${ry - 16}, 495 ${ry + 10}`} fill="none" stroke="#9D4EDD" strokeWidth="14" strokeLinecap="round" />
              <path d={`M 750 ${ry} Q 650 ${ry - 16}, 585 ${ry + 10}`} fill="none" stroke="#9D4EDD" strokeWidth="14" strokeLinecap="round" />
            </g>
          ))}
          <path d="M 310 1135 Q 540 1085, 770 1135" fill="none" stroke="#7B2CBF" strokeWidth="8" strokeDasharray="12 10" />

          <g transform={`translate(565 1015) scale(${beat}) translate(-565 -1015)`}>
            <path
              d="M 532 932 C 482 936, 464 984, 476 1036 C 488 1094, 548 1126, 610 1130 C 648 1128, 672 1084, 666 1030 C 660 968, 612 922, 566 940 C 550 930, 542 932, 532 932 Z"
              fill="#FF4D6D"
            />
            <path
              d="M 532 932 C 482 936, 464 984, 476 1036 C 488 1082, 526 1110, 566 1122 C 538 1086, 532 1032, 540 976 Z"
              fill="#FF8FA3"
              opacity="0.45"
            />
          </g>

          <path
            d="M 526 1142 C 484 1152, 464 1192, 476 1236 C 490 1282, 558 1300, 616 1278 L 625 1205 C 588 1212, 562 1192, 565 1145 Z"
            fill="#F59E0B"
            opacity="0.78"
          />
          <circle
            cx="545"
            cy="1182"
            r={22 + pulse * 86}
            fill="none"
            stroke="#FF4D6D"
            strokeWidth="7"
            opacity={1 - pulse}
          />
          <circle cx="545" cy="1182" r="24" fill="#FFD166" />
        </g>

        {/* Tetesan keringat dingin */}
        {sweats.map((s, i) => {
          const p = (t * 0.65 + s.off) % 1;
          const sy = s.baseY + p * 115;
          const op = p < 0.15 ? p / 0.15 : p > 0.78 ? (1 - p) / 0.22 : 0.95;
          return (
            <g
              key={i}
              transform={`translate(${s.x} ${sy}) scale(${s.s})`}
              opacity={op * (1 - dive12)}
            >
              <path
                d="M 0 -18 C 11 -2, 15 7, 15 14 A 15 15 0 1 1 -15 14 C -15 7, -11 -2, 0 -18 Z"
                fill="#4CC9F0"
              />
              <circle cx="-5" cy="11" r="4" fill="#FFFFFF" />
            </g>
          );
        })}

        {/* Monitor EKG bersih */}
        <g opacity={1 - dive12}>
          <rect x="218" y="1346" width="644" height="74" rx="22" fill="#160A26" stroke="#FFD166" strokeWidth="4" />
          <g clipPath="url(#k1EkgClip)">
            {[0, 1, 2, 3].map((k) => {
              const ox = 210 + k * 240 - ekgShift;
              return (
                <path
                  key={k}
                  d={`M ${ox} 1384 L ${ox + 72} 1384 L ${ox + 88} 1368 L ${ox + 102} 1398 L ${ox + 118} 1356 L ${ox + 134} 1408 L ${ox + 148} 1384 L ${ox + 240} 1384`}
                  fill="none"
                  stroke="#06D6A0"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          </g>
        </g>

        <SparkleStar x={210} y={540} size={22} color="#FFF3B0" t={t} phase={0.3} />
        <SparkleStar x={870} y={620} size={26} color="#FFD166" t={t} phase={1.7} />
        <SparkleStar x={180} y={1240} size={18} color="#4CC9F0" t={t} phase={2.9} />

        <KurzTag
          px={610}
          py={985}
          lx={885}
          ly={870}
          label="OTOT JANTUNG"
          bg="#FF5C77"
          fg="#FFFFFF"
          opacity={calloutOp}
        />
        <KurzTag
          px={545}
          py={1182}
          lx={210}
          ly={1175}
          label="NYERI ULU HATI"
          bg="#FFD166"
          fg="#160A26"
          opacity={calloutOp}
        />
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 2 (FULL-BLEED 1080x1920): JANTUNG UNGU ELEKTRIK & SUMBATAN KORONER
// ---------------------------------------------------------------------------
const Act2MacroHeartFullBleed: React.FC<{
  t: number;
  actSec: number;
  actDur: number;
  irisIn: number;
  lensToTunnel: number;
}> = ({ t, actSec, actDur, irisIn, lensToTunnel }) => {
  if (irisIn <= 0.01) return null;

  const beat = getHeartbeatScale(t, 1 - clamp(actSec / actDur, 0, 1) * 0.35);
  const ischemia = smootherstep(clamp(actSec / Math.max(2.5, actDur * 0.85), 0, 1));
  const alarmRing = (t * 1.2) % 1;
  const calloutOp = smootherstep(clamp((actSec - 0.3) / 0.8, 0, 1)) * (1 - lensToTunnel);

  const camZoom = lerp(1.0, 1.55, lensToTunnel);
  const camFocusX = lerp(540, 598, lensToTunnel);
  const camFocusY = lerp(960, 995, lensToTunnel);
  const driftY = Math.sin(t * 1.1) * 8 * (1 - lensToTunnel);
  const irisR = lerp(20, 1450, irisIn);

  const o2Dots = [0, 1, 2, 3, 4].map((i) => {
    const p = (t * 0.78 + i * 0.2) % 1;
    const x = 536 + p * 62 + Math.sin(p * Math.PI) * 18;
    const y = 735 + p * 255;
    return { x, y, op: p > 0.9 ? 0.3 : 1.0 };
  });

  return (
    <svg
      viewBox="0 0 1080 1920"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    >
      <defs>
        <clipPath id="k2Iris">
          <circle cx="540" cy="1065" r={irisR} />
        </clipPath>
        <radialGradient id="k2Bg" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="#6A1B78" />
          <stop offset="52%" stopColor="#320E4E" />
          <stop offset="100%" stopColor="#140726" />
        </radialGradient>
        <linearGradient id="k2HeartLight" x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="#FF5D7A" />
          <stop offset="55%" stopColor="#E6214D" />
          <stop offset="100%" stopColor="#A4133C" />
        </linearGradient>
        <linearGradient id="k2Aorta" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FF758F" />
          <stop offset="100%" stopColor="#C9184A" />
        </linearGradient>
        <linearGradient id="k2Vena" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#4CC9F0" />
          <stop offset="100%" stopColor="#3A86FF" />
        </linearGradient>
        <clipPath id="k2HeartClip">
          <path d="M 414 704 C 304 712, 246 828, 268 968 C 292 1128, 428 1246, 612 1286 C 682 1302, 748 1262, 778 1184 C 832 1048, 824 860, 742 752 C 690 688, 606 680, 536 704 C 492 686, 450 698, 414 704 Z" />
        </clipPath>
      </defs>

      <g clipPath="url(#k2Iris)">
        <rect x="0" y="0" width="1080" height="1920" fill="url(#k2Bg)" />
        <SunburstRays
          cx={540}
          cy={970}
          radius={1300}
          color="#F72585"
          opacity={0.14}
          rotDeg={-t * 6}
          rayCount={12}
        />

        <circle cx="140" cy="480" r="240" fill="#4C1D95" opacity="0.24" />
        <circle cx="960" cy="1420" r="290" fill="#5B21B6" opacity="0.22" />

        <g
          transform={`translate(540 ${960 + driftY}) scale(${camZoom}) translate(${-camFocusX} ${-camFocusY})`}
        >
          <circle cx="540" cy="985" r="415" fill="rgba(255, 77, 109, 0.14)" />
          <circle cx="540" cy="985" r="340" fill="rgba(255, 77, 109, 0.12)" />

          <g transform={`translate(540 985) scale(${beat}) translate(-540 -985)`}>
            <rect x="358" y="518" width="78" height="232" rx="26" fill="rgba(10, 4, 24, 0.45)" transform="translate(14 16)" />
            <rect x="358" y="518" width="78" height="232" rx="26" fill="url(#k2Vena)" />
            <rect x="358" y="518" width="32" height="232" rx="16" fill="#90E0EF" opacity="0.35" />

            <path d="M 518 525 L 518 450 M 574 505 L 574 434 M 630 525 L 630 456" stroke="#E6214D" strokeWidth="34" strokeLinecap="round" />
            <path d="M 510 525 L 510 450 M 566 505 L 566 434 M 622 525 L 622 456" stroke="#FF8FA3" strokeWidth="10" strokeLinecap="round" opacity="0.5" />

            <path
              d="M 490 710 L 490 584 C 490 480, 666 480, 666 590 L 666 718 L 596 718 L 596 596 C 596 552, 560 552, 560 596 L 560 710 Z"
              fill="rgba(10, 4, 24, 0.45)"
              transform="translate(14 16)"
            />
            <path
              d="M 490 710 L 490 584 C 490 480, 666 480, 666 590 L 666 718 L 596 718 L 596 596 C 596 552, 560 552, 560 596 L 560 710 Z"
              fill="url(#k2Aorta)"
            />

            <path
              d="M 548 728 C 586 642, 684 620, 778 636 L 778 702 C 708 688, 646 710, 618 764 Z"
              fill="url(#k2Vena)"
            />

            <path
              d="M 414 704 C 304 712, 246 828, 268 968 C 292 1128, 428 1246, 612 1286 C 682 1302, 748 1262, 778 1184 C 832 1048, 824 860, 742 752 C 690 688, 606 680, 536 704 C 492 686, 450 698, 414 704 Z"
              fill="rgba(10, 4, 24, 0.52)"
              transform="translate(22 24)"
            />

            <path
              d="M 414 704 C 304 712, 246 828, 268 968 C 292 1128, 428 1246, 612 1286 C 682 1302, 748 1262, 778 1184 C 832 1048, 824 860, 742 752 C 690 688, 606 680, 536 704 C 492 686, 450 698, 414 704 Z"
              fill="url(#k2HeartLight)"
            />

            <g clipPath="url(#k2HeartClip)">
              <path d="M 575 660 C 648 815, 655 1030, 535 1315 L 880 1315 L 880 660 Z" fill="#800F2F" opacity="0.56" />
              <path d="M 308 790 C 282 888, 300 1010, 374 1105 C 332 998, 326 888, 356 794 Z" fill="#FFB3C1" opacity="0.42" />
              <path
                d="M 442 1055 C 520 1034, 662 1050, 764 1122 C 736 1236, 666 1298, 604 1292 C 494 1265, 430 1174, 442 1055 Z"
                fill="#3730A3"
                opacity={0.22 + ischemia * 0.68}
              />
              <path
                d="M 500 1112 C 566 1098, 660 1116, 724 1168 C 698 1244, 644 1282, 594 1276 C 526 1258, 490 1190, 500 1112 Z"
                fill="#1E1B4B"
                opacity={0.14 + ischemia * 0.65}
              />
            </g>

            <path d="M 544 742 C 554 840, 584 922, 606 1002" fill="none" stroke="rgba(45, 5, 22, 0.45)" strokeWidth="22" strokeLinecap="round" />
            <path d="M 536 735 C 546 834, 576 916, 598 995" fill="none" stroke="#FFD166" strokeWidth="20" strokeLinecap="round" />
            <path d="M 536 735 C 546 834, 576 916, 598 995" fill="none" stroke="#FFFBEB" strokeWidth="6" strokeLinecap="round" />
            <path d="M 598 995 C 628 1072, 658 1152, 646 1238" fill="none" stroke="#94A3B8" strokeWidth="15" strokeLinecap="round" strokeDasharray="14 12" />
            <path d="M 570 862 C 640 886, 702 940, 740 1016" fill="none" stroke="#FF8FA3" strokeWidth="12" strokeLinecap="round" opacity="0.88" />
            <path d="M 536 744 C 458 790, 396 866, 368 974 C 358 1030, 384 1090, 442 1144" fill="none" stroke="#FF8FA3" strokeWidth="12" strokeLinecap="round" opacity="0.88" />

            {o2Dots.map((d, idx) => (
              <g key={idx} opacity={d.op}>
                <circle cx={d.x} cy={d.y} r="12" fill="#4CC9F0" />
                <circle cx={d.x - 3} cy={d.y - 3} r="4" fill="#FFFFFF" />
              </g>
            ))}

            <circle cx="598" cy="995" r={26 + alarmRing * 56} fill="none" stroke="#FFD166" strokeWidth="6" opacity={1 - alarmRing} />
            <circle cx="598" cy="995" r="28" fill="#FFD166" />
            <circle cx="598" cy="995" r="16" fill="#D90429" />
          </g>

          <SparkleStar x={180} y={760} size={22} color="#FFD166" t={t} phase={0.5} />
          <SparkleStar x={910} y={840} size={26} color="#FF8FA3" t={t} phase={1.9} />
          <SparkleStar x={210} y={1340} size={20} color="#4CC9F0" t={t} phase={3.1} />

          <KurzTag px={615} py={535} lx={865} ly={520} label="AORTA" bg="#FF8FA3" fg="#1E0B36" opacity={calloutOp} />
          <KurzTag px={556} py={835} lx={215} ly={775} label="ARTERI KORONER" bg="#FFD166" fg="#1E0B36" opacity={calloutOp} />
          <KurzTag px={624} py={995} lx={875} ly={995} label="SUMBATAN" bg="#FFD166" fg="#1E0B36" opacity={calloutOp} />
          <KurzTag px={595} py={1215} lx={835} ly={1340} label="KURANG OKSIGEN" bg="#818CF8" fg="#FFFFFF" opacity={calloutOp} />
        </g>

        {irisIn > 0.02 && irisIn < 0.96 && (
          <circle cx="540" cy="1065" r={irisR} fill="none" stroke="#FFF3B0" strokeWidth="16" />
        )}
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 3 & ACT 4 (FULL-BLEED 1080x1920): ARTERI DIAGONAL -18° (PLAK & PECAH!)
// ---------------------------------------------------------------------------
const Act34DiagonalArteryFullBleed: React.FC<{
  t: number;
  tunnelTime: number;
  ruptureTime: number;
  irisOpen: number;
  fps: number;
}> = ({ t, tunnelTime, ruptureTime, irisOpen, fps }) => {
  if (irisOpen <= 0.01) return null;

  const isRuptured = ruptureTime >= 0;
  const crackProg = isRuptured
    ? spring({
        frame: Math.round(ruptureTime * fps),
        fps,
        config: { damping: 12, stiffness: 165 },
      })
    : 0;
  const clotGrow = isRuptured
    ? spring({
        frame: Math.max(0, Math.round((ruptureTime - 0.5) * fps)),
        fps,
        config: { damping: 13, stiffness: 86 },
      })
    : 0;

  const shakeEnv =
    isRuptured && ruptureTime < 0.48
      ? Math.pow(1 - ruptureTime / 0.48, 2) * 8
      : 0;
  const shakeX = Math.sin(t * 62) * shakeEnv;
  const shakeY = Math.cos(t * 53) * shakeEnv;

  const camScale = lerp(1.0, 1.12, clotGrow);
  const irisR = lerp(20, 1460, irisOpen);

  const midRbcs = [
    { off: 0.03, baseY: 910, r: 58, spd: 0.25 },
    { off: 0.21, baseY: 1020, r: 52, spd: 0.21 },
    { off: 0.40, baseY: 880, r: 62, spd: 0.27 },
    { off: 0.59, baseY: 990, r: 50, spd: 0.23 },
    { off: 0.77, baseY: 935, r: 56, spd: 0.26 },
    { off: 0.92, baseY: 1055, r: 48, spd: 0.22 },
  ];

  const fgRbcs = [
    { off: 0.14, baseY: 840, s: 1.38, spd: 0.36 },
    { off: 0.64, baseY: 1110, s: 1.28, spd: 0.32 },
  ];

  const sparks = [
    { dx: -72, dy: -108 },
    { dx: -22, dy: -145 },
    { dx: 36, dy: -130 },
    { dx: 82, dy: -96 },
    { dx: -44, dy: -74 },
    { dx: 48, dy: -66 },
  ];

  const plaqueLabelOp = smootherstep(clamp((irisOpen - 0.55) / 0.45, 0, 1));
  const clotLabelOp = smootherstep(clamp((clotGrow - 0.25) / 0.6, 0, 1));

  return (
    <svg
      viewBox="0 0 1080 1920"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    >
      <defs>
        <clipPath id="k3Iris">
          <circle cx="598" cy="995" r={irisR} />
        </clipPath>
        <linearGradient id="k3BgTissue" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#800F2F" />
          <stop offset="55%" stopColor="#4A0820" />
          <stop offset="100%" stopColor="#1D0516" />
        </linearGradient>
        <linearGradient id="k3WallTop" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#A4133C" />
          <stop offset="65%" stopColor="#E6214D" />
          <stop offset="100%" stopColor="#FF8FA3" />
        </linearGradient>
        <linearGradient id="k3WallBot" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FF8FA3" />
          <stop offset="35%" stopColor="#E6214D" />
          <stop offset="100%" stopColor="#A4133C" />
        </linearGradient>
        <linearGradient id="k3Lumen" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#660721" />
          <stop offset="55%" stopColor="#420619" />
          <stop offset="100%" stopColor={clotGrow > 0.35 ? "#14112B" : "#54071E"} />
        </linearGradient>
        <linearGradient id="k3Plaque" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFE066" />
          <stop offset="58%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <radialGradient id="k3Clot" cx="42%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="55%" stopColor="#9F1239" />
          <stop offset="100%" stopColor="#3B0718" />
        </radialGradient>
        <clipPath id="k3LumenClip">
          <rect x="-320" y="755" width="1760" height="450" />
        </clipPath>
      </defs>

      <g clipPath="url(#k3Iris)">
        <rect x="0" y="0" width="1080" height="1920" fill="url(#k3BgTissue)" />
        <SunburstRays
          cx={540}
          cy={980}
          radius={1300}
          color="#FF4D6D"
          opacity={0.12}
          rotDeg={tunnelTime * 5}
          rayCount={12}
        />

        {/* PANGGUNG ARTERI DIAGONAL -18° FULL-BLEED */}
        <g
          transform={`translate(${540 + shakeX} ${980 + shakeY}) scale(${camScale}) rotate(-18) translate(-540 -980)`}
        >
          <rect x="-320" y="615" width="1760" height="146" fill="url(#k3WallTop)" />
          <rect x="-320" y="728" width="1760" height="32" fill="#FFB3C1" opacity="0.45" />
          <rect x="-320" y="755" width="1760" height="450" fill="url(#k3Lumen)" />
          <rect x="-320" y="1200" width="1760" height="146" fill="url(#k3WallBot)" />
          <rect x="-320" y="1200" width="1760" height="32" fill="#FFB3C1" opacity="0.45" />

          <g clipPath="url(#k3LumenClip)">
            {[805, 920, 1035, 1140].map((ly, i) => {
              const spd = lerp(310, 32, clotGrow);
              const lx = ((t * spd + i * 320) % 1800) - 360;
              return (
                <rect key={i} x={lx} y={ly} width="165" height="9" rx="4.5" fill="rgba(255, 200, 215, 0.16)" />
              );
            })}

            {/* Plak Kolesterol Kuning Berlapis */}
            <path
              d="M 245 1218 C 315 1018, 488 972, 642 1026 C 735 1058, 804 1130, 845 1218 Z"
              fill="rgba(22, 4, 14, 0.45)"
              transform="translate(18 -10)"
            />
            <path
              d="M 245 1218 C 315 1018, 488 972, 642 1026 C 735 1058, 804 1130, 845 1218 Z"
              fill="url(#k3Plaque)"
            />
            <path
              d="M 245 1218 C 315 1018, 488 972, 558 1002 C 495 1068, 472 1142, 476 1218 Z"
              fill="#FFF3B0"
              opacity="0.38"
            />
            <circle cx="418" cy="1126" r="26" fill="#FEF08A" opacity="0.78" />
            <circle cx="522" cy="1154" r="34" fill="#FDE047" opacity="0.68" />
            <circle cx="642" cy="1132" r="24" fill="#FEF08A" opacity="0.72" />
            <circle cx="592" cy="1076" r="18" fill="#FFFBEB" opacity="0.7" />

            {/* Selaput Fibrosa */}
            <path d="M 268 1196 C 334 1032, 456 992, 526 1002" fill="none" stroke="#FFFBEB" strokeWidth="10" strokeLinecap="round" opacity={1 - crackProg * 0.35} />
            <path d="M 572 1010 C 672 1036, 762 1106, 822 1196" fill="none" stroke="#FFFBEB" strokeWidth="10" strokeLinecap="round" opacity={1 - crackProg * 0.35} />

            {crackProg > 0.02 && (
              <path
                d="M 544 996 L 568 1052 L 538 1102 L 576 1164"
                fill="none"
                stroke="#4C0519"
                strokeWidth={4 + crackProg * 12}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={crackProg}
              />
            )}

            {crackProg > 0.05 &&
              sparks.map((sp, i) => {
                const burst = clamp(crackProg * 1.25, 0, 1);
                return (
                  <circle
                    key={i}
                    cx={552 + sp.dx * burst}
                    cy={1000 + sp.dy * burst}
                    r={9 * (1 - clotGrow * 0.45)}
                    fill="#FFE066"
                    opacity={burst * (1 - clotGrow * 0.6)}
                  />
                );
              })}

            {/* Gumpalan Darah (Trombus) + Jaring Fibrin */}
            {clotGrow > 0.02 && (
              <g transform={`translate(585 980) scale(${clotGrow}) translate(-585 -980)`} opacity={clotGrow}>
                <path
                  d="M 432 1008 C 438 852, 526 752, 650 754 C 748 756, 810 864, 776 1030 C 728 1086, 554 1076, 432 1008 Z"
                  fill="rgba(12, 3, 12, 0.52)"
                  transform="translate(20 12)"
                />
                <path
                  d="M 432 1008 C 438 852, 526 752, 650 754 C 748 756, 810 864, 776 1030 C 728 1086, 554 1076, 432 1008 Z"
                  fill="url(#k3Clot)"
                />
                <path
                  d="M 476 968 C 484 860, 548 794, 632 794 C 576 846, 556 930, 568 1010 Z"
                  fill="#FB7185"
                  opacity="0.30"
                />
                <path
                  d="M 470 938 L 732 828 M 496 822 L 742 976 M 586 776 L 642 1040 M 484 1004 L 708 788"
                  stroke="#FFE4E6"
                  strokeWidth="7"
                  strokeLinecap="round"
                  opacity="0.82"
                />
                {[
                  [538, 872, 16],
                  [656, 842, 14],
                  [692, 956, 17],
                  [564, 988, 14],
                  [618, 912, 13],
                ].map(([px, py, pr], i) => (
                  <circle key={i} cx={px} cy={py} r={pr} fill="#FFE066" />
                ))}
              </g>
            )}

            {midRbcs.map((r, i) => {
              const freeX = ((r.off + t * r.spd) % 1.25 - 0.12) * 1550 - 220;
              const squeezeLift =
                freeX > 200 && freeX < 860
                  ? Math.sin(((freeX - 200) / 660) * Math.PI) * 140
                  : 0;
              const freeY = Math.max(820, r.baseY - squeezeLift) + Math.sin(t * 2.8 + i) * 10;

              const blockedX = 35 + i * 62 + Math.sin(t * 4.8 + i * 1.3) * 10;
              const blockedY = 850 + (i % 3) * 105 + Math.cos(t * 3.4 + i) * 9;

              const rx = lerp(freeX, blockedX, clotGrow);
              const ry = lerp(freeY, blockedY, clotGrow);
              const rot = Math.sin(t * 2.5 + i) * 20;

              return (
                <g key={i} transform={`translate(${rx} ${ry}) rotate(${rot})`}>
                  <ellipse cx="6" cy="9" rx={r.r} ry={r.r * 0.58} fill="rgba(16, 4, 12, 0.42)" />
                  <ellipse cx="0" cy="0" rx={r.r} ry={r.r * 0.58} fill="#FF4D6D" />
                  <ellipse cx="-8" cy="-6" rx={r.r * 0.62} ry={r.r * 0.32} fill="#FFB3C1" opacity="0.45" />
                  <ellipse cx="0" cy="0" rx={r.r * 0.46} ry={r.r * 0.22} fill="#9E1938" opacity="0.72" />
                </g>
              );
            })}

            {!isRuptured && (
              <g opacity={0.8 + Math.sin(t * 6.5) * 0.2}>
                {[445, 545, 645].map((ax, idx) => (
                  <g key={idx} transform={`translate(${ax} ${926 + Math.sin(t * 5.2 + idx) * 8})`}>
                    <line x1="0" y1="-34" x2="0" y2="12" stroke="#FFD166" strokeWidth="8" strokeLinecap="round" />
                    <polygon points="0,28 -15,6 15,6" fill="#FFD166" />
                  </g>
                ))}
              </g>
            )}

            {clotGrow > 0.35 && (
              <g transform={`translate(935 975) rotate(18) scale(${clamp((clotGrow - 0.35) / 0.65, 0, 1)})`}>
                <circle cx="0" cy="0" r="82" fill="#0F172A" stroke="#FF4D6D" strokeWidth="7" />
                <text x="0" y="6" fill="#FF4D6D" fontSize="44" fontWeight="900" textAnchor="middle" fontFamily="Segoe UI, Inter, system-ui, sans-serif">
                  0%
                </text>
                <text x="0" y="36" fill="#FECDD3" fontSize="19" fontWeight="800" textAnchor="middle" fontFamily="Segoe UI, Inter, system-ui, sans-serif">
                  ALIRAN
                </text>
              </g>
            )}

            {fgRbcs.map((r, i) => {
              const fx = ((r.off + t * r.spd * (1 - clotGrow * 0.78)) % 1.32 - 0.16) * 1620 - 240;
              const fy = r.baseY + Math.cos(t * 2.1 + i) * 18;
              return (
                <g
                  key={i}
                  transform={`translate(${fx} ${fy}) scale(${r.s}) rotate(${Math.sin(t * 1.6 + i) * 14})`}
                  opacity={0.34 * (1 - clotGrow * 0.72)}
                >
                  <ellipse cx="0" cy="0" rx="68" ry="38" fill="#FF758F" />
                  <ellipse cx="0" cy="0" rx="30" ry="15" fill="#B81D40" />
                </g>
              );
            })}
          </g>
        </g>

        <SparkleStar x={155} y={640} size={22} color="#FFE066" t={t} phase={0.8} />
        <SparkleStar x={910} y={1340} size={24} color="#FF8FA3" t={t} phase={2.2} />

        <KurzTag px={510} py={1115} lx={260} ly={1380} label="PLAK KOLESTEROL" bg="#FFD166" fg="#1D0516" opacity={plaqueLabelOp} />
        <KurzTag px={550} py={995} lx={255} ly={600} label={isRuptured ? "PLAK PECAH!" : "SELAPUT RAPUH"} bg={isRuptured ? "#FB923C" : "#FFE066"} fg="#1D0516" opacity={plaqueLabelOp} />
        <KurzTag px={645} py={880} lx={815} ly={585} label="GUMPALAN DARAH" bg="#FF4D6D" fg="#FFFFFF" opacity={clotLabelOp} />
        <KurzTag px={890} py={865} lx={825} ly={1360} label="TERSUMBAT TOTAL" bg="#FF8FA3" fg="#1D0516" opacity={clotLabelOp} />

        {irisOpen > 0.02 && irisOpen < 0.96 && (
          <circle cx="598" cy="995" r={irisR} fill="none" stroke="#FFD166" strokeWidth="18" />
        )}
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 5 (FULL-BLEED 1080x1920): PETA SARAF JANTUNG -> OTAK & NYERI ULU HATI
// ---------------------------------------------------------------------------
const Act5NerveMapFullBleed: React.FC<{
  t: number;
  actProgress: number;
  irisIn: number;
}> = ({ t, actProgress, irisIn }) => {
  if (irisIn <= 0.01) return null;

  const irisR = lerp(20, 1460, irisIn);
  const pulse = (t * 1.15) % 1;
  const calloutOp = smootherstep(clamp((actProgress - 0.08) * 3.5, 0, 1));

  const craneY = lerp(-75, 20, smootherstep(clamp(actProgress * 1.35, 0, 1)));
  const craneScale = lerp(1.12, 1.0, smootherstep(clamp(actProgress * 1.35, 0, 1)));

  const impulsesUp = [0, 1, 2].map((i) => {
    const p = (t * 0.85 + i * 0.33) % 1;
    if (p < 0.42) {
      const k = p / 0.42;
      return { x: lerp(568, 336, k), y: lerp(995, 955, k) };
    }
    const k = (p - 0.42) / 0.58;
    return { x: 336, y: lerp(955, 520, k) };
  });

  const impulsesDown = [0, 1].map((i) => {
    const p = (t * 0.85 + i * 0.5) % 1;
    return { x: lerp(336, 560, p), y: lerp(955, 1185, p) };
  });

  return (
    <svg
      viewBox="0 0 1080 1920"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    >
      <defs>
        <clipPath id="k5Iris">
          <circle cx="540" cy="960" r={irisR} />
        </clipPath>
        <radialGradient id="k5Bg" cx="50%" cy="42%" r="72%">
          <stop offset="0%" stopColor="#1D4E89" />
          <stop offset="56%" stopColor="#0E2A4F" />
          <stop offset="100%" stopColor="#061229" />
        </radialGradient>
      </defs>

      <g clipPath="url(#k5Iris)">
        <rect x="0" y="0" width="1080" height="1920" fill="url(#k5Bg)" />
        <SunburstRays
          cx={336}
          cy={500}
          radius={1350}
          color="#4CC9F0"
          opacity={0.11}
          rotDeg={t * 4}
          rayCount={12}
        />

        <g transform={`translate(540 ${960 + craneY}) scale(${craneScale}) translate(-540 -960)`}>
          <path
            d="M 435 585 L 435 660 C 275 688, 175 765, 158 900 L 138 1580 L 942 1580 L 922 900 C 905 765, 805 688, 645 660 L 645 585 Z"
            fill="#13315C"
          />
          <path
            d="M 435 585 L 435 660 C 275 688, 175 765, 158 900 L 138 1580 L 540 1580 L 540 585 Z"
            fill="#1D4478"
            opacity="0.52"
          />

          <circle cx="540" cy="495" r="138" fill="#13315C" />
          <g transform="translate(540 490)">
            <path
              d="M -78 12 C -96 -42, -46 -86, 6 -78 C 58 -86, 98 -42, 82 14 C 92 48, 56 76, 12 66 C -34 78, -86 52, -78 12 Z"
              fill="#FF758F"
            />
            <path
              d="M -78 12 C -96 -42, -46 -86, 6 -78 L 6 66 C -34 78, -86 52, -78 12 Z"
              fill="#FF9EB1"
              opacity="0.55"
            />
            <circle cx="0" cy="0" r={72 + pulse * 55} fill="none" stroke="#FFD166" strokeWidth="5" opacity={(1 - pulse) * 0.8} />
          </g>

          <g transform={`translate(715 ${435 + Math.sin(t * 4) * 8})`}>
            <circle cx="0" cy="0" r="36" fill="#FFD166" />
            <text x="0" y="13" fill="#0E2A4F" fontSize="40" fontWeight="900" textAnchor="middle" fontFamily="Segoe UI, Inter, system-ui, sans-serif">
              ?
            </text>
          </g>

          <path d="M 336 1320 L 336 530 Q 336 495, 455 495" fill="none" stroke="#0284C7" strokeWidth="20" strokeLinecap="round" opacity="0.6" />
          <path d="M 336 1320 L 336 530 Q 336 495, 455 495" fill="none" stroke="#7DD3FC" strokeWidth="5" strokeDasharray="12 10" />

          <path d="M 215 1062 Q 540 1004, 865 1062" fill="none" stroke="#4CC9F0" strokeWidth="7" strokeDasharray="14 10" opacity="0.5" />

          <path
            d="M 505 764 C 440 770, 418 840, 440 916 C 460 986, 536 1028, 622 1034 C 680 1030, 716 968, 708 894 C 698 812, 628 754, 562 778 C 538 762, 522 764, 505 764 Z"
            fill="#E6214D"
          />
          <ellipse cx="574" cy="996" rx="78" ry="32" fill="#FFD166" opacity={0.58 + Math.sin(t * 7) * 0.34} />

          <path
            d="M 532 1054 L 532 1118 C 482 1126, 448 1178, 462 1246 C 476 1328, 568 1372, 662 1344 C 724 1326, 756 1266, 786 1248 L 786 1200 C 734 1206, 694 1246, 642 1242 C 590 1240, 578 1190, 586 1132 L 586 1054 Z"
            fill="#F59E0B"
          />
          <path
            d="M 532 1054 L 532 1118 C 482 1126, 448 1178, 462 1246 C 476 1318, 545 1356, 602 1348 C 556 1314, 538 1258, 546 1188 Z"
            fill="#FFE066"
            opacity="0.35"
          />

          <circle cx="560" cy="1185" r={30 + pulse * 96} fill="none" stroke="#FF4D6D" strokeWidth="8" opacity={1 - pulse} />
          <circle cx="560" cy="1185" r="38" fill="#FF4D6D" opacity="0.65" />

          <path d="M 568 995 Q 452 976, 336 955" fill="none" stroke="#FFD166" strokeWidth="11" strokeLinecap="round" />
          <path d="M 560 1185 Q 442 1086, 336 955" fill="none" stroke="#FF4D6D" strokeWidth="11" strokeLinecap="round" strokeDasharray="14 10" />

          <circle cx="336" cy="955" r={24 + Math.sin(t * 6.5) * 4} fill="#FFD166" />
          <circle cx="336" cy="955" r="10" fill="#061229" />

          {impulsesUp.map((pt, i) => (
            <circle key={`u${i}`} cx={pt.x} cy={pt.y} r="13" fill="#FFF3B0" stroke="#F59E0B" strokeWidth="4" />
          ))}
          {impulsesDown.map((pt, i) => (
            <circle key={`d${i}`} cx={pt.x} cy={pt.y} r="13" fill="#FF4D6D" stroke="#FFE4E6" strokeWidth="4" />
          ))}

          <SparkleStar x={180} y={560} size={22} color="#4CC9F0" t={t} phase={0.6} />
          <SparkleStar x={885} y={700} size={24} color="#FFD166" t={t} phase={1.8} />

          <KurzTag px={455} py={495} lx={205} ly={495} label="OTAK BINGUNG" bg="#4CC9F0" fg="#061229" opacity={calloutOp} />
          <KurzTag px={645} py={960} lx={865} ly={845} label="JANTUNG BAWAH" bg="#FFD166" fg="#061229" opacity={calloutOp} />
          <KurzTag px={336} py={955} lx={195} ly={955} label="SARAF SAMA" bg="#FFD166" fg="#061229" opacity={calloutOp} />
          <KurzTag px={560} py={1185} lx={845} ly={1255} label="NYERI ULU HATI" bg="#FF4D6D" fg="#FFFFFF" opacity={calloutOp} />
        </g>

        {irisIn > 0.02 && irisIn < 0.96 && (
          <circle cx="540" cy="960" r={irisR} fill="none" stroke="#4CC9F0" strokeWidth="16" />
        )}
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 6 (FULL-BLEED 1080x1920): PENUTUP HANGAT EMERALD + EDUKASI KELUARGA
// ---------------------------------------------------------------------------
const Act6FinaleFullBleed: React.FC<{
  t: number;
  actProgress: number;
  irisIn: number;
  fps: number;
}> = ({ t, actProgress, irisIn, fps }) => {
  if (irisIn <= 0.01) return null;

  const irisR = lerp(20, 1460, irisIn);
  const beat = getHeartbeatScale(t, 0.9);
  const floatY = Math.sin(t * 2.4) * 10;
  const items = [
    "Kenali nyeri ulu hati & keringat dingin",
    "Jangan tunda hanya dengan kerokan",
    "Segera bawa ke IGD / pertolongan medis",
  ];

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      >
        <defs>
          <clipPath id="k6Iris">
            <circle cx="540" cy="760" r={irisR} />
          </clipPath>
          <radialGradient id="k6Bg" cx="50%" cy="38%" r="72%">
            <stop offset="0%" stopColor="#06D6A0" />
            <stop offset="52%" stopColor="#118AB2" />
            <stop offset="100%" stopColor="#073B4C" />
          </radialGradient>
        </defs>

        <g clipPath="url(#k6Iris)">
          <rect x="0" y="0" width="1080" height="1920" fill="url(#k6Bg)" />
          <SunburstRays
            cx={540}
            cy={700}
            radius={1350}
            color="#FFFFFF"
            opacity={0.14}
            rotDeg={t * 6}
            rayCount={14}
          />

          <path
            d="M -40 1580 Q 320 1470, 680 1560 T 1140 1510 L 1140 1960 L -40 1960 Z"
            fill="#052C3A"
            opacity="0.72"
          />

          <ellipse cx="540" cy="968" rx="165" ry="24" fill="rgba(4, 24, 34, 0.36)" />

          <g transform={`translate(540 ${705 + floatY})`}>
            <circle cx="0" cy="0" r="245" fill="rgba(255, 255, 255, 0.14)" />
            <path
              d="M 0 -208 L 164 -146 L 164 4 C 164 122, 96 198, 0 242 C -96 198, -164 122, -164 4 L -164 -146 Z"
              fill="rgba(4, 24, 34, 0.32)"
              transform="translate(14 16)"
            />
            <path
              d="M 0 -208 L 164 -146 L 164 4 C 164 122, 96 198, 0 242 C -96 198, -164 122, -164 4 L -164 -146 Z"
              fill="#059669"
            />
            <path
              d="M 0 -208 L 0 242 C -96 198, -164 122, -164 4 L -164 -146 Z"
              fill="#10B981"
            />
            <g transform={`scale(${beat})`}>
              <path
                d="M 0 92 C -72 42, -112 -4, -112 -52 C -112 -92, -80 -120, -44 -120 C -20 -120, -6 -108, 0 -92 C 6 -108, 20 -120, 44 -120 C 80 -120, 112 -92, 112 -52 C 112 -4, 72 42, 0 92 Z"
                fill="#FF4D6D"
              />
              <path
                d="M 0 92 C 72 42, 112 -4, 112 -52 C 112 -92, 80 -120, 44 -120 C 20 -120, 6 -108, 0 -92 Z"
                fill="#D90429"
              />
            </g>
          </g>

          <SparkleStar x={215} y={530} size={26} color="#FFF3B0" t={t} phase={0.4} />
          <SparkleStar x={865} y={560} size={22} color="#FFD166" t={t} phase={1.5} />
          <SparkleStar x={850} y={890} size={20} color="#FFFFFF" t={t} phase={2.7} />

          {irisIn > 0.02 && irisIn < 0.96 && (
            <circle cx="540" cy="760" r={irisR} fill="none" stroke="#FFF3B0" strokeWidth="18" />
          )}
        </g>
      </svg>

      {irisIn > 0.55 && (
        <>
          <div
            style={{
              position: "absolute",
              top: 1020,
              left: 72,
              right: 72,
              display: "flex",
              flexDirection: "column",
              gap: 16,
              opacity: clamp((irisIn - 0.55) / 0.45, 0, 1),
            }}
          >
            {items.map((txt, idx) => {
              const sp = spring({
                frame: Math.max(0, Math.round(actProgress * 4.5 * fps) - idx * 8),
                fps,
                config: { damping: 14, stiffness: 185 },
              });
              return (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 18,
                    padding: "18px 26px",
                    borderRadius: 22,
                    background: "#072B38",
                    border: "3px solid #FFD166",
                    transform: `translateY(${lerp(36, 0, sp)}px)`,
                    opacity: sp,
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      background: "#FFD166",
                      color: "#072B38",
                      fontSize: 24,
                      fontWeight: 900,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </div>
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 900,
                      color: "#FFFFFF",
                      lineHeight: 1.2,
                    }}
                  >
                    {txt}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Signature Host @bekti_2d PNG transparan hadir ramah di penutup */}
          <div
            style={{
              position: "absolute",
              bottom: 245,
              left: 28,
              opacity: clamp((irisIn - 0.65) / 0.35, 0, 1),
              transform: `translateY(${Math.sin(t * 3.2) * 5}px)`,
            }}
          >
            <Img
              src={staticFile("poses/9.png")}
              style={{ height: 270, objectFit: "contain" }}
            />
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// KOMPONEN UTAMA v6.0: FULL-BLEED KURZGESAGT 2.5D CINEMA
// ---------------------------------------------------------------------------
export const HeartJourneyWorld: React.FC<HeartJourneyProps> = ({
  series,
  durationSeconds,
  captions,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const nowSec = frame / Math.max(1, fps);
  const totalProgress = clamp(frame / Math.max(1, durationInFrames), 0, 1);

  const cues = React.useMemo(
    () => extractActCues(durationSeconds, captions),
    [durationSeconds, captions]
  );

  // Transisi Lensa Pembesar & Iris Tajam (0% Double-Exposure Keruh)
  const iris12 = smootherstep((nowSec - (cues.t1 - 0.55)) / 1.15);
  const iris23 = smootherstep((nowSec - (cues.t2 - 0.5)) / 1.15);
  const iris45 = smootherstep((nowSec - (cues.t4 - 0.55)) / 1.15);
  const iris56 = smootherstep((nowSec - (cues.t5 - 0.5)) / 1.1);

  const steps = ["GEJALA", "KORONER", "PLAK", "SARAF", "TINDAKAN"];
  let activeAct = 0;
  if (nowSec >= cues.t5) activeAct = 5;
  else if (nowSec >= cues.t4) activeAct = 4;
  else if (nowSec >= cues.t3) activeAct = 3;
  else if (nowSec >= cues.t2) activeAct = 2;
  else if (nowSec >= cues.t1) activeAct = 1;

  const actHeaders = [
    {
      step: 0,
      badge: "WASPADA GEJALA",
      headline: "BUKAN MASUK ANGIN",
      pillBg: "#160A26",
      pillFg: "#FFD166",
      start: cues.t0,
    },
    {
      step: 1,
      badge: "PROSES KORONER",
      headline: "ALIRAN DARAH TERHENTI",
      pillBg: "#FFD166",
      pillFg: "#1E0B36",
      start: cues.t1,
    },
    {
      step: 2,
      badge: "PENYEBAB UTAMA",
      headline: "PLAK KOLESTEROL MENUMPUK",
      pillBg: "#FFD166",
      pillFg: "#1D0516",
      start: cues.t2,
    },
    {
      step: 3,
      badge: "MOMEN KRITIS",
      headline: "PLAK PECAH & MENYUMBAT",
      pillBg: "#FF4D6D",
      pillFg: "#FFFFFF",
      start: cues.t3,
    },
    {
      step: 4,
      badge: "JEBAKAN SARAF",
      headline: "MIRIP ASAM LAMBUNG",
      pillBg: "#4CC9F0",
      pillFg: "#061229",
      start: cues.t4,
    },
    {
      step: 4,
      badge: "EDUKASI KELUARGA",
      headline: "JANGAN TERLAMBAT BERTINDAK",
      pillBg: "#FFD166",
      pillFg: "#072B38",
      start: cues.t5,
    },
  ];

  const meta = actHeaders[activeAct];
  const actLocalFrame = Math.max(0, Math.round((nowSec - meta.start) * fps));
  const hudSpring = spring({
    frame: actLocalFrame,
    fps,
    config: { damping: 13, stiffness: 195 },
  });

  const activeCaption = captions.find(
    (c) => nowSec >= c.start - 0.05 && nowSec <= c.end + 0.12
  );
  const capLocalFrame = activeCaption
    ? Math.max(0, frame - Math.floor(activeCaption.start * fps))
    : 0;
  const capSpring = spring({
    frame: capLocalFrame,
    fps,
    config: { damping: 14, stiffness: 220 },
  });

  const sfxMoments = [
    { at: 0, file: "sfx/sfx_boom.wav", vol: 0.30 },
    { at: Math.max(0.2, cues.t1 - 0.4), file: "sfx/sfx_whoosh.wav", vol: 0.28 },
    { at: Math.max(0.4, cues.t2 - 0.35), file: "sfx/sfx_whoosh.wav", vol: 0.28 },
    { at: Math.max(0.6, cues.t3), file: "sfx/sfx_warning.wav", vol: 0.34 },
    { at: Math.max(0.8, cues.t4 - 0.4), file: "sfx/sfx_whoosh.wav", vol: 0.26 },
    { at: Math.max(1.0, cues.t5), file: "sfx/sfx_ding.wav", vol: 0.30 },
  ];

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0B1024",
        fontFamily: "'Segoe UI', Inter, system-ui, -apple-system, sans-serif",
        color: "#FFFFFF",
        overflow: "hidden",
      }}
    >
      <Audio src={staticFile("audio.mp3")} volume={1.0} />
      <Loop durationInFrames={Math.round(20 * fps)}>
        <Audio src={staticFile("sfx/bgm_ambient.wav")} volume={0.13} />
      </Loop>

      {sfxMoments.map((m, idx) => (
        <Sequence
          key={idx}
          from={Math.max(0, Math.round(m.at * fps))}
          durationInFrames={Math.round(2.0 * fps)}
        >
          <Audio src={staticFile(m.file)} volume={m.vol} />
        </Sequence>
      ))}

      {/* TUMPUKAN PANGGUNG FULL-BLEED 1080x1920 */}
      {iris12 < 0.99 && (
        <Act1CharacterFullBleed t={nowSec} dive12={iris12} />
      )}

      {iris12 > 0.01 && iris23 < 0.99 && (
        <Act2MacroHeartFullBleed
          t={nowSec}
          actSec={Math.max(0, nowSec - cues.t1)}
          actDur={Math.max(3, cues.t2 - cues.t1)}
          irisIn={iris12}
          lensToTunnel={iris23}
        />
      )}

      {iris23 > 0.01 && iris45 < 0.99 && (
        <Act34DiagonalArteryFullBleed
          t={nowSec}
          tunnelTime={Math.max(0, nowSec - cues.t2)}
          ruptureTime={nowSec - cues.t3}
          irisOpen={iris23}
          fps={fps}
        />
      )}

      {iris45 > 0.01 && iris56 < 0.99 && (
        <Act5NerveMapFullBleed
          t={nowSec}
          actProgress={clamp(
            (nowSec - cues.t4) / Math.max(2, cues.t5 - cues.t4),
            0,
            1
          )}
          irisIn={iris45}
        />
      )}

      {iris56 > 0.01 && (
        <Act6FinaleFullBleed
          t={nowSec}
          actProgress={clamp(
            (nowSec - cues.t5) / Math.max(2, cues.tEnd - cues.t5),
            0,
            1
          )}
          irisIn={iris56}
          fps={fps}
        />
      )}

      {/* 1. GARIS PROGRES ULTRA-BERSIH DI TEPI ATAS */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 10,
          background: "rgba(9, 13, 30, 0.45)",
        }}
      >
        <div
          style={{
            width: `${totalProgress * 100}%`,
            height: "100%",
            background: "linear-gradient(90deg, #FFD166, #FF4D6D, #06D6A0)",
          }}
        />
      </div>

      {/* Indikator Seri & Tahapan Minimalis */}
      <div
        style={{
          position: "absolute",
          top: 42,
          left: 44,
          right: 44,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span
          style={{
            padding: "6px 16px",
            borderRadius: 999,
            background: "rgba(9, 13, 30, 0.72)",
            fontSize: 18,
            fontWeight: 900,
            letterSpacing: 1.5,
            color: "#FFD166",
          }}
        >
          ● {series}
        </span>

        <div
          style={{
            display: "flex",
            gap: 10,
            padding: "6px 16px",
            borderRadius: 999,
            background: "rgba(9, 13, 30, 0.68)",
          }}
        >
          {steps.map((lbl, idx) => (
            <span
              key={idx}
              style={{
                fontSize: 15,
                fontWeight: idx === meta.step ? 900 : 600,
                color:
                  idx === meta.step
                    ? "#FFD166"
                    : idx < meta.step
                    ? "#FFFFFF"
                    : "rgba(255,255,255,0.42)",
                letterSpacing: 0.6,
              }}
            >
              {lbl}
            </span>
          ))}
        </div>
      </div>

      {/* 2. JUDUL KURZGESAGT TEGAS & BERSIH */}
      <div
        style={{
          position: "absolute",
          top: 122,
          left: 44,
          right: 44,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          transform: `translateY(${lerp(-20, 0, hudSpring)}px) scale(${lerp(
            0.94,
            1,
            hudSpring
          )})`,
          opacity: hudSpring,
        }}
      >
        <div
          style={{
            padding: "8px 24px",
            borderRadius: 999,
            background: meta.pillBg,
            color: meta.pillFg,
            fontSize: 22,
            fontWeight: 900,
            letterSpacing: 1.8,
            marginBottom: 12,
          }}
        >
          {meta.badge}
        </div>
        <div
          style={{
            fontSize: 54,
            fontWeight: 900,
            textAlign: "center",
            lineHeight: 1.1,
            color: "#FFFFFF",
            textShadow:
              "0 6px 0 rgba(9, 13, 30, 0.85), 0 12px 24px rgba(9, 13, 30, 0.55)",
            maxWidth: 980,
          }}
        >
          {meta.headline}
        </div>
      </div>

      {/* 3. SUBTITLE KARAOKE BERSIH TANPA KOTAK HITAM */}
      {activeCaption && (
        <div
          style={{
            position: "absolute",
            bottom: 128,
            left: 52,
            right: 52,
            display: "flex",
            justifyContent: "center",
            transform: `scale(${lerp(0.92, 1, capSpring)})`,
          }}
        >
          <div
            style={{
              fontSize: 50,
              fontWeight: 900,
              lineHeight: 1.24,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "8px 18px",
              maxWidth: 960,
              textAlign: "center",
            }}
          >
            {activeCaption.words.map((w, idx) => {
              const isSpeaking =
                nowSec >= w.start - 0.04 && nowSec <= w.end + 0.06;
              const isSpoken = nowSec > w.end + 0.06;
              return (
                <span
                  key={idx}
                  style={{
                    color: isSpeaking
                      ? "#FFD166"
                      : isSpoken
                      ? "#FFFFFF"
                      : "#E2E8F0",
                    transform: isSpeaking ? "scale(1.09)" : "scale(1.0)",
                    display: "inline-block",
                    WebkitTextStroke: "2.5px #090D1E",
                    paintOrder: "stroke fill",
                    textShadow:
                      "0 5px 0 #090D1E, 3px 3px 0 #090D1E, -3px 3px 0 #090D1E, 0 -2px 0 #090D1E",
                  }}
                >
                  {w.word}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
