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

const mixChannel = (a: number, b: number, t: number): number =>
  Math.round(lerp(a, b, clamp(t, 0, 1)));

const mixRgb = (
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): string =>
  `rgb(${mixChannel(c1[0], c2[0], t)}, ${mixChannel(c1[1], c2[1], t)}, ${mixChannel(
    c1[2],
    c2[2],
    t
  )})`;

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
    t1 + 3.5,
    0.34
  );
  const t2 = clamp(Math.max(raw2, t1 + 4.8), duration * 0.29, duration * 0.44);

  const raw3 = findFirstTime(
    ["pecah", "gumpalan", "menyumbat", "seketika"],
    t2 + 3.0,
    0.47
  );
  const t3 = clamp(Math.max(raw3, t2 + 4.2), duration * 0.43, duration * 0.59);

  const raw4 = findFirstTime(
    ["kenapa", "bawah", "saraf", "lambung", "mual"],
    t3 + 4.0,
    0.63
  );
  const t4 = clamp(Math.max(raw4, t3 + 5.2), duration * 0.58, duration * 0.77);

  const raw5 = findFirstTime(
    ["bagikan", "keluarga", "pertolongan", "medis"],
    t4 + 5.0,
    0.84
  );
  const t5 = clamp(Math.max(raw5, t4 + 5.8), duration * 0.78, duration * 0.90);

  return { t0: 0, t1, t2, t3, t4, t5, tEnd: duration };
};

// Label penunjuk datar ala Kurzgesagt (ringan di CPU)
const PaperFlag: React.FC<{
  x: number;
  y: number;
  tx: number;
  ty: number;
  label: string;
  color: string;
  opacity: number;
}> = ({ x, y, tx, ty, label, color, opacity }) => {
  if (opacity <= 0.02) return null;
  const w = Math.max(108, label.length * 11.8 + 30);
  const bx = tx - w / 2;
  return (
    <g opacity={opacity}>
      <line
        x1={x}
        y1={y}
        x2={tx}
        y2={ty}
        stroke={color}
        strokeWidth={3}
        strokeDasharray="6 5"
      />
      <circle cx={x} cy={y} r={7} fill={color} />
      <circle cx={x} cy={y} r={3} fill="#090D1E" />
      <rect
        x={bx + 4}
        y={ty - 16}
        width={w}
        height={38}
        rx={12}
        fill="rgba(4, 7, 18, 0.55)"
      />
      <rect
        x={bx}
        y={ty - 20}
        width={w}
        height={38}
        rx={12}
        fill="#0D142B"
        stroke={color}
        strokeWidth={2.5}
      />
      <text
        x={tx}
        y={ty + 6}
        fill="#FFFFFF"
        fontSize={18}
        fontWeight={800}
        textAnchor="middle"
        fontFamily="Segoe UI, Inter, system-ui, sans-serif"
      >
        {label}
      </text>
    </g>
  );
};

// Detak jantung lub-dub realistis
const getHeartbeatScale = (t: number, intensity = 1.0): number => {
  const phase = t % 0.92;
  if (phase < 0.14) {
    return 1 + Math.sin((phase / 0.14) * Math.PI) * 0.048 * intensity;
  }
  if (phase > 0.22 && phase < 0.34) {
    return 1 + Math.sin(((phase - 0.22) / 0.12) * Math.PI) * 0.026 * intensity;
  }
  return 1;
};

// ---------------------------------------------------------------------------
// ACT 1: SILUET DADA BERLAPIS KERTAS (BUKAN MASUK ANGIN)
// ---------------------------------------------------------------------------
const TorsoPaperCutLayer: React.FC<{
  t: number;
  diveProgress: number;
  opacity: number;
  calloutOp: number;
}> = ({ t, diveProgress, opacity, calloutOp }) => {
  if (opacity <= 0.01) return null;

  const torsoZoom = lerp(1.0, 2.55, diveProgress);
  const torsoTx = lerp(0, -35, diveProgress);
  const torsoTy = lerp(0, 125, diveProgress);
  const ribsSpread = lerp(0, 62, diveProgress);
  const beat = getHeartbeatScale(t, 1.0);
  const pulse = (t * 0.95) % 1;

  const sweats = [
    { x: 318, off: 0.0, s: 1.0 },
    { x: 472, off: 0.35, s: 0.85 },
    { x: 286, off: 0.68, s: 0.78 },
  ];

  const ekgShift = (t * 140) % 220;

  return (
    <svg
      viewBox="0 0 900 900"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        opacity,
      }}
    >
      <defs>
        <linearGradient id="pjTorsoBase" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E294B" />
          <stop offset="100%" stopColor="#111833" />
        </linearGradient>
        <linearGradient id="pjTorsoShade" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#2A3966" />
          <stop offset="100%" stopColor="#162040" />
        </linearGradient>
        <linearGradient id="pjHeartMini" x1="20%" y1="10%" x2="90%" y2="90%">
          <stop offset="0%" stopColor="#FF5C77" />
          <stop offset="100%" stopColor="#C81E4A" />
        </linearGradient>
        <linearGradient id="pjStomMini" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <clipPath id="pjEkgClip">
          <rect x="234" y="722" width="432" height="50" rx="12" />
        </clipPath>
      </defs>

      <g
        transform={`translate(${450 + torsoTx} ${450 + torsoTy}) scale(${torsoZoom}) translate(-450 -450)`}
      >
        {/* Bayangan kertas datar */}
        <path
          d="M 382 118 L 382 184 C 276 205, 206 260, 195 362 L 185 780 L 745 780 L 735 362 C 724 260, 654 205, 548 184 L 548 118 Z"
          fill="rgba(3, 6, 16, 0.52)"
        />
        {/* Badan tubuh utama lineless */}
        <path
          d="M 368 106 L 368 172 C 262 194, 192 248, 180 350 L 170 770 L 730 770 L 720 350 C 708 248, 638 194, 532 172 L 532 106 Z"
          fill="url(#pjTorsoBase)"
        />
        {/* Split-shading kiri terang */}
        <path
          d="M 368 106 L 368 172 C 262 194, 192 248, 180 350 L 170 770 L 450 770 L 450 106 Z"
          fill="url(#pjTorsoShade)"
          opacity="0.55"
        />

        {/* Rongga dada potongan kertas berlapis */}
        <ellipse cx="450" cy="425" rx="198" ry="220" fill="#0B1024" />
        <ellipse cx="450" cy="425" rx="172" ry="194" fill="#131B36" />

        {/* Diafragma lengkung */}
        <path
          d="M 278 518 Q 450 470, 622 518 L 622 544 Q 450 496, 278 544 Z"
          fill="#263358"
        />

        {/* Area Lambung / Ulu Hati */}
        <path
          d="M 442 528 C 402 536, 378 578, 392 624 C 406 672, 472 695, 534 674 C 572 660, 588 625, 608 614 L 608 584 C 574 588, 545 612, 512 608 C 482 604, 476 570, 480 532 Z"
          fill="url(#pjStomMini)"
          opacity="0.82"
        />

        {/* Gelombang peringatan nyeri ulu hati */}
        <circle
          cx="458"
          cy="562"
          r={24 + pulse * 78}
          fill="none"
          stroke="#FF4D6D"
          strokeWidth="6"
          opacity={(1 - pulse) * 0.85}
        />
        <circle
          cx="458"
          cy="562"
          r={16 + ((pulse + 0.5) % 1) * 78}
          fill="none"
          stroke="#FFD166"
          strokeWidth="4"
          opacity={(1 - ((pulse + 0.5) % 1)) * 0.7}
        />
        <circle cx="458" cy="562" r="22" fill="#FF4D6D" opacity="0.85" />

        {/* Jantung mini berdetak (titik bidik zoom kamera) */}
        <g transform={`translate(476 385) scale(${beat}) translate(-476 -385)`}>
          <path
            d="M 442 308 C 396 312, 376 358, 386 410 C 398 468, 456 502, 518 506 C 556 506, 582 462, 578 408 C 572 346, 524 298, 476 316 C 460 306, 452 308, 442 308 Z"
            fill="rgba(5, 8, 18, 0.45)"
            transform="translate(8 10)"
          />
          <path
            d="M 442 308 C 396 312, 376 358, 386 410 C 398 468, 456 502, 518 506 C 556 506, 582 462, 578 408 C 572 346, 524 298, 476 316 C 460 306, 452 308, 442 308 Z"
            fill="url(#pjHeartMini)"
          />
          <path
            d="M 452 325 C 420 332, 408 366, 414 405 C 420 438, 446 462, 478 475 C 455 446, 446 408, 452 365 Z"
            fill="#FF8FA3"
            opacity="0.45"
          />
        </g>

        {/* Tulang rusuk kertas membelah secara paralaks saat kamera menyelam */}
        <g opacity={1 - diveProgress * 0.9}>
          {[298, 354, 410, 466].map((ry, idx) => (
            <g key={idx}>
              <path
                d={`M ${250 - ribsSpread} ${ry} Q ${335 - ribsSpread} ${ry - 18}, ${408 - ribsSpread} ${ry + 12}`}
                fill="none"
                stroke="#384A7A"
                strokeWidth="16"
                strokeLinecap="round"
                opacity="0.62"
              />
              <path
                d={`M ${650 + ribsSpread} ${ry} Q ${565 + ribsSpread} ${ry - 18}, ${492 + ribsSpread} ${ry + 12}`}
                fill="none"
                stroke="#384A7A"
                strokeWidth="16"
                strokeLinecap="round"
                opacity="0.62"
              />
            </g>
          ))}
        </g>

        {/* Tetesan keringat dingin */}
        {sweats.map((s, i) => {
          const p = (t * 0.58 + s.off) % 1;
          const sy = 190 + p * 125;
          const op = p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 0.9;
          return (
            <g
              key={i}
              transform={`translate(${s.x} ${sy}) scale(${s.s})`}
              opacity={op * (1 - diveProgress)}
            >
              <path
                d="M 0 -16 C 10 -2, 13 6, 13 12 A 13 13 0 1 1 -13 12 C -13 6, -10 -2, 0 -16 Z"
                fill="#4CC9F0"
              />
              <circle cx="-4" cy="10" r="3.5" fill="#E0F7FF" />
            </g>
          );
        })}

        {/* Pita monitor EKG berjalan kontinu */}
        <g opacity={1 - diveProgress}>
          <rect
            x="220"
            y="718"
            width="460"
            height="58"
            rx="18"
            fill="#0B1124"
            stroke="#2D3D68"
            strokeWidth="2.5"
          />
          <g clipPath="url(#pjEkgClip)">
            {[0, 1, 2].map((k) => {
              const ox = 230 + k * 220 - ekgShift;
              return (
                <path
                  key={k}
                  d={`M ${ox} 748 L ${ox + 68} 748 L ${ox + 82} 736 L ${ox + 94} 758 L ${ox + 108} 726 L ${ox + 122} 768 L ${ox + 136} 748 L ${ox + 220} 748`}
                  fill="none"
                  stroke="#FF4D6D"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          </g>
        </g>

        <PaperFlag
          x={520}
          y={365}
          tx={720}
          ty={275}
          label="OTOT JANTUNG"
          color="#FF5C77"
          opacity={calloutOp * (1 - diveProgress)}
        />
        <PaperFlag
          x={458}
          y={562}
          tx={195}
          ty={565}
          label="NYERI ULU HATI"
          color="#FFD166"
          opacity={calloutOp * (1 - diveProgress)}
        />
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 2: JANTUNG ANATOMIS FLAT PAPER-CUT 2.5D + ARTERI KORONER
// ---------------------------------------------------------------------------
const MacroHeartPaperLayer: React.FC<{
  t: number;
  enterProgress: number;
  tunnelDiveProgress: number;
  ischemiaProgress: number;
  opacity: number;
  calloutOp: number;
}> = ({
  t,
  enterProgress,
  tunnelDiveProgress,
  ischemiaProgress,
  opacity,
  calloutOp,
}) => {
  if (opacity <= 0.01) return null;

  const baseScale = lerp(0.76, 1.06, enterProgress);
  const diveScale = lerp(baseScale, 4.6, tunnelDiveProgress);
  const camFocusX = lerp(450, 488, tunnelDiveProgress);
  const camFocusY = lerp(450, 502, tunnelDiveProgress);
  const driftX = Math.sin(t * 0.8) * 6 * (1 - tunnelDiveProgress);
  const driftY = Math.cos(t * 0.65) * 6 * (1 - tunnelDiveProgress);

  const beat = getHeartbeatScale(t, 1 - ischemiaProgress * 0.35);
  const alarmRing = (t * 1.15) % 1;

  const o2Dots = [0, 1, 2, 3, 4].map((i) => {
    const p = (t * 0.72 + i * 0.2) % 1;
    const x = 442 + p * 46 + Math.sin(p * Math.PI) * 14;
    const y = 315 + p * 184;
    return { x, y, op: p > 0.9 ? 0.3 : 1.0 };
  });

  return (
    <svg
      viewBox="0 0 900 900"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        opacity,
      }}
    >
      <defs>
        <linearGradient id="pjHeartLight" x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="#FF5D7A" />
          <stop offset="55%" stopColor="#DC264B" />
          <stop offset="100%" stopColor="#9E1938" />
        </linearGradient>
        <linearGradient id="pjHeartDark" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#B81D40" />
          <stop offset="100%" stopColor="#6B0F28" />
        </linearGradient>
        <linearGradient id="pjAortaMain" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FF758F" />
          <stop offset="100%" stopColor="#B91C3B" />
        </linearGradient>
        <linearGradient id="pjVenaMain" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#4CC9F0" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <clipPath id="pjHeartBodyClip">
          <path d="M 358 292 C 276 298, 232 384, 248 488 C 266 606, 366 694, 502 724 C 554 736, 602 706, 624 648 C 664 548, 658 408, 598 328 C 560 280, 498 274, 446 292 C 414 278, 384 288, 358 292 Z" />
        </clipPath>
      </defs>

      <g
        transform={`translate(${450 + driftX} ${450 + driftY}) scale(${diveScale}) translate(${-camFocusX} ${-camFocusY})`}
      >
        <circle cx="450" cy="465" r="335" fill="rgba(255, 77, 109, 0.09)" />
        <circle cx="450" cy="465" r="275" fill="rgba(255, 77, 109, 0.07)" />

        <g transform={`translate(450 480) scale(${beat}) translate(-450 -480)`}>
          {/* Vena Kava Superior */}
          <rect x="314" y="156" width="58" height="170" rx="18" fill="rgba(5, 8, 20, 0.45)" transform="translate(10 12)" />
          <rect x="314" y="156" width="58" height="170" rx="18" fill="url(#pjVenaMain)" />
          <rect x="314" y="156" width="24" height="170" rx="12" fill="#72EFDD" opacity="0.28" />

          {/* 3 Cabang Arteri Atas Aorta */}
          <path d="M 432 162 L 432 108 M 474 148 L 474 96 M 516 162 L 516 112" stroke="#D9264B" strokeWidth="26" strokeLinecap="round" />
          <path d="M 426 162 L 426 108 M 468 148 L 468 96 M 510 162 L 510 112" stroke="#FF8FA3" strokeWidth="8" strokeLinecap="round" opacity="0.45" />

          {/* Lengkung Aorta */}
          <path
            d="M 412 296 L 412 204 C 412 128, 542 128, 542 208 L 542 302 L 490 302 L 490 212 C 490 180, 464 180, 464 212 L 464 296 Z"
            fill="rgba(5, 8, 20, 0.45)"
            transform="translate(10 12)"
          />
          <path
            d="M 412 296 L 412 204 C 412 128, 542 128, 542 208 L 542 302 L 490 302 L 490 212 C 490 180, 464 180, 464 212 L 464 296 Z"
            fill="url(#pjAortaMain)"
          />

          {/* Arteri Pulmonalis */}
          <path
            d="M 454 310 C 482 246, 554 230, 624 242 L 624 290 C 572 280, 526 296, 506 336 Z"
            fill="url(#pjVenaMain)"
          />

          {/* Bayangan datar otot jantung */}
          <path
            d="M 358 292 C 276 298, 232 384, 248 488 C 266 606, 366 694, 502 724 C 554 736, 602 706, 624 648 C 664 548, 658 408, 598 328 C 560 280, 498 274, 446 292 C 414 278, 384 288, 358 292 Z"
            fill="rgba(4, 7, 18, 0.52)"
            transform="translate(16 18)"
          />

          {/* Badan Jantung Utama Lineless */}
          <path
            d="M 358 292 C 276 298, 232 384, 248 488 C 266 606, 366 694, 502 724 C 554 736, 602 706, 624 648 C 664 548, 658 408, 598 328 C 560 280, 498 274, 446 292 C 414 278, 384 288, 358 292 Z"
            fill="url(#pjHeartLight)"
          />

          {/* Split-Shading & Zona Iskemia */}
          <g clipPath="url(#pjHeartBodyClip)">
            <path
              d="M 475 260 C 530 375, 535 535, 445 745 L 700 745 L 700 260 Z"
              fill="url(#pjHeartDark)"
              opacity="0.58"
            />
            <path
              d="M 278 355 C 258 428, 272 518, 326 588 C 296 510, 292 428, 314 358 Z"
              fill="#FF9EB1"
              opacity="0.34"
            />
            <path
              d="M 378 552 C 435 536, 540 548, 614 602 C 594 686, 542 732, 496 728 C 415 708, 368 640, 378 552 Z"
              fill="#4338CA"
              opacity={0.18 + ischemiaProgress * 0.68}
            />
            <path
              d="M 420 595 C 468 585, 538 598, 585 636 C 566 692, 526 720, 488 716 C 438 702, 412 652, 420 595 Z"
              fill="#312E81"
              opacity={0.12 + ischemiaProgress * 0.62}
            />
          </g>

          {/* Cabang Arteri Koroner */}
          <path d="M 442 315 C 450 388, 472 448, 488 502" fill="none" stroke="#FFD166" strokeWidth="15" strokeLinecap="round" />
          <path d="M 442 315 C 450 388, 472 448, 488 502" fill="none" stroke="#FFF3B0" strokeWidth="5" strokeLinecap="round" />
          <path d="M 488 502 C 510 558, 532 618, 524 682" fill="none" stroke="#64748B" strokeWidth="12" strokeLinecap="round" strokeDasharray="12 10" />
          <path d="M 468 408 C 520 426, 566 466, 594 522" fill="none" stroke="#FF8FA3" strokeWidth="9" strokeLinecap="round" opacity="0.85" />
          <path d="M 442 322 C 384 356, 338 412, 318 492 C 310 534, 330 578, 372 618" fill="none" stroke="#FF8FA3" strokeWidth="9" strokeLinecap="round" opacity="0.85" />

          {o2Dots.map((d, idx) => (
            <g key={idx} opacity={d.op}>
              <circle cx={d.x} cy={d.y} r="9" fill="#4CC9F0" />
              <circle cx={d.x - 2} cy={d.y - 2} r="3" fill="#FFFFFF" />
            </g>
          ))}

          {/* Titik Sumbatan (Portal selam ke Act 3) */}
          <circle
            cx="488"
            cy="502"
            r={20 + alarmRing * 42}
            fill="none"
            stroke="#FFD166"
            strokeWidth="4.5"
            opacity={(1 - alarmRing) * (1 - tunnelDiveProgress)}
          />
          <circle cx="488" cy="502" r="22" fill="#FFD166" />
          <circle cx="488" cy="502" r="13" fill="#D9264B" />
        </g>

        <PaperFlag x={504} y={162} tx={725} ty={165} label="AORTA" color="#FF8FA3" opacity={calloutOp * (1 - tunnelDiveProgress)} />
        <PaperFlag x={458} y={386} tx={168} ty={325} label="ARTERI KORONER" color="#FFD166" opacity={calloutOp * (1 - tunnelDiveProgress)} />
        <PaperFlag x={505} y={502} tx={745} ty={485} label="TITIK SUMBATAN" color="#FFD166" opacity={calloutOp * (1 - tunnelDiveProgress)} />
        <PaperFlag x={488} y={665} tx={700} ty={740} label="KURANG OKSIGEN" color="#818CF8" opacity={calloutOp * (1 - tunnelDiveProgress)} />
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 3 & ACT 4: TEROWONGAN ARTERI KORONER 2.5D (PLAK PECAH & GUMPALAN DARAH)
// ---------------------------------------------------------------------------
const CoronaryTunnelPaperLayer: React.FC<{
  t: number;
  tunnelTime: number;
  ruptureTime: number;
  irisOpen: number;
  fps: number;
  opacity: number;
}> = ({ t, tunnelTime, ruptureTime, irisOpen, fps, opacity }) => {
  if (opacity <= 0.01 || irisOpen <= 0.01) return null;

  const isRuptured = ruptureTime >= 0;
  const crackProg = isRuptured
    ? spring({
        frame: Math.round(ruptureTime * fps),
        fps,
        config: { damping: 13, stiffness: 150 },
      })
    : 0;
  const clotGrow = isRuptured
    ? spring({
        frame: Math.max(0, Math.round((ruptureTime - 0.55) * fps)),
        fps,
        config: { damping: 14, stiffness: 82 },
      })
    : 0;

  const shakeEnv =
    isRuptured && ruptureTime < 0.5
      ? Math.pow(1 - ruptureTime / 0.5, 2) * 5.5
      : 0;
  const shakeX = Math.sin(t * 58) * shakeEnv;
  const shakeY = Math.cos(t * 49) * shakeEnv;

  const macroZoom = lerp(1.0, 1.13, clotGrow);
  const panX = Math.sin(tunnelTime * 0.55) * 12;
  const irisRadius = lerp(24, 720, irisOpen);

  const midRbcs = [
    { off: 0.04, baseY: 372, r: 44, spd: 0.24 },
    { off: 0.24, baseY: 448, r: 40, spd: 0.21 },
    { off: 0.46, baseY: 360, r: 46, spd: 0.26 },
    { off: 0.68, baseY: 428, r: 38, spd: 0.22 },
    { off: 0.86, baseY: 392, r: 42, spd: 0.25 },
  ];

  const fgRbcs = [
    { off: 0.15, baseY: 332, s: 1.25, spd: 0.34 },
    { off: 0.62, baseY: 505, s: 1.18, spd: 0.31 },
  ];

  const sparks = [
    { dx: -48, dy: -75 },
    { dx: -16, dy: -98 },
    { dx: 24, dy: -88 },
    { dx: 54, dy: -66 },
    { dx: -28, dy: -52 },
  ];

  const calloutPlaqueOp = clamp(irisOpen * 1.4 - 0.3, 0, 1) * (1 - clotGrow * 0.2);
  const calloutClotOp = clamp(clotGrow * 1.3 - 0.2, 0, 1);

  return (
    <svg
      viewBox="0 0 900 900"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        opacity,
      }}
    >
      <defs>
        <clipPath id="pjTunnelIris">
          <circle cx="450" cy="450" r={irisRadius} />
        </clipPath>
        <clipPath id="pjVesselInner">
          <rect x="0" y="295" width="900" height="310" />
        </clipPath>
        <linearGradient id="pjWallTop" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#9E1938" />
          <stop offset="65%" stopColor="#D9264B" />
          <stop offset="100%" stopColor="#FF758F" />
        </linearGradient>
        <linearGradient id="pjWallBot" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FF758F" />
          <stop offset="35%" stopColor="#D9264B" />
          <stop offset="100%" stopColor="#9E1938" />
        </linearGradient>
        <linearGradient id="pjLumenBg" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#5C0E22" />
          <stop offset="56%" stopColor="#3B0A1A" />
          <stop offset="100%" stopColor={clotGrow > 0.4 ? "#16142B" : "#4A0C20"} />
        </linearGradient>
        <linearGradient id="pjPlaquePaper" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFE066" />
          <stop offset="60%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <radialGradient id="pjClotPaper" cx="42%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#E11D48" />
          <stop offset="58%" stopColor="#881337" />
          <stop offset="100%" stopColor="#3B0718" />
        </radialGradient>
      </defs>

      <g clipPath="url(#pjTunnelIris)">
        <g
          transform={`translate(${450 + shakeX + panX * 0.4} ${450 + shakeY}) scale(${macroZoom}) translate(-450 -450)`}
        >
          <rect x="-40" y="140" width="980" height="620" fill="#13091C" />
          <rect x="-40" y="218" width="980" height="82" fill="url(#pjWallTop)" />
          <rect x="-40" y="274" width="980" height="22" fill="#FF9EB1" opacity="0.45" />
          <rect x="-40" y="295" width="980" height="310" fill="url(#pjLumenBg)" />
          <rect x="-40" y="600" width="980" height="82" fill="url(#pjWallBot)" />
          <rect x="-40" y="602" width="980" height="22" fill="#FF9EB1" opacity="0.45" />

          <g clipPath="url(#pjVesselInner)">
            {[330, 410, 490, 560].map((ly, i) => {
              const flowSpeed = lerp(220, 28, clotGrow);
              const lx = ((t * flowSpeed + i * 240) % 1080) - 160;
              return (
                <rect
                  key={i}
                  x={lx}
                  y={ly}
                  width="115"
                  height="6"
                  rx="3"
                  fill="rgba(255, 190, 205, 0.16)"
                />
              );
            })}

            {/* Plak Kolesterol Berlapis Kertas */}
            <path
              d="M 248 612 C 302 482, 422 452, 526 488 C 588 510, 636 558, 665 612 Z"
              fill="rgba(20, 5, 12, 0.45)"
              transform="translate(12 -8)"
            />
            <path
              d="M 248 612 C 302 482, 422 452, 526 488 C 588 510, 636 558, 665 612 Z"
              fill="url(#pjPlaquePaper)"
            />
            <path
              d="M 248 612 C 302 482, 422 452, 468 472 C 425 516, 408 564, 412 612 Z"
              fill="#FFF3B0"
              opacity="0.34"
            />
            <circle cx="366" cy="548" r="18" fill="#FEF08A" opacity="0.72" />
            <circle cx="436" cy="566" r="24" fill="#FDE047" opacity="0.65" />
            <circle cx="516" cy="552" r="17" fill="#FEF08A" opacity="0.7" />
            <circle cx="484" cy="516" r="12" fill="#FFFBEB" opacity="0.65" />

            {/* Selaput Fibrosa */}
            <path d="M 262 595 C 312 488, 396 462, 444 468" fill="none" stroke="#FFFBEB" strokeWidth="7" strokeLinecap="round" opacity={1 - crackProg * 0.35} />
            <path d="M 476 474 C 546 492, 608 538, 648 595" fill="none" stroke="#FFFBEB" strokeWidth="7" strokeLinecap="round" opacity={1 - crackProg * 0.35} />

            {/* Retakan Plak Pecah */}
            {crackProg > 0.02 && (
              <path
                d="M 456 462 L 474 498 L 454 532 L 480 572"
                fill="none"
                stroke="#4C0519"
                strokeWidth={3 + crackProg * 9}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={crackProg}
              />
            )}

            {crackProg > 0.05 &&
              sparks.map((sp, i) => {
                const burst = clamp(crackProg * 1.2, 0, 1);
                return (
                  <circle
                    key={i}
                    cx={462 + sp.dx * burst}
                    cy={466 + sp.dy * burst}
                    r={6.5 * (1 - clotGrow * 0.5)}
                    fill="#FFE066"
                    opacity={burst * (1 - clotGrow * 0.6)}
                  />
                );
              })}

            {/* Gumpalan Darah (Trombus) + Fibrin */}
            {clotGrow > 0.02 && (
              <g
                transform={`translate(495 452) scale(${clotGrow}) translate(-495 -452)`}
                opacity={clotGrow}
              >
                <path
                  d="M 382 470 C 386 364, 448 294, 534 295 C 602 296, 646 370, 622 486 C 588 524, 466 518, 382 470 Z"
                  fill="rgba(12, 3, 10, 0.52)"
                  transform="translate(14 8)"
                />
                <path
                  d="M 382 470 C 386 364, 448 294, 534 295 C 602 296, 646 370, 622 486 C 588 524, 466 518, 382 470 Z"
                  fill="url(#pjClotPaper)"
                />
                <path
                  d="M 412 442 C 418 368, 462 322, 520 322 C 482 358, 468 416, 476 472 Z"
                  fill="#FB7185"
                  opacity="0.28"
                />
                <path
                  d="M 408 422 L 592 346 M 426 342 L 598 448 M 488 310 L 528 492 M 418 468 L 574 318"
                  stroke="#FFE4E6"
                  strokeWidth="5"
                  strokeLinecap="round"
                  opacity="0.78"
                />
                {[
                  [456, 376, 11],
                  [538, 356, 10],
                  [562, 434, 12],
                  [474, 456, 10],
                  [512, 404, 9],
                ].map(([px, py, pr], i) => (
                  <circle key={i} cx={px} cy={py} r={pr} fill="#FFE066" />
                ))}
              </g>
            )}

            {/* Sel Darah Merah Lapis Tengah */}
            {midRbcs.map((r, i) => {
              const freeX = ((r.off + t * r.spd) % 1.22 - 0.11) * 960;
              const squeezeLift =
                freeX > 220 && freeX < 660
                  ? Math.sin(((freeX - 220) / 440) * Math.PI) * 92
                  : 0;
              const freeY = Math.max(334, r.baseY - squeezeLift) + Math.sin(t * 2.8 + i) * 8;

              const blockedX = 115 + i * 52 + Math.sin(t * 4.5 + i * 1.3) * 8;
              const blockedY = 352 + (i % 3) * 68 + Math.cos(t * 3.2 + i) * 7;

              const rx = lerp(freeX, blockedX, clotGrow);
              const ry = lerp(freeY, blockedY, clotGrow);
              const rot = Math.sin(t * 2.4 + i) * 18;

              return (
                <g key={i} transform={`translate(${rx} ${ry}) rotate(${rot})`}>
                  <ellipse cx="4" cy="6" rx={r.r} ry={r.r * 0.58} fill="rgba(15, 4, 10, 0.38)" />
                  <ellipse cx="0" cy="0" rx={r.r} ry={r.r * 0.58} fill="#FF4D6D" />
                  <ellipse cx="-6" cy="-4" rx={r.r * 0.65} ry={r.r * 0.34} fill="#FF8FA3" opacity="0.4" />
                  <ellipse cx="0" cy="0" rx={r.r * 0.48} ry={r.r * 0.24} fill="#9E1938" opacity="0.72" />
                </g>
              );
            })}

            {/* Panah tekanan darah sebelum plak pecah */}
            {!isRuptured && (
              <g opacity={0.75 + Math.sin(t * 6) * 0.25}>
                {[388, 456, 524].map((ax, idx) => (
                  <g key={idx} transform={`translate(${ax} ${418 + Math.sin(t * 5 + idx) * 6})`}>
                    <line x1="0" y1="-22" x2="0" y2="8" stroke="#FFD166" strokeWidth="5" strokeLinecap="round" />
                    <polygon points="0,18 -10,4 10,4" fill="#FFD166" />
                  </g>
                ))}
              </g>
            )}

            {/* Lencana 0% ALIRAN */}
            {clotGrow > 0.35 && (
              <g
                transform={`translate(755 445) scale(${clamp((clotGrow - 0.35) / 0.65, 0, 1)})`}
              >
                <circle cx="0" cy="0" r="64" fill="#0F172A" stroke="#FF4D6D" strokeWidth="5" />
                <text
                  x="0"
                  y="4"
                  fill="#FF4D6D"
                  fontSize="36"
                  fontWeight="900"
                  textAnchor="middle"
                  fontFamily="Segoe UI, Inter, system-ui, sans-serif"
                >
                  0%
                </text>
                <text
                  x="0"
                  y="30"
                  fill="#FECDD3"
                  fontSize="16"
                  fontWeight="800"
                  textAnchor="middle"
                  fontFamily="Segoe UI, Inter, system-ui, sans-serif"
                >
                  ALIRAN
                </text>
              </g>
            )}

            {/* Sel Darah Merah Lapis Depan (1.45x Parallax) */}
            {fgRbcs.map((r, i) => {
              const fx = ((r.off + t * r.spd * (1 - clotGrow * 0.75)) % 1.3 - 0.15) * 980;
              const fy = r.baseY + Math.cos(t * 2.0 + i) * 14;
              return (
                <g
                  key={i}
                  transform={`translate(${fx} ${fy}) scale(${r.s}) rotate(${Math.sin(t * 1.6 + i) * 14})`}
                  opacity={0.32 * (1 - clotGrow * 0.7)}
                >
                  <ellipse cx="0" cy="0" rx="54" ry="30" fill="#FF758F" />
                  <ellipse cx="0" cy="0" rx="24" ry="12" fill="#B81D40" />
                </g>
              );
            })}
          </g>

          <PaperFlag x={420} y={548} tx={225} ty={730} label="PLAK KOLESTEROL" color="#FFD166" opacity={calloutPlaqueOp} />
          <PaperFlag x={458} y={465} tx={220} ty={165} label={isRuptured ? "PLAK PECAH!" : "SELAPUT TIPIS"} color={isRuptured ? "#FB923C" : "#FFE066"} opacity={calloutPlaqueOp} />
          <PaperFlag x={545} y={340} tx={665} ty={165} label="GUMPALAN DARAH" color="#FF4D6D" opacity={calloutClotOp} />
          <PaperFlag x={755} y={508} tx={670} ty={730} label="TERSUMBAT TOTAL" color="#FF8FA3" opacity={calloutClotOp} />
        </g>
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 5: PETA SARAF JANTUNG BAWAH KE ULU HATI (REFERRED PAIN 2.5D)
// ---------------------------------------------------------------------------
const NervePathwayPaperLayer: React.FC<{
  t: number;
  actProgress: number;
  opacity: number;
}> = ({ t, actProgress, opacity }) => {
  if (opacity <= 0.01) return null;

  const craneScale = lerp(1.16, 1.0, smootherstep(clamp(actProgress * 1.4, 0, 1)));
  const craneY = lerp(-42, 12, smootherstep(clamp(actProgress * 1.5, 0, 1)));
  const pulse = (t * 1.1) % 1;
  const calloutOp = smootherstep(clamp(actProgress * 3.5, 0, 1));

  const impulsesUp = [0, 1, 2].map((i) => {
    const p = (t * 0.82 + i * 0.33) % 1;
    if (p < 0.44) {
      const k = p / 0.44;
      return { x: lerp(488, 316, k), y: lerp(446, 405, k) };
    }
    const k = (p - 0.44) / 0.56;
    return { x: 316, y: lerp(405, 118, k) };
  });

  const impulsesDown = [0, 1].map((i) => {
    const p = (t * 0.82 + i * 0.5) % 1;
    return { x: lerp(316, 482, p), y: lerp(405, 594, p) };
  });

  return (
    <svg
      viewBox="0 0 900 900"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        opacity,
      }}
    >
      <defs>
        <linearGradient id="pjNerveTorso" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1A2546" />
          <stop offset="100%" stopColor="#0E152C" />
        </linearGradient>
      </defs>

      <g
        transform={`translate(450 ${450 + craneY}) scale(${craneScale}) translate(-450 -450)`}
      >
        <path
          d="M 374 108 L 374 176 C 272 198, 206 254, 194 352 L 184 776 L 716 776 L 706 352 C 694 254, 628 198, 526 176 L 526 108 Z"
          fill="url(#pjNerveTorso)"
        />
        <path
          d="M 374 108 L 374 176 C 272 198, 206 254, 194 352 L 184 776 L 450 776 L 450 108 Z"
          fill="#24325D"
          opacity="0.45"
        />

        <rect x="308" y="128" width="16" height="512" rx="8" fill="#1D4ED8" opacity="0.55" />
        <line x1="316" y1="128" x2="316" y2="632" stroke="#4CC9F0" strokeWidth="4" strokeDasharray="10 10" />
        <polygon points="316,96 298,132 334,132" fill="#FFD166" />

        <path d="M 226 492 Q 450 448, 674 492" fill="none" stroke="#475569" strokeWidth="6" strokeDasharray="12 8" />

        {/* Jantung */}
        <path
          d="M 442 272 C 394 276, 376 328, 392 384 C 408 436, 464 468, 528 472 C 572 470, 598 424, 592 368 C 584 308, 532 264, 484 282 C 466 270, 454 272, 442 272 Z"
          fill="#C81E4A"
        />
        <ellipse cx="492" cy="444" rx="58" ry="24" fill="#FFD166" opacity={0.55 + Math.sin(t * 7) * 0.35} />

        {/* Lambung & Ulu Hati */}
        <path
          d="M 462 486 L 462 536 C 424 542, 398 582, 408 634 C 418 696, 488 728, 558 708 C 606 694, 630 648, 652 634 L 652 598 C 612 602, 582 632, 542 630 C 504 628, 494 590, 500 546 L 500 486 Z"
          fill="#9D174D"
        />
        <path
          d="M 462 486 L 462 536 C 424 542, 398 582, 408 634 C 418 696, 488 728, 520 718 C 482 692, 468 648, 474 592 Z"
          fill="#F472B6"
          opacity="0.28"
        />

        <circle cx="482" cy="594" r={24 + pulse * 74} fill="none" stroke="#FF4D6D" strokeWidth="6" opacity={1 - pulse} />
        <circle cx="482" cy="594" r="32" fill="#FF4D6D" opacity="0.55" />

        <path d="M 488 446 Q 402 428, 316 405" fill="none" stroke="#FFD166" strokeWidth="8" strokeLinecap="round" />
        <path d="M 482 594 Q 394 516, 316 405" fill="none" stroke="#FF4D6D" strokeWidth="8" strokeLinecap="round" strokeDasharray="11 9" />

        <circle cx="316" cy="405" r={18 + Math.sin(t * 6.5) * 4} fill="#FFD166" />
        <circle cx="316" cy="405" r="8" fill="#090D1E" />

        {impulsesUp.map((pt, i) => (
          <circle key={`up${i}`} cx={pt.x} cy={pt.y} r="10" fill="#FFF3B0" stroke="#F59E0B" strokeWidth="3" />
        ))}
        {impulsesDown.map((pt, i) => (
          <circle key={`dn${i}`} cx={pt.x} cy={pt.y} r="10" fill="#FF4D6D" stroke="#FFE4E6" strokeWidth="3" />
        ))}

        <PaperFlag x={316} y={138} tx={168} ty={145} label="SINYAL KE OTAK" color="#4CC9F0" opacity={calloutOp} />
        <PaperFlag x={526} y={420} tx={725} ty={335} label="JANTUNG BAWAH" color="#FFD166" opacity={calloutOp} />
        <PaperFlag x={316} y={405} tx={148} ty={415} label="JALUR SARAF SAMA" color="#FFD166" opacity={calloutOp} />
        <PaperFlag x={482} y={594} tx={722} ty={625} label="NYERI ULU HATI" color="#FF4D6D" opacity={calloutOp} />
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// ACT 6: PENUTUP HANGAT & PERISAI KESEHATAN (BAGIKAN KE KELUARGA)
// ---------------------------------------------------------------------------
const HeartFinalePaperLayer: React.FC<{
  t: number;
  actProgress: number;
  fps: number;
  opacity: number;
}> = ({ t, actProgress, fps, opacity }) => {
  if (opacity <= 0.01) return null;

  const beat = getHeartbeatScale(t, 0.85);
  const enter = smootherstep(clamp(actProgress * 2.2, 0, 1));
  const items = [
    "Kenali nyeri ulu hati & keringat dingin",
    "Jangan tunda dengan kerokan saja",
    "Segera cari pertolongan medis / IGD",
  ];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          marginTop: 430,
          width: 420,
          height: 420,
          transform: `scale(${lerp(0.84, 1.0, enter)})`,
        }}
      >
        <svg viewBox="0 0 500 500" style={{ width: "100%", height: "100%" }}>
          <circle cx="250" cy="250" r="205" fill="rgba(6, 214, 160, 0.14)" />
          <circle cx="250" cy="250" r="158" fill="rgba(6, 214, 160, 0.18)" />
          <path
            d="M 250 56 L 396 112 L 396 242 C 396 346, 334 414, 250 452 C 166 414, 104 346, 104 242 L 104 112 Z"
            fill="rgba(4, 10, 20, 0.45)"
            transform="translate(10 12)"
          />
          <path
            d="M 250 56 L 396 112 L 396 242 C 396 346, 334 414, 250 452 C 166 414, 104 346, 104 242 L 104 112 Z"
            fill="#059669"
          />
          <path
            d="M 250 56 L 250 452 C 166 414, 104 346, 104 242 L 104 112 Z"
            fill="#10B981"
          />
          <g transform={`translate(250 245) scale(${beat}) translate(-250 -245)`}>
            <path
              d="M 250 326 C 188 282, 154 242, 154 202 C 154 166, 182 142, 212 142 C 232 142, 244 152, 250 166 C 256 152, 268 142, 288 142 C 318 142, 346 166, 346 202 C 346 242, 312 282, 250 326 Z"
              fill="#FFF1F2"
            />
            <path
              d="M 250 326 C 188 282, 154 242, 154 202 C 154 166, 182 142, 212 142 C 232 142, 244 152, 250 166 Z"
              fill="#FF4D6D"
            />
            <path
              d="M 250 326 C 312 282, 346 242, 346 202 C 346 166, 318 142, 288 142 C 268 142, 256 152, 250 166 Z"
              fill="#E11D48"
            />
          </g>
        </svg>
      </div>

      {/* 3 Poin Aksi Keluarga terpusat rapi di atas karakter & subtitle */}
      <div
        style={{
          marginTop: 18,
          width: 840,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {items.map((txt, idx) => {
          const itemSp = spring({
            frame: Math.max(0, Math.round(actProgress * 4.5 * fps) - idx * 9),
            fps,
            config: { damping: 14, stiffness: 170 },
          });
          return (
            <div
              key={idx}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: "16px 24px",
                borderRadius: 18,
                background: "rgba(7, 24, 30, 0.94)",
                border: "2px solid #06D6A0",
                transform: `translateX(${lerp(42, 0, itemSp)}px)`,
                opacity: itemSp,
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: "#06D6A0",
                  color: "#05181C",
                  fontSize: 20,
                  fontWeight: 900,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {idx + 1}
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: "#FFFFFF", lineHeight: 1.2 }}>
                {txt}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// KOMPONEN UTAMA: DUNIA KAMERA 2.5D MENGALIR PENUH (0 HARD CUT)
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

  // Transisi kamera sinematik 1.8 - 2.0 detik antar-babak
  const dive12 = smootherstep((nowSec - (cues.t1 - 1.0)) / 1.9);
  const dive23 = smootherstep((nowSec - (cues.t2 - 0.85)) / 1.85);
  const pull45 = smootherstep((nowSec - (cues.t4 - 0.95)) / 1.9);
  const fade56 = smootherstep((nowSec - (cues.t5 - 0.75)) / 1.6);

  const act1Opacity = 1 - dive12;
  const act2Opacity = dive12 * (1 - clamp((dive23 - 0.35) / 0.65, 0, 1));
  const tunnelIris = dive23 * (1 - pull45);
  const tunnelOpacity = dive23 * (1 - pull45);
  const act5Opacity = pull45 * (1 - fade56);
  const act6Opacity = fade56;

  // Evolusi warna latar mengalir lembut (tanpa kedipan)
  const cAlert: [number, number, number] = [38, 13, 30];
  const cHeart: [number, number, number] = [44, 12, 24];
  const cPlaque: [number, number, number] = [40, 24, 12];
  const cClot: [number, number, number] = [46, 10, 22];
  const cNerve: [number, number, number] = [14, 24, 52];
  const cHope: [number, number, number] = [8, 38, 34];

  const ruptBlend = smootherstep((nowSec - cues.t3) / 1.2);
  let bgTopColor = mixRgb(cAlert, cHeart, dive12);
  if (nowSec >= cues.t2 - 1.0) {
    bgTopColor = mixRgb(cHeart, cPlaque, dive23);
  }
  if (nowSec >= cues.t3) {
    bgTopColor = mixRgb(cPlaque, cClot, ruptBlend);
  }
  if (nowSec >= cues.t4 - 1.0) {
    bgTopColor = mixRgb(cClot, cNerve, pull45);
  }
  if (nowSec >= cues.t5 - 0.8) {
    bgTopColor = mixRgb(cNerve, cHope, fade56);
  }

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
      accent: "#FF4D6D",
      tags: ["NYERI ULU HATI", "KERINGAT DINGIN"],
      start: cues.t0,
      charShow: true,
      pose: 2,
    },
    {
      step: 1,
      badge: "PROSES KORONER",
      headline: "ALIRAN DARAH TERHENTI",
      accent: "#FFD166",
      tags: ["ARTERI KORONER", "OTOT KURANG O2"],
      start: cues.t1,
      charShow: false,
      pose: 4,
    },
    {
      step: 2,
      badge: "PENYEBAB UTAMA",
      headline: "PLAK KOLESTEROL MENUMPUK",
      accent: "#F59E0B",
      tags: ["DINDING MENYEMPIT", "SELAPUT RAPUH"],
      start: cues.t2,
      charShow: false,
      pose: 8,
    },
    {
      step: 3,
      badge: "MOMEN KRITIS",
      headline: "PLAK PECAH & MENYUMBAT",
      accent: "#FF4D6D",
      tags: ["GUMPALAN DARAH", "0% OKSIGEN"],
      start: cues.t3,
      charShow: false,
      pose: 2,
    },
    {
      step: 4,
      badge: "JEBAKAN SARAF",
      headline: "MIRIP ASAM LAMBUNG",
      accent: "#4CC9F0",
      tags: ["JANTUNG BAWAH", "JALUR SARAF SAMA"],
      start: cues.t4,
      charShow: true,
      pose: 4,
    },
    {
      step: 4,
      badge: "EDUKASI KELUARGA",
      headline: "JANGAN TERLAMBAT BERTINDAK",
      accent: "#06D6A0",
      tags: ["BAGIKAN INFO INI", "SELAMATKAN NYAWA"],
      start: cues.t5,
      charShow: true,
      pose: 9,
    },
  ];

  const meta = actHeaders[activeAct];
  const actLocalSec = Math.max(0, nowSec - meta.start);
  const actLocalFrame = Math.round(actLocalSec * fps);

  const hudSpring = spring({
    frame: actLocalFrame,
    fps,
    config: { damping: 14, stiffness: 185 },
  });
  const tag1Sp = spring({
    frame: Math.max(0, actLocalFrame - Math.round(0.35 * fps)),
    fps,
    config: { damping: 13, stiffness: 200 },
  });
  const tag2Sp = spring({
    frame: Math.max(0, actLocalFrame - Math.round(1.35 * fps)),
    fps,
    config: { damping: 13, stiffness: 200 },
  });

  const charSpring = spring({
    frame: actLocalFrame,
    fps,
    config: { damping: 15, stiffness: 150 },
  });
  const charBobY = Math.sin(nowSec * 3.4) * 5;
  const charTilt = Math.sin(nowSec * 2.0) * 1.3;

  const activeCaption = captions.find(
    (c) => nowSec >= c.start - 0.05 && nowSec <= c.end + 0.12
  );
  const capLocalFrame = activeCaption
    ? Math.max(0, frame - Math.floor(activeCaption.start * fps))
    : 0;
  const capSpring = spring({
    frame: capLocalFrame,
    fps,
    config: { damping: 14, stiffness: 215 },
  });

  const farParallaxY = Math.sin(nowSec * 0.45) * 14;
  const farParallaxX = (totalProgress - 0.5) * -90;

  const sfxMoments = [
    { at: 0, file: "sfx/sfx_boom.wav", vol: 0.30 },
    { at: Math.max(0.2, cues.t1 - 0.5), file: "sfx/sfx_whoosh.wav", vol: 0.28 },
    { at: Math.max(0.4, cues.t2 - 0.4), file: "sfx/sfx_whoosh.wav", vol: 0.28 },
    { at: Math.max(0.6, cues.t3), file: "sfx/sfx_warning.wav", vol: 0.32 },
    { at: Math.max(0.8, cues.t4 - 0.4), file: "sfx/sfx_whoosh.wav", vol: 0.26 },
    { at: Math.max(1.0, cues.t5), file: "sfx/sfx_ding.wav", vol: 0.30 },
  ];

  const dotPct = totalProgress * 100;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#090D1E",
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

      {/* LAPISAN 0: LATAR ATMOSFER & BENTUK KERTAS PARALAKS 0.3x */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 44%, ${bgTopColor} 0%, #0C1226 58%, #060916 100%)`,
        }}
      />
      <svg
        viewBox="0 0 1080 1920"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          opacity: 0.42,
          pointerEvents: "none",
        }}
      >
        <g transform={`translate(${farParallaxX} ${farParallaxY})`}>
          <circle cx="190" cy="460" r="240" fill="rgba(255,255,255,0.025)" />
          <circle cx="920" cy="760" r="310" fill="rgba(255,255,255,0.025)" />
          <circle cx="540" cy="1360" r="390" fill="rgba(255,255,255,0.02)" />
        </g>
      </svg>

      {/* LAPISAN 1: PANGGUNG DUNIA 2.5D TERPADU 900x900 (y: 435..1335, 0% OVERLAP) */}
      <div
        style={{
          position: "absolute",
          top: 435,
          left: 90,
          width: 900,
          height: 900,
          pointerEvents: "none",
        }}
      >
        <TorsoPaperCutLayer
          t={nowSec}
          diveProgress={dive12}
          opacity={act1Opacity}
          calloutOp={smootherstep(clamp(nowSec / 1.1, 0, 1))}
        />
        <MacroHeartPaperLayer
          t={nowSec}
          enterProgress={dive12}
          tunnelDiveProgress={dive23}
          ischemiaProgress={smootherstep(
            clamp((nowSec - cues.t1) / Math.max(2.5, cues.t2 - cues.t1), 0, 1)
          )}
          opacity={act2Opacity}
          calloutOp={smootherstep(clamp((nowSec - cues.t1) / 1.0, 0, 1))}
        />
        <CoronaryTunnelPaperLayer
          t={nowSec}
          tunnelTime={Math.max(0, nowSec - cues.t2)}
          ruptureTime={nowSec - cues.t3}
          irisOpen={tunnelIris}
          fps={fps}
          opacity={tunnelOpacity}
        />
        <NervePathwayPaperLayer
          t={nowSec}
          actProgress={clamp(
            (nowSec - cues.t4) / Math.max(2.0, cues.t5 - cues.t4),
            0,
            1
          )}
          opacity={act5Opacity}
        />
      </div>

      {/* ACT 6 FINALE */}
      <HeartFinalePaperLayer
        t={nowSec}
        actProgress={clamp(
          (nowSec - cues.t5) / Math.max(2.0, cues.tEnd - cues.t5),
          0,
          1
        )}
        fps={fps}
        opacity={act6Opacity}
      />

      {/* BILAH PROGRES KONTEKSTUAL ATAS */}
      <div
        style={{
          position: "absolute",
          top: 50,
          left: 44,
          right: 44,
          padding: "18px 24px 20px 24px",
          borderRadius: 24,
          background: "rgba(9, 14, 30, 0.94)",
          border: "1.5px solid rgba(255,255,255,0.16)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 14,
          }}
        >
          <span
            style={{
              fontSize: 20,
              fontWeight: 900,
              letterSpacing: 1.8,
              color: meta.accent,
            }}
          >
            ● {series}
          </span>
          <span
            style={{
              fontSize: 19,
              fontWeight: 700,
              color: "#CBD5E1",
              letterSpacing: 1.2,
            }}
          >
            SERANGAN JANTUNG
          </span>
        </div>

        <div style={{ position: "relative", height: 22, display: "flex", alignItems: "center" }}>
          <div
            style={{
              width: "100%",
              height: 5,
              borderRadius: 99,
              background: "rgba(255,255,255,0.18)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${dotPct}%`,
                height: "100%",
                background: `linear-gradient(90deg, #FF4D6D, ${meta.accent}, #FFD166)`,
              }}
            />
          </div>
          <div
            style={{
              position: "absolute",
              left: `${dotPct}%`,
              transform: "translateX(-50%)",
              width: 20,
              height: 20,
              borderRadius: "50%",
              background: "#FFD166",
              border: "3px solid #090D1E",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: 8,
          }}
        >
          {steps.map((label, idx) => {
            const isActive = idx === meta.step;
            const isPassed = idx < meta.step;
            return (
              <span
                key={idx}
                style={{
                  fontSize: 18,
                  fontWeight: isActive ? 900 : 600,
                  color: isActive ? "#FFD166" : isPassed ? "#E2E8F0" : "#64748B",
                  letterSpacing: 0.8,
                }}
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>

      {/* HEADLINE & MICRO-TAGS PER BABAK */}
      <div
        style={{
          position: "absolute",
          top: 212,
          left: 44,
          right: 44,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          transform: `translateY(${lerp(-18, 0, hudSpring)}px)`,
          opacity: hudSpring,
        }}
      >
        <div
          style={{
            padding: "7px 22px",
            borderRadius: 999,
            background: meta.accent,
            color: "#090D1E",
            fontSize: 21,
            fontWeight: 900,
            letterSpacing: 1.6,
            marginBottom: 12,
          }}
        >
          {meta.badge}
        </div>
        <div
          style={{
            fontSize: 48,
            fontWeight: 900,
            textAlign: "center",
            lineHeight: 1.12,
            color: "#FFFFFF",
            textShadow: "0 3px 10px rgba(0,0,0,0.75)",
          }}
        >
          {meta.headline}
        </div>

        <div style={{ display: "flex", gap: 14, marginTop: 14 }}>
          <div
            style={{
              padding: "7px 18px",
              borderRadius: 999,
              background: "rgba(9, 14, 30, 0.94)",
              border: `2px solid ${meta.accent}`,
              color: "#FFFFFF",
              fontSize: 20,
              fontWeight: 900,
              transform: `scale(${tag1Sp})`,
              opacity: tag1Sp,
            }}
          >
            ⚡ {meta.tags[0]}
          </div>
          <div
            style={{
              padding: "7px 18px",
              borderRadius: 999,
              background: meta.accent,
              color: "#090D1E",
              fontSize: 20,
              fontWeight: 900,
              transform: `scale(${tag2Sp})`,
              opacity: tag2Sp,
            }}
          >
            ★ {meta.tags[1]}
          </div>
        </div>
      </div>

      {/* KARAKTER @bekti_2d PNG TRANSPARAN MURNI */}
      {meta.charShow && (
        <div
          style={{
            position: "absolute",
            bottom: 290,
            left: 22,
            transform: `translateX(${lerp(-95, 0, charSpring)}px) translateY(${charBobY}px) rotate(${charTilt}deg)`,
            opacity: charSpring,
            pointerEvents: "none",
          }}
        >
          <Img
            src={staticFile(`poses/${meta.pose}.png`)}
            style={{
              height: 295,
              objectFit: "contain",
            }}
          />
        </div>
      )}

      {/* SUBTITLE KARAOKE CEPAT WHISPER AI */}
      {activeCaption && (
        <div
          style={{
            position: "absolute",
            bottom: 112,
            left: 44,
            right: 44,
            display: "flex",
            justifyContent: "center",
            transform: `scale(${lerp(0.93, 1, capSpring)})`,
          }}
        >
          <div
            style={{
              padding: "20px 30px",
              borderRadius: 24,
              background: "rgba(7, 11, 24, 0.94)",
              border: "1.5px solid rgba(255,255,255,0.18)",
              maxWidth: 960,
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 44,
                fontWeight: 900,
                lineHeight: 1.3,
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: "8px 20px",
              }}
            >
              {activeCaption.words.map((w, idx) => {
                const isSpeaking = nowSec >= w.start - 0.04 && nowSec <= w.end + 0.06;
                const isSpoken = nowSec > w.end + 0.06;
                return (
                  <span
                    key={idx}
                    style={{
                      color: isSpeaking
                        ? "#FFD166"
                        : isSpoken
                        ? "#FFFFFF"
                        : "#CBD5E1",
                      transform: isSpeaking ? "scale(1.07)" : "scale(1.0)",
                      display: "inline-block",
                    }}
                  >
                    {w.word}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
