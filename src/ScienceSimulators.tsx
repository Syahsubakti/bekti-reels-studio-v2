import React from "react";
import { interpolate, spring } from "remotion";

export interface SimulatorProps {
  simulator: string;
  localFrame: number;
  fps: number;
  durationFrames: number;
  accent: { main: string; soft: string; glow: string };
}

const CalloutPill: React.FC<{
  x: number;
  y: number;
  tx: number;
  ty: number;
  label: string;
  color: string;
  opacity?: number;
  align?: "left" | "right" | "center";
}> = ({ x, y, tx, ty, label, color, opacity = 1, align = "center" }) => {
  const width = Math.max(96, label.length * 12 + 28);
  const bx =
    align === "left" ? tx : align === "right" ? tx - width : tx - width / 2;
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
      <circle cx={x} cy={y} r={6} fill={color} stroke="#030712" strokeWidth={2.5} />
      <rect
        x={bx}
        y={ty - 19}
        width={width}
        height={38}
        rx={12}
        fill="rgba(5, 11, 22, 0.94)"
        stroke={color}
        strokeWidth={2.5}
      />
      <text
        x={bx + width / 2}
        y={ty + 7}
        fill="#FFFFFF"
        fontSize={19}
        fontWeight={800}
        textAnchor="middle"
        fontFamily="Segoe UI, Inter, system-ui, sans-serif"
      >
        {label}
      </text>
    </g>
  );
};

// 1. HATI + KANTUNG EMPEDU + EMULSIFIKASI LEMAK & ENZIM LIPASE
const GallbladderBileSim: React.FC<SimulatorProps> = ({
  localFrame,
  fps,
  durationFrames,
}) => {
  const t = localFrame / Math.max(1, fps);
  const p = Math.min(1, localFrame / Math.max(1, durationFrames));
  const squeeze = 1.0 - Math.pow(Math.sin(t * 2.8), 2) * 0.08;
  const splitProgress = spring({
    frame: Math.max(0, localFrame - Math.round(fps * 0.9)),
    fps,
    config: { damping: 14, stiffness: 80 },
  });
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], {
    extrapolateRight: "clamp",
  });

  const bileDrops = [0, 1, 2, 3, 4].map((i) => {
    const prog = (t * 0.85 + i * 0.2) % 1;
    const x = prog < 0.35 ? 360 + prog * 240 : 444;
    const y = prog < 0.35 ? 300 + prog * 170 : 359 + (prog - 0.35) * 280;
    return { x, y, op: prog > 0.92 ? 0 : 0.95 };
  });

  const micelles = [
    { dx: -115, dy: -45, r: 24 },
    { dx: 112, dy: -38, r: 22 },
    { dx: -130, dy: 42, r: 20 },
    { dx: 128, dy: 48, r: 23 },
    { dx: -48, dy: -82, r: 19 },
    { dx: 52, dy: -78, r: 21 },
    { dx: 0, dy: 82, r: 20 },
  ];

  const enzAngle = t * 1.4;

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simLiverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D65A56" />
          <stop offset="65%" stopColor="#9E3538" />
          <stop offset="100%" stopColor="#6D2025" />
        </linearGradient>
        <radialGradient id="simGallGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="45%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#065F46" />
        </radialGradient>
        <radialGradient id="simFatGrad" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="55%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#B45309" />
        </radialGradient>
      </defs>

      <circle cx="400" cy="410" r="315" fill="rgba(16, 185, 129, 0.10)" />
      <circle
        cx="400"
        cy="410"
        r="275"
        fill="none"
        stroke="rgba(110, 231, 183, 0.25)"
        strokeWidth="3"
        strokeDasharray="12 12"
      />

      <rect
        x="155"
        y="468"
        width="490"
        height="228"
        rx="48"
        fill="rgba(22, 46, 58, 0.72)"
        stroke="#38BDF8"
        strokeWidth="4"
      />

      <path d="M 412 225 C 425 268, 444 300, 444 352" fill="none" stroke="#047857" strokeWidth="26" strokeLinecap="round" />
      <path d="M 412 225 C 425 268, 444 300, 444 352" fill="none" stroke="#34D399" strokeWidth="12" strokeLinecap="round" />
      <path d="M 342 292 C 392 278, 444 295, 444 352 L 444 505" fill="none" stroke="#047857" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 342 292 C 392 278, 444 295, 444 352 L 444 505" fill="none" stroke="#6EE7B7" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />

      <path
        d="M 135 232 C 142 135, 295 108, 435 135 C 535 154, 608 196, 588 238 C 568 272, 465 256, 385 265 C 318 272, 240 314, 175 298 C 142 290, 130 264, 135 232 Z"
        fill="url(#simLiverGrad)"
        stroke="#FCA5A5"
        strokeWidth="5"
      />
      <path d="M 365 128 C 360 175, 365 222, 378 264" fill="none" stroke="rgba(254, 202, 202, 0.55)" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="245" cy="182" rx="72" ry="24" fill="rgba(255,255,255,0.16)" transform="rotate(-12 245 182)" />

      <g transform={`translate(302 342) scale(${squeeze} ${1 / Math.sqrt(squeeze)}) translate(-302 -342)`}>
        <path
          d="M 346 280 C 368 278, 382 298, 376 328 C 366 372, 326 420, 278 418 C 238 416, 224 382, 240 348 C 258 310, 310 284, 346 280 Z"
          fill="url(#simGallGrad)"
          stroke="#A7F3D0"
          strokeWidth="5"
        />
        <ellipse cx="278" cy="355" rx="28" ry="13" fill="rgba(255,255,255,0.28)" transform="rotate(-36 278 355)" />
      </g>

      {bileDrops.map((d, idx) => (
        <circle key={idx} cx={d.x} cy={d.y} r={10} fill="#34D399" stroke="#D1FAE5" strokeWidth="3" opacity={d.op} />
      ))}

      <circle cx="400" cy="582" r={interpolate(splitProgress, [0, 1], [68, 34])} fill="url(#simFatGrad)" stroke="#FEF9C3" strokeWidth="4" />

      {micelles.map((m, idx) => {
        const mx = 400 + m.dx * splitProgress + Math.sin(t * 2.5 + idx) * 6;
        const my = 582 + m.dy * splitProgress + Math.cos(t * 2.2 + idx) * 6;
        return (
          <g key={idx} opacity={interpolate(splitProgress, [0, 0.3], [0, 1])}>
            <circle cx={mx} cy={my} r={m.r + 5} fill="none" stroke="#34D399" strokeWidth="4" strokeDasharray="6 5" />
            <circle cx={mx} cy={my} r={m.r} fill="url(#simFatGrad)" />
          </g>
        );
      })}

      {[0, Math.PI].map((offset, idx) => {
        const ex = 400 + Math.cos(enzAngle + offset) * (155 - p * 35);
        const ey = 582 + Math.sin(enzAngle + offset) * 58;
        const mouth = Math.abs(Math.sin(t * 7 + idx)) * 22 + 8;
        return (
          <g key={idx} transform={`translate(${ex} ${ey})`}>
            <path d={`M 0 0 L 24 ${-mouth} A 26 26 0 1 0 24 ${mouth} Z`} fill="#38BDF8" stroke="#E0F2FE" strokeWidth="3" />
          </g>
        );
      })}

      <CalloutPill x={225} y={195} tx={118} ty={130} label="HATI" color="#FCA5A5" opacity={calloutOp} />
      <CalloutPill x={270} y={365} tx={120} ty={385} label="EMPEDU" color="#34D399" opacity={calloutOp} />
      <CalloutPill x={448} y={385} tx={645} ty={360} label="SALURAN" color="#6EE7B7" opacity={calloutOp} />
      <CalloutPill x={508} y={565} tx={680} ty={515} label="LEMAK" color="#FACC15" opacity={calloutOp} />
      <CalloutPill x={545} y={640} tx={675} ty={665} label="ENZIM" color="#38BDF8" opacity={calloutOp} />
    </svg>
  );
};

// 2. LAMBUNG ANATOMIS J-SHAPE + GELOMBANG PANAS 37°C
const StomachThermalSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const t = localFrame / Math.max(1, fps);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });
  const heatPulse = (t * 0.9) % 1;

  const drops = [0, 1, 2, 3, 4, 5].map((i) => {
    const prog = (t * 0.65 + i / 6) % 1;
    let x = 322 + Math.sin(prog * 14 + i) * 14;
    let y = 95 + prog * 365;
    if (prog > 0.45) {
      x = 322 - Math.sin((prog - 0.45) * 4) * 55 + (prog - 0.45) * 195;
      y = 290 + Math.sin((prog - 0.45) * 5) * 120 + (i % 2) * 32;
    }
    const col = prog < 0.42 ? "#38BDF8" : prog < 0.65 ? "#FACC15" : "#FB7185";
    return { x, y, col, r: prog < 0.42 ? 12 : 10 };
  });

  const waveY = Math.sin(t * 3.0) * 10;

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simStomOuter" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F08A80" />
          <stop offset="55%" stopColor="#C85358" />
          <stop offset="100%" stopColor="#882D37" />
        </linearGradient>
        <linearGradient id="simStomCavity" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#6D2029" />
          <stop offset="100%" stopColor="#3B0F18" />
        </linearGradient>
        <clipPath id="simStomClip">
          <path d="M 303 95 L 303 224 C 240 228, 178 290, 182 384 C 188 502, 288 588, 422 570 C 496 560, 542 502, 586 462 L 670 454 L 670 430 L 582 432 C 526 434, 492 472, 432 472 C 348 472, 318 408, 330 326 C 336 286, 342 252, 342 220 L 342 95 Z" />
        </clipPath>
      </defs>

      <circle cx="340" cy="420" r={215 + heatPulse * 85} fill="none" stroke="#F59E0B" strokeWidth="5" opacity={(1 - heatPulse) * 0.6} />
      <circle cx="340" cy="420" r="265" fill="rgba(244, 63, 94, 0.11)" />

      <path
        d="M 285 95 L 285 215 C 215 210, 150 280, 155 385 C 162 520, 275 615, 425 595 C 510 584, 560 520, 600 482 L 670 472 L 670 412 L 585 416 C 530 418, 495 452, 435 452 C 365 452, 340 400, 352 330 C 358 292, 360 255, 360 215 L 360 95 Z"
        fill="url(#simStomOuter)"
        stroke="#FECDD3"
        strokeWidth="6"
        strokeLinejoin="round"
      />

      <path
        d="M 303 95 L 303 224 C 240 228, 178 290, 182 384 C 188 502, 288 588, 422 570 C 496 560, 542 502, 586 462 L 670 454 L 670 430 L 582 432 C 526 434, 492 472, 432 472 C 348 472, 318 408, 330 326 C 336 286, 342 252, 342 220 L 342 95 Z"
        fill="url(#simStomCavity)"
      />

      <g clipPath="url(#simStomClip)" opacity="0.45">
        <path d="M 210 340 Q 250 385, 215 445" fill="none" stroke="#FDA4AF" strokeWidth="7" strokeLinecap="round" />
        <path d="M 238 415 Q 290 475, 280 535" fill="none" stroke="#FDA4AF" strokeWidth="7" strokeLinecap="round" />
        <path d="M 305 505 Q 375 555, 455 530" fill="none" stroke="#FDA4AF" strokeWidth="7" strokeLinecap="round" />
        <path d={`M 160 ${440 + waveY} Q 290 ${415 - waveY}, 420 ${445 + waveY} T 690 ${438 - waveY} L 690 620 L 160 620 Z`} fill="rgba(250, 204, 21, 0.36)" />
        <path d={`M 160 ${455 - waveY} Q 300 ${432 + waveY}, 440 ${458 - waveY} T 690 ${450 + waveY} L 690 620 L 160 620 Z`} fill="rgba(249, 115, 22, 0.34)" />
      </g>

      {drops.map((d, idx) => (
        <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={d.col} stroke="#FFFFFF" strokeWidth="2.5" />
      ))}

      <g transform="translate(555 215)">
        <rect x="0" y="0" width="148" height="78" rx="20" fill="rgba(244, 63, 94, 0.24)" stroke="#FB7185" strokeWidth="3.5" />
        <text x="74" y="36" fill="#FEF08A" fontSize="34" fontWeight="900" textAnchor="middle" fontFamily="Segoe UI, Inter, system-ui, sans-serif">37°C</text>
        <text x="74" y="62" fill="#FFE4E6" fontSize="15" fontWeight="800" textAnchor="middle" fontFamily="Segoe UI, Inter, system-ui, sans-serif">SUHU INTI</text>
      </g>

      <CalloutPill x={320} y={135} tx={160} ty={130} label="ESOFAGUS" color="#38BDF8" opacity={calloutOp} />
      <CalloutPill x={200} y={390} tx={115} ty={435} label="LAMBUNG" color="#FDA4AF" opacity={calloutOp} />
      <CalloutPill x={630} y={445} tx={645} ty={560} label="USUS HALUS" color="#FACC15" opacity={calloutOp} />
    </svg>
  );
};

// 3. PENAMPANG PEMBULUH DARAH + SEL DARAH MERAH + GULA DARAH (GLUKOSA)
const BloodstreamGlucoseSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const t = localFrame / Math.max(1, fps);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  const rbcs = [
    { off: 0.05, y: 345, s: 1.0, spd: 0.24 },
    { off: 0.28, y: 445, s: 0.88, spd: 0.19 },
    { off: 0.52, y: 375, s: 1.05, spd: 0.26 },
    { off: 0.74, y: 468, s: 0.92, spd: 0.22 },
    { off: 0.91, y: 325, s: 0.82, spd: 0.28 },
  ];

  const glucoses = [
    { off: 0.0, y: 315, spd: 0.30 },
    { off: 0.12, y: 410, spd: 0.27 },
    { off: 0.24, y: 485, spd: 0.33 },
    { off: 0.38, y: 355, spd: 0.25 },
    { off: 0.49, y: 435, spd: 0.31 },
    { off: 0.61, y: 310, spd: 0.28 },
    { off: 0.73, y: 475, spd: 0.26 },
    { off: 0.86, y: 390, spd: 0.32 },
  ];

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simVesselWall" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FCA5A5" />
          <stop offset="45%" stopColor="#B91C1C" />
          <stop offset="100%" stopColor="#7F1D1D" />
        </linearGradient>
        <linearGradient id="simBloodLumen" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#3B0712" />
          <stop offset="50%" stopColor="#7F1D2B" />
          <stop offset="100%" stopColor="#3B0712" />
        </linearGradient>
        <radialGradient id="simRbcGrad" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#FF6B6B" />
          <stop offset="65%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#7F1D1D" />
        </radialGradient>
        <clipPath id="simVesselClip">
          <rect x="48" y="275" width="704" height="250" rx="22" />
        </clipPath>
      </defs>

      <ellipse cx="400" cy="400" rx="355" ry="205" fill="rgba(244, 63, 94, 0.14)" />

      <rect x="48" y="232" width="704" height="48" rx="18" fill="url(#simVesselWall)" stroke="#FECDD3" strokeWidth="3" />
      <rect x="48" y="275" width="704" height="250" fill="url(#simBloodLumen)" />
      <rect x="48" y="520" width="704" height="48" rx="18" fill="url(#simVesselWall)" stroke="#FECDD3" strokeWidth="3" />

      <g clipPath="url(#simVesselClip)">
        {[310, 395, 480].map((ly, i) => {
          const lx = ((t * 210 + i * 260) % 860) - 120;
          return (
            <line key={i} x1={lx} y1={ly} x2={lx + 95} y2={ly} stroke="rgba(255,255,255,0.18)" strokeWidth="4" strokeLinecap="round" />
          );
        })}

        {rbcs.map((r, i) => {
          const x = ((r.off + t * r.spd) % 1.24 - 0.12) * 760 + 20;
          const y = r.y + Math.sin(t * 2.6 + i) * 10;
          const rot = Math.sin(t * 1.8 + i) * 16;
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${rot}) scale(${r.s})`}>
              <ellipse cx="0" cy="0" rx="44" ry="26" fill="url(#simRbcGrad)" stroke="#FCA5A5" strokeWidth="2.5" />
              <ellipse cx="0" cy="0" rx="22" ry="11" fill="#991B1B" opacity="0.65" />
            </g>
          );
        })}

        {glucoses.map((g, i) => {
          const x = ((g.off + t * g.spd) % 1.22 - 0.11) * 760 + 20;
          const y = g.y + Math.cos(t * 3.2 + i) * 12;
          const rot = t * 50 + i * 40;
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${rot})`}>
              <polygon points="0,-16 14,-8 14,8 0,16 -14,8 -14,-8" fill="#FACC15" stroke="#FEF9C3" strokeWidth="3" />
              <circle cx="0" cy="0" r="4" fill="#FFFFFF" />
            </g>
          );
        })}
      </g>

      <g opacity="0.9">
        <line x1="270" y1="615" x2="510" y2="615" stroke="#38BDF8" strokeWidth="6" strokeLinecap="round" />
        <polygon points="535,615 500,598 500,632" fill="#38BDF8" />
        <text x="400" y="655" fill="#BAE6FD" fontSize="20" fontWeight="800" textAnchor="middle" fontFamily="Segoe UI, Inter, system-ui, sans-serif">
          ALIRAN DARAH →
        </text>
      </g>

      <CalloutPill x={200} y={252} tx={200} ty={160} label="PEMBULUH DARAH" color="#FCA5A5" opacity={calloutOp} />
      <CalloutPill x={560} y={375} tx={600} ty={160} label="SEL DARAH" color="#F87171" opacity={calloutOp} />
      <CalloutPill x={320} y={485} tx={185} ty={615} label="GULA (GLUKOSA)" color="#FACC15" opacity={calloutOp} />
    </svg>
  );
};

// 4. PENAMPANG GINJAL ANATOMIS + PENYARINGAN NEFRON & URETER
const KidneyFiltrationSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const t = localFrame / Math.max(1, fps);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  const pyramids = [
    "294,233 337,227 350,342",
    "242,281 277,242 331,353",
    "213,367 229,305 318,378",
    "219,462 211,397 316,410",
    "256,539 227,490 325,439",
    "315,573 273,555 343,456",
  ];

  const wasteDrops = [0, 1, 2, 3].map((i) => {
    const p = (t * 0.72 + i * 0.25) % 1;
    return { x: 525 + Math.sin(p * 8) * 4, y: 445 + p * 230, op: p > 0.92 ? 0 : 1 };
  });
  const dirtyIn = [0, 1, 2].map((i) => {
    const p = (t * 0.9 + i * 0.33) % 1;
    return { x: 675 - p * 265, y: 344 - p * 8 + Math.sin(p * 6) * 3 };
  });
  const cleanOut = [0, 1, 2].map((i) => {
    const p = (t * 0.9 + i * 0.33) % 1;
    return { x: 410 + p * 265, y: 418 + p * 8 };
  });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simKidneyOuter" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#DC6B5E" />
          <stop offset="55%" stopColor="#A93C38" />
          <stop offset="100%" stopColor="#6D2024" />
        </linearGradient>
        <linearGradient id="simPelvisGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FEF3C7" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>

      <circle cx="370" cy="400" r="290" fill="rgba(244, 63, 94, 0.10)" />

      <path d="M 410 356 L 680 338" fill="none" stroke="#EF4444" strokeWidth="28" strokeLinecap="round" />
      <path d="M 410 416 L 680 434" fill="none" stroke="#3B82F6" strokeWidth="28" strokeLinecap="round" />

      <path d="M 415 415 C 485 415, 520 438, 525 490 L 525 695" fill="none" stroke="#F59E0B" strokeWidth="30" strokeLinecap="round" />
      <path d="M 415 415 C 485 415, 520 438, 525 490 L 525 695" fill="none" stroke="#FEF08A" strokeWidth="12" strokeLinecap="round" />

      <path
        d="M 355 150 C 225 140, 145 255, 145 400 C 145 545, 225 660, 355 650 C 440 642, 490 572, 480 495 C 470 435, 438 424, 438 400 C 438 376, 470 365, 480 305 C 490 228, 440 158, 355 150 Z"
        fill="url(#simKidneyOuter)"
        stroke="#FCA5A5"
        strokeWidth="6"
      />

      <path
        d="M 345 182 C 245 174, 180 274, 180 400 C 180 526, 245 626, 345 618 C 415 612, 452 552, 442 492 C 434 448, 408 430, 408 400 C 408 370, 434 352, 442 308 C 452 248, 415 188, 345 182 Z"
        fill="#7A2426"
      />

      <path
        d="M 332 322 C 378 322, 420 356, 426 398 C 420 442, 378 476, 332 476 C 306 476, 296 442, 296 400 C 296 356, 306 322, 332 322 Z"
        fill="url(#simPelvisGrad)"
        stroke="#FDE68A"
        strokeWidth="3"
      />

      {pyramids.map((pts, idx) => (
        <polygon key={idx} points={pts} fill="#C24148" stroke="#FDA4AF" strokeWidth="2.5" opacity={0.78 + Math.sin(t * 4.5 + idx) * 0.22} />
      ))}

      {dirtyIn.map((p, i) => (
        <circle key={`in${i}`} cx={p.x} cy={p.y} r={8} fill="#FDE047" stroke="#7F1D1D" strokeWidth="2.5" />
      ))}
      {cleanOut.map((p, i) => (
        <circle key={`out${i}`} cx={p.x} cy={p.y} r={8} fill="#BAE6FD" stroke="#1E3A8A" strokeWidth="2.5" />
      ))}
      {wasteDrops.map((p, i) => (
        <circle key={`w${i}`} cx={p.x} cy={p.y} r={9} fill="#FACC15" stroke="#78350F" strokeWidth="2.5" opacity={p.op} />
      ))}

      <CalloutPill x={245} y={240} tx={115} ty={160} label="NEFRON" color="#FDA4AF" opacity={calloutOp} />
      <CalloutPill x={605} y={338} tx={645} ty={245} label="DARAH MASUK" color="#F87171" opacity={calloutOp} />
      <CalloutPill x={605} y={432} tx={665} ty={515} label="DARAH BERSIH" color="#60A5FA" opacity={calloutOp} />
      <CalloutPill x={525} y={625} tx={655} ty={660} label="URIN / SISA" color="#FACC15" opacity={calloutOp} />
    </svg>
  );
};

// 5. PINTU RESEPTOR INSULIN & PENYERAPAN GLUKOSA KE DALAM SEL
const InsulinGateSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const t = localFrame / Math.max(1, fps);
  const dockProg = spring({
    frame: Math.max(0, localFrame - Math.round(fps * 0.4)),
    fps,
    config: { damping: 14, stiffness: 100 },
  });
  const gateOpen = spring({
    frame: Math.max(0, localFrame - Math.round(fps * 0.9)),
    fps,
    config: { damping: 12, stiffness: 120 },
  });
  const insulinY = interpolate(dockProg, [0, 1], [175, 315]);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  const lipidsLeft = [100, 146, 192, 294];
  const lipidsRight = [506, 552, 598, 644, 690];

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <circle cx="400" cy="410" r="300" fill="rgba(56, 189, 248, 0.10)" />
      <rect x="65" y="135" width="670" height="245" rx="28" fill="rgba(127, 29, 29, 0.25)" />
      <rect x="65" y="425" width="670" height="245" rx="28" fill="rgba(6, 78, 59, 0.28)" />

      {[...lipidsLeft, ...lipidsRight].map((lx, i) => (
        <g key={i}>
          <line x1={lx - 5} y1="382" x2={lx - 5} y2="432" stroke="#38BDF8" strokeWidth="3.5" opacity="0.7" />
          <line x1={lx + 5} y1="382" x2={lx + 5} y2="432" stroke="#38BDF8" strokeWidth="3.5" opacity="0.7" />
          <circle cx={lx} cy="376" r="14" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="2.5" />
          <circle cx={lx} cy="438" r="14" fill="#0284C7" stroke="#BAE6FD" strokeWidth="2.5" />
        </g>
      ))}

      <path d="M 220 350 L 220 450 M 266 350 L 266 450" stroke="#C084FC" strokeWidth="18" strokeLinecap="round" />
      <path d="M 205 335 C 205 362, 281 362, 281 335" fill="none" stroke="#E9D5FF" strokeWidth="8" />

      <g transform={`translate(243 ${insulinY})`}>
        <polygon points="0,-24 22,0 0,24 -22,0" fill="#A855F7" stroke="#F3E8FF" strokeWidth="4" />
        <circle cx="0" cy="0" r="6" fill="#FFFFFF" />
      </g>

      <rect x={348 - gateOpen * 22} y="345" width="36" height="124" rx="14" fill="#10B981" stroke="#A7F3D0" strokeWidth="4" />
      <rect x={416 + gateOpen * 22} y="345" width="36" height="124" rx="14" fill="#10B981" stroke="#A7F3D0" strokeWidth="4" />

      {[0, 1, 2].map((i) => {
        const gp = (t * 0.68 + i * 0.33) % 1;
        const gy = 190 + gp * 380;
        const gx = 400 + (gp < 0.3 ? (i - 1) * 18 : 0);
        return (
          <g key={i} transform={`translate(${gx} ${gy}) rotate(${t * 80 + i * 45})`} opacity={gateOpen}>
            <polygon points="0,-18 16,-9 16,9 0,18 -16,9 -16,-9" fill="#FACC15" stroke="#FEF9C3" strokeWidth="3.5" />
          </g>
        );
      })}

      <g transform={`translate(400 590) scale(${0.85 + Math.sin(t * 6) * 0.14})`} opacity={gateOpen}>
        <polygon points="0,-34 10,-12 34,-10 16,7 22,30 0,17 -22,30 -16,7 -34,-10 -10,-12" fill="#FACC15" stroke="#FFFFFF" strokeWidth="3" />
      </g>

      <CalloutPill x={243} y={insulinY} tx={118} ty={210} label="INSULIN" color="#C084FC" opacity={calloutOp} />
      <CalloutPill x={415} y={245} tx={620} ty={215} label="GULA (GLUKOSA)" color="#FACC15" opacity={calloutOp} />
      <CalloutPill x={440} y={590} tx={630} ty={590} label="ENERGI ATP" color="#34D399" opacity={calloutOp} />
    </svg>
  );
};

// 6. MANGKUK KUAH BAKSO PENDINGINAN LEMAK
const FatSoupCoolingSim: React.FC<SimulatorProps> = ({
  localFrame,
  fps,
  durationFrames,
}) => {
  const t = localFrame / Math.max(1, fps);
  const freeze = Math.min(1, localFrame / Math.max(1, durationFrames * 0.72));
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simBowlGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="50%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="simBrothGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#78350F" />
        </linearGradient>
      </defs>

      <circle cx="400" cy="430" r="285" fill="rgba(56, 189, 248, 0.12)" />

      {[250, 355, 455, 555].map((sx, i) => {
        const sy = 125 + ((t * 95 + i * 65) % 195);
        return (
          <g key={i} transform={`translate(${sx} ${sy}) rotate(${t * 60 + i * 30})`} opacity={0.85}>
            <line x1="-14" y1="0" x2="14" y2="0" stroke="#BAE6FD" strokeWidth="4" strokeLinecap="round" />
            <line x1="0" y1="-14" x2="0" y2="14" stroke="#BAE6FD" strokeWidth="4" strokeLinecap="round" />
            <line x1="-10" y1="-10" x2="10" y2="10" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
          </g>
        );
      })}

      <path d="M 155 345 L 645 345 C 635 520, 540 590, 400 590 C 260 590, 165 520, 155 345 Z" fill="url(#simBrothGrad)" />

      {[
        { cx: 295, cy: 485, r: 52 },
        { cx: 405, cy: 505, r: 58 },
        { cx: 515, cy: 480, r: 50 },
      ].map((b, i) => (
        <g key={i}>
          <circle cx={b.cx} cy={b.cy} r={b.r} fill="#A8A29E" stroke="#E7E5E4" strokeWidth="3" />
          <circle cx={b.cx - 16} cy={b.cy - 16} r={b.r * 0.28} fill="rgba(255,255,255,0.22)" />
        </g>
      ))}

      <ellipse cx="400" cy="350" rx="242" ry={26 + freeze * 10} fill="#FEF3C7" opacity={0.45 + freeze * 0.52} />
      <ellipse cx="400" cy="346" rx={190 * (0.45 + freeze * 0.55)} ry={18 + freeze * 12} fill="#FFFFFF" opacity={0.25 + freeze * 0.72} />
      <ellipse cx="290" cy="352" rx="58" ry="15" fill="#FDE68A" opacity={0.85} />
      <ellipse cx="505" cy="352" rx="64" ry="16" fill="#FDE68A" opacity={0.85} />

      <path
        d="M 135 335 C 135 545, 245 620, 400 620 C 555 620, 665 545, 665 335 L 635 335 C 630 515, 535 585, 400 585 C 265 585, 170 515, 165 335 Z"
        fill="url(#simBowlGrad)"
        stroke="#CBD5E1"
        strokeWidth="5"
      />
      <rect x="305" y="616" width="190" height="32" rx="14" fill="#1E293B" stroke="#94A3B8" strokeWidth="4" />

      <CalloutPill x={400} y={346} tx={640} ty={245} label="LEMAK PADAT" color="#FDE047" opacity={calloutOp} />
      <CalloutPill x={405} y={505} tx={160} ty={655} label="MANGKUK DINGIN" color="#38BDF8" opacity={calloutOp} />
    </svg>
  );
};

// 7. TERMOMETER SAINS PERBANDINGAN 0°C -> 37°C
const ThermometerCompareSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const t = localFrame / Math.max(1, fps);
  const rise = spring({
    frame: Math.max(0, localFrame - 6),
    fps,
    config: { damping: 14, stiffness: 80 },
  });
  const mercuryH = interpolate(rise, [0, 1], [65, 295]);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simThermGrad" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="48%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#F43F5E" />
        </linearGradient>
      </defs>

      <circle cx="400" cy="400" r="290" fill="rgba(250, 204, 21, 0.10)" />

      <rect x="352" y="135" width="96" height="405" rx="48" fill="rgba(15, 23, 42, 0.85)" stroke="#E2E8F0" strokeWidth="7" />
      <circle cx="400" cy="560" r="88" fill="rgba(15, 23, 42, 0.85)" stroke="#E2E8F0" strokeWidth="7" />

      <rect x="376" y={520 - mercuryH} width="48" height={mercuryH + 20} rx="24" fill="url(#simThermGrad)" />
      <circle cx="400" cy="560" r="64" fill={rise > 0.4 ? "#F43F5E" : "#38BDF8"} />
      <circle cx="380" cy="540" r="16" fill="rgba(255,255,255,0.35)" />

      {[210, 260, 310, 360, 410, 460].map((sy, i) => (
        <line key={i} x1="456" y1={sy} x2={i % 2 === 0 ? 495 : 478} y2={sy} stroke="#CBD5E1" strokeWidth="5" strokeLinecap="round" />
      ))}

      <g transform={`translate(220 ${470 + Math.sin(t * 3) * 8})`}>
        <circle cx="0" cy="0" r="56" fill="rgba(56, 189, 248, 0.2)" stroke="#38BDF8" strokeWidth="4" />
        <text x="0" y="10" fill="#BAE6FD" fontSize="34" fontWeight="900" textAnchor="middle">0°C</text>
      </g>
      <g transform={`translate(585 ${245 - Math.sin(t * 3.5) * 8})`}>
        <circle cx="0" cy="0" r="64" fill="rgba(244, 63, 94, 0.24)" stroke="#FB7185" strokeWidth="5" />
        <text x="0" y="12" fill="#FEF08A" fontSize="36" fontWeight="900" textAnchor="middle">37°C</text>
      </g>

      <CalloutPill x={375} y={485} tx={180} ty={615} label="AIR ES" color="#38BDF8" opacity={calloutOp} />
      <CalloutPill x={425} y={245} tx={620} ty={415} label="SUHU TUBUH" color="#FB7185" opacity={calloutOp} />
    </svg>
  );
};

// 8. TUMPUKAN KUBUS GULA 3D ISOMETRIK + GELAS ES TEH
const SugarStackSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const cubes = [0, 1, 2, 3, 4, 5, 6];
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <circle cx="400" cy="410" r="295" fill="rgba(245, 158, 11, 0.12)" />

      <g transform="translate(80 40)">
        <line x1="205" y1="160" x2="155" y2="500" stroke="#F43F5E" strokeWidth="16" strokeLinecap="round" />
        <polygon points="85,220 275,220 245,565 115,565" fill="rgba(180, 83, 9, 0.85)" stroke="#FDE68A" strokeWidth="6" strokeLinejoin="round" />
        <rect x="115" y="255" width="58" height="58" rx="10" fill="rgba(224,242,254,0.8)" transform="rotate(-12 144 284)" />
        <rect x="180" y="275" width="52" height="52" rx="10" fill="rgba(224,242,254,0.75)" transform="rotate(14 206 301)" />
        <line x1="100" y1="220" x2="260" y2="220" stroke="#FEF9C3" strokeWidth="8" strokeLinecap="round" />
      </g>

      {cubes.map((idx) => {
        const drop = spring({
          frame: Math.max(0, localFrame - idx * 8),
          fps,
          config: { damping: 12, stiffness: 170 },
        });
        const targetY = 580 - idx * 54;
        const cy = interpolate(drop, [0, 1], [110, targetY]);
        const cx = 535 + (idx % 2 === 0 ? -12 : 12);
        return (
          <g key={idx} transform={`translate(${cx} ${cy})`} opacity={drop}>
            <polygon points="0,-24 44,-6 0,12 -44,-6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2.5" />
            <polygon points="-44,-6 0,12 0,52 -44,34" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="2.5" />
            <polygon points="44,-6 0,12 0,52 44,34" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="2.5" />
          </g>
        );
      })}

      <CalloutPill x={225} y={445} tx={200} ty={675} label="ES TEH MANIS" color="#F59E0B" opacity={calloutOp} />
      <CalloutPill x={535} y={240} tx={640} ty={165} label="GULA BERLEBIH" color="#FACC15" opacity={calloutOp} />
    </svg>
  );
};

// 9. AIR PUTIH TAWAR 0 KKAL (HIDRASI MURNI)
const WaterZeroSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const t = localFrame / Math.max(1, fps);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simWaterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
      </defs>

      <circle cx="400" cy="400" r="285" fill="rgba(56, 189, 248, 0.14)" />

      {[0, 2.1, 4.2].map((ang, i) => {
        const mx = 400 + Math.cos(t * 1.4 + ang) * 235;
        const my = 390 + Math.sin(t * 1.4 + ang) * 145;
        return (
          <g key={i} transform={`translate(${mx} ${my})`}>
            <circle cx="-12" cy="10" r="8" fill="#FFFFFF" />
            <circle cx="12" cy="10" r="8" fill="#FFFFFF" />
            <circle cx="0" cy="-4" r="14" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="2.5" />
          </g>
        );
      })}

      <polygon points="265,245 535,245 495,605 305,605" fill="url(#simWaterGrad)" opacity="0.88" stroke="#E0F2FE" strokeWidth="6" strokeLinejoin="round" />
      <polygon points="255,190 545,190 498,615 302,615" fill="none" stroke="#FFFFFF" strokeWidth="8" strokeLinejoin="round" />

      <rect x="305" y={260 + Math.sin(t * 2.5) * 8} width="68" height="68" rx="14" fill="rgba(255,255,255,0.72)" transform="rotate(-14 339 294)" />
      <rect x="415" y={272 + Math.cos(t * 2.5) * 8} width="62" height="62" rx="14" fill="rgba(255,255,255,0.68)" transform="rotate(16 446 303)" />

      <g transform="translate(565 510)">
        <circle cx="0" cy="0" r="68" fill="#065F46" stroke="#34D399" strokeWidth="6" />
        <text x="0" y="6" fill="#FEF08A" fontSize="42" fontWeight="900" textAnchor="middle">0</text>
        <text x="0" y="34" fill="#D1FAE5" fontSize="18" fontWeight="800" textAnchor="middle">KKAL</text>
      </g>

      <CalloutPill x={395} y={450} tx={180} ty={560} label="AIR PUTIH MURNI" color="#38BDF8" opacity={calloutOp} />
    </svg>
  );
};

// 10. JANTUNG ANATOMIS & ARTERI KORONER (OKSIGEN OTOT JANTUNG TERHENTI)
const HeartCoronaryFlowSim: React.FC<SimulatorProps> = ({
  localFrame,
  fps,
  durationFrames,
}) => {
  const t = localFrame / Math.max(1, fps);
  const progress = Math.min(1, localFrame / Math.max(1, durationFrames * 0.78));
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  const beatPhase = t % 0.95;
  const beatScale =
    1.0 +
    (beatPhase < 0.14
      ? Math.sin((beatPhase / 0.14) * Math.PI) * 0.045
      : beatPhase > 0.22 && beatPhase < 0.34
      ? Math.sin(((beatPhase - 0.22) / 0.12) * Math.PI) * 0.025
      : 0);

  const alarmRing = (t * 1.1) % 1;
  const o2Dots = [0, 1, 2, 3].map((i) => {
    const p = (t * 0.75 + i * 0.25) % 1;
    const x = 392 + p * 38;
    const y = 290 + p * 140;
    return { x, y, op: p > 0.92 ? 0.35 : 0.95 };
  });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simHeartMuscle" x1="20%" y1="10%" x2="85%" y2="95%">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="55%" stopColor="#B91C1C" />
          <stop offset="100%" stopColor="#7F1D1D" />
        </linearGradient>
        <linearGradient id="simAortaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F87171" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
        <linearGradient id="simVenaGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <radialGradient id="simIschemiaGrad" cx="50%" cy="55%" r="60%">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="65%" stopColor="#4338CA" />
          <stop offset="100%" stopColor="#312E81" />
        </radialGradient>
      </defs>

      <circle cx="400" cy="410" r="300" fill="rgba(244, 63, 94, 0.12)" />

      {/* Gelombang EKG latar */}
      <path
        d="M 65 420 L 175 420 L 205 385 L 230 455 L 265 315 L 300 485 L 330 420 L 735 420"
        fill="none"
        stroke="rgba(248, 113, 113, 0.25)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <g transform={`translate(400 420) scale(${beatScale}) translate(-400 -420)`}>
        {/* Vena Kava Superior */}
        <path d="M 278 145 L 328 145 L 328 295 L 278 295 Z" fill="url(#simVenaGrad)" stroke="#BFDBFE" strokeWidth="4" />

        {/* Lengkung Aorta + 3 cabang arteri atas */}
        <path d="M 382 148 L 382 104 M 418 136 L 418 96 M 454 148 L 454 108" stroke="#DC2626" strokeWidth="22" strokeLinecap="round" />
        <path d="M 382 148 L 382 104 M 418 136 L 418 96 M 454 148 L 454 108" stroke="#FCA5A5" strokeWidth="5" strokeLinecap="round" opacity="0.6" />
        <path
          d="M 365 268 L 365 186 C 365 122, 476 122, 476 190 L 476 272 L 430 272 L 430 194 C 430 166, 410 166, 410 194 L 410 268 Z"
          fill="url(#simAortaGrad)"
          stroke="#FECACA"
          strokeWidth="4.5"
        />

        {/* Arteri Pulmonalis */}
        <path
          d="M 402 280 C 425 224, 488 210, 548 220 L 548 262 C 502 254, 464 268, 446 304 Z"
          fill="url(#simVenaGrad)"
          stroke="#BFDBFE"
          strokeWidth="4"
        />

        {/* Otot Jantung Utama */}
        <path
          d="M 315 268 C 245 272, 208 345, 222 435 C 238 538, 325 615, 442 642 C 488 652, 528 625, 548 575 C 582 490, 578 368, 525 300 C 492 258, 438 252, 392 268 C 365 256, 338 265, 315 268 Z"
          fill="url(#simHeartMuscle)"
          stroke="#FECACA"
          strokeWidth="6"
        />

        {/* Zona Otot Jantung Kekurangan Oksigen */}
        <path
          d="M 332 500 C 382 488, 465 498, 526 538 C 505 605, 468 638, 435 636 C 365 620, 322 565, 332 500 Z"
          fill="url(#simIschemiaGrad)"
          opacity={0.28 + progress * 0.56}
        />

        {/* Cabang Arteri Koroner */}
        <path d="M 392 285 C 398 352, 420 408, 436 445" fill="none" stroke="#FDE047" strokeWidth="12" strokeLinecap="round" />
        <path d="M 436 445 C 456 492, 476 545, 470 605" fill="none" stroke="#64748B" strokeWidth="10" strokeLinecap="round" strokeDasharray="10 8" />
        <path d="M 412 365 C 458 382, 496 415, 522 462" fill="none" stroke="#F87171" strokeWidth="8" strokeLinecap="round" />
        <path d="M 392 292 C 342 320, 302 368, 285 438 C 278 475, 295 512, 332 548" fill="none" stroke="#F87171" strokeWidth="8" strokeLinecap="round" />

        {/* Partikel Oksigen terhenti di sumbatan */}
        {o2Dots.map((d, idx) => (
          <circle key={idx} cx={d.x} cy={d.y} r={7} fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2" opacity={d.op} />
        ))}

        {/* Titik Sumbatan Koroner */}
        <circle cx="436" cy="445" r={18 + alarmRing * 34} fill="none" stroke="#FACC15" strokeWidth="4" opacity={1 - alarmRing} />
        <circle cx="436" cy="445" r="18" fill="#FACC15" stroke="#7F1D1D" strokeWidth="5" />
        <line x1="428" y1="437" x2="444" y2="453" stroke="#7F1D1D" strokeWidth="4" strokeLinecap="round" />
        <line x1="444" y1="437" x2="428" y2="453" stroke="#7F1D1D" strokeWidth="4" strokeLinecap="round" />
      </g>

      <CalloutPill x={445} y={145} tx={645} ty={155} label="AORTA" color="#FCA5A5" opacity={calloutOp} />
      <CalloutPill x={408} y={345} tx={145} ty={295} label="ARTERI KORONER" color="#FDE047" opacity={calloutOp} />
      <CalloutPill x={448} y={445} tx={660} ty={430} label="SUMBATAN" color="#FACC15" opacity={calloutOp} />
      <CalloutPill x={430} y={590} tx={620} ty={655} label="KURANG OKSIGEN" color="#818CF8" opacity={calloutOp} />
    </svg>
  );
};

// 11. PLAK KOLESTEROL PECAH & GUMPALAN DARAH PENYUMBAT ARTERI KORONER
const PlaqueRuptureClotSim: React.FC<SimulatorProps> = ({ localFrame, fps }) => {
  const t = localFrame / Math.max(1, fps);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });

  const crackProg = spring({
    frame: Math.max(0, localFrame - Math.round(fps * 0.35)),
    fps,
    config: { damping: 14, stiffness: 130 },
  });
  const clotGrow = spring({
    frame: Math.max(0, localFrame - Math.round(fps * 0.95)),
    fps,
    config: { damping: 13, stiffness: 90 },
  });

  const rbcsLeft = [
    { baseX: 115, y: 342 },
    { baseX: 190, y: 422 },
    { baseX: 255, y: 356 },
    { baseX: 298, y: 406 },
  ];

  const rightAlpha = interpolate(clotGrow, [0.3, 1], [0.95, 0.22], { extrapolateLeft: "clamp" });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simArteryWall" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FDA4AF" />
          <stop offset="50%" stopColor="#BE123C" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id="simArteryLumen" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#7F1D2B" />
          <stop offset="55%" stopColor="#581220" />
          <stop offset="100%" stopColor="#1E1B2E" />
        </linearGradient>
        <linearGradient id="simPlaqueGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="55%" stopColor="#EAB308" />
          <stop offset="100%" stopColor="#A16207" />
        </linearGradient>
        <radialGradient id="simClotGrad" cx="45%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="55%" stopColor="#991B1B" />
          <stop offset="100%" stopColor="#450A0A" />
        </radialGradient>
        <clipPath id="simArteryClip">
          <rect x="48" y="276" width="704" height="248" rx="18" />
        </clipPath>
      </defs>

      <ellipse cx="400" cy="400" rx="355" ry="205" fill="rgba(245, 158, 11, 0.12)" />

      <rect x="48" y="228" width="704" height="52" rx="18" fill="url(#simArteryWall)" stroke="#FECDD3" strokeWidth="3" />
      <rect x="48" y="276" width="704" height="248" fill="url(#simArteryLumen)" />
      <rect x="48" y="520" width="704" height="52" rx="18" fill="url(#simArteryWall)" stroke="#FECDD3" strokeWidth="3" />

      <g clipPath="url(#simArteryClip)">
        {/* Plak Kolesterol Kuning */}
        <path
          d="M 215 524 C 258 424, 365 398, 452 426 C 502 444, 545 486, 568 524 Z"
          fill="url(#simPlaqueGrad)"
          stroke="#FEF9C3"
          strokeWidth="4"
        />
        <circle cx="325" cy="472" r="14" fill="#FDE047" opacity="0.7" />
        <circle cx="385" cy="488" r="18" fill="#FEF08A" opacity="0.65" />
        <circle cx="455" cy="480" r="13" fill="#FDE047" opacity="0.7" />

        {/* Retakan Plak Pecah */}
        <path
          d="M 382 414 L 398 442 L 386 468 L 408 498"
          fill="none"
          stroke="#7F1D1D"
          strokeWidth={2 + crackProg * 7}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={crackProg}
        />

        {/* Gumpalan Darah (Trombus) + Jaring Fibrin */}
        <g transform={`translate(430 420) scale(${clotGrow}) translate(-430 -420)`} opacity={clotGrow}>
          <path
            d="M 332 422 C 338 335, 396 276, 466 278 C 524 280, 560 342, 540 436 C 512 465, 410 462, 332 422 Z"
            fill="url(#simClotGrad)"
            stroke="#FCA5A5"
            strokeWidth="4"
          />
          <path
            d="M 358 378 L 512 325 M 372 318 L 515 405 M 425 292 L 458 438 M 365 415 L 498 298"
            stroke="rgba(254, 226, 226, 0.72)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="395" cy="348" r="10" fill="#FDE68A" />
          <circle cx="465" cy="332" r="9" fill="#FDE68A" />
          <circle cx="485" cy="395" r="11" fill="#FDE68A" />
          <circle cx="415" cy="408" r="9" fill="#FDE68A" />
        </g>

        {/* Sel darah merah menumpuk di sisi kiri sumbatan */}
        {rbcsLeft.map((r, i) => {
          const jitterX = Math.sin(t * 5.2 + i * 1.4) * (12 * (1 - clotGrow * 0.65));
          const jitterY = Math.cos(t * 3.8 + i) * 7;
          return (
            <g key={i} transform={`translate(${r.baseX + jitterX} ${r.y + jitterY}) rotate(${Math.sin(t * 3 + i) * 14})`}>
              <ellipse cx="0" cy="0" rx="38" ry="22" fill="#EF4444" stroke="#FCA5A5" strokeWidth="2.5" />
              <ellipse cx="0" cy="0" rx="18" ry="9" fill="#991B1B" opacity="0.7" />
            </g>
          );
        })}

        <g opacity={rightAlpha}>
          <ellipse cx={645 + Math.sin(t * 1.2) * 8} cy="395" rx="34" ry="20" fill="#991B1B" stroke="#7F1D1D" strokeWidth="2" />
        </g>

        {/* Tanda aliran terputus di sisi kanan */}
        <g transform="translate(645 395)" opacity={clotGrow}>
          <circle cx="0" cy="0" r="34" fill="rgba(15, 23, 42, 0.86)" stroke="#F43F5E" strokeWidth="4" />
          <line x1="-14" y1="-14" x2="14" y2="14" stroke="#F43F5E" strokeWidth="6" strokeLinecap="round" />
          <line x1="14" y1="-14" x2="-14" y2="14" stroke="#F43F5E" strokeWidth="6" strokeLinecap="round" />
        </g>
      </g>

      <CalloutPill x={345} y={482} tx={185} ty={635} label="PLAK KOLESTEROL" color="#FACC15" opacity={calloutOp} />
      <CalloutPill x={392} y={435} tx={185} ty={155} label="PLAK PECAH" color="#FB923C" opacity={calloutOp} />
      <CalloutPill x={462} y={325} tx={595} ty={155} label="GUMPALAN DARAH" color="#F43F5E" opacity={calloutOp} />
      <CalloutPill x={645} y={428} tx={610} ty={635} label="ALIRAN TERHENTI" color="#FDA4AF" opacity={calloutOp} />
    </svg>
  );
};

// 12. DIAGRAM SARAF JANTUNG BAWAH KE ULU HATI (NYERI MIRIP MASUK ANGIN / MAAG)
const HeartNerveReferredPainSim: React.FC<SimulatorProps> = ({
  localFrame,
  fps,
}) => {
  const t = localFrame / Math.max(1, fps);
  const calloutOp = interpolate(localFrame, [8, 20], [0, 1], { extrapolateRight: "clamp" });
  const pulse = (t * 1.15) % 1;

  const impulseUp = [0, 1, 2].map((i) => {
    const p = (t * 0.85 + i * 0.33) % 1;
    if (p < 0.45) {
      const k = p / 0.45;
      return { x: 432 - k * 142, y: 398 - k * 33 };
    }
    const k = (p - 0.45) / 0.55;
    return { x: 290, y: 365 - k * 235 };
  });

  const impulseUluHati = [0, 1].map((i) => {
    const p = (t * 0.85 + i * 0.5) % 1;
    return { x: 290 + p * 140, y: 365 + p * 165 };
  });

  return (
    <svg viewBox="0 0 800 800" style={{ width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="simTorsoFill" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="rgba(30, 41, 59, 0.78)" />
          <stop offset="100%" stopColor="rgba(15, 23, 42, 0.90)" />
        </linearGradient>
        <radialGradient id="simPainGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(244, 63, 94, 0.75)" />
          <stop offset="100%" stopColor="rgba(244, 63, 94, 0.0)" />
        </radialGradient>
      </defs>

      {/* Siluet tubuh atas */}
      <path
        d="M 328 105 L 328 168 C 235 186, 175 236, 166 325 L 158 688 L 642 688 L 634 325 C 625 236, 565 186, 472 168 L 472 105 Z"
        fill="url(#simTorsoFill)"
        stroke="#475569"
        strokeWidth="5"
        strokeLinejoin="round"
      />

      {/* Jalur Saraf Utama menuju Otak */}
      <line x1="290" y1="125" x2="290" y2="560" stroke="#38BDF8" strokeWidth="10" strokeLinecap="round" opacity="0.55" />
      <line x1="290" y1="125" x2="290" y2="560" stroke="#BAE6FD" strokeWidth="3.5" strokeDasharray="10 10" />

      {/* Garis Diafragma */}
      <path d="M 192 438 Q 400 398, 608 438" fill="none" stroke="#64748B" strokeWidth="5" strokeDasharray="12 8" />

      {/* Jantung di rongga dada */}
      <path
        d="M 392 248 C 350 252, 336 296, 350 344 C 362 388, 412 414, 466 418 C 504 416, 526 378, 520 330 C 514 278, 468 240, 428 256 C 412 246, 402 248, 392 248 Z"
        fill="#B91C1C"
        stroke="#FCA5A5"
        strokeWidth="4.5"
      />
      {/* Dinding Bawah Jantung menyala sumber sumbatan */}
      <ellipse cx="436" cy="396" rx="48" ry="20" fill="#FACC15" opacity={0.55 + Math.sin(t * 7) * 0.35} />

      {/* Lambung & Area Ulu Hati tepat di bawah diafragma */}
      <path
        d="M 412 432 L 412 478 C 378 482, 355 516, 362 562 C 370 618, 434 646, 495 628 C 538 615, 558 575, 578 564 L 578 532 C 542 536, 515 562, 480 560 C 446 558, 438 525, 444 486 L 444 432 Z"
        fill="#9F3B4A"
        stroke="#FDA4AF"
        strokeWidth="4"
      />

      {/* Gelombang Nyeri di Area Ulu Hati */}
      <circle cx="432" cy="532" r={28 + pulse * 62} fill="none" stroke="#F43F5E" strokeWidth="5" opacity={1 - pulse} />
      <circle cx="432" cy="532" r="56" fill="url(#simPainGlow)" opacity={0.6 + Math.sin(t * 6) * 0.3} />

      {/* Cabang Saraf Jantung Bawah & Lambung bertemu di persimpangan yang sama */}
      <path d="M 432 398 Q 355 385, 290 365" fill="none" stroke="#FACC15" strokeWidth="7" strokeLinecap="round" />
      <path d="M 432 532 Q 352 465, 290 365" fill="none" stroke="#FB7185" strokeWidth="7" strokeLinecap="round" strokeDasharray="10 8" />

      <circle cx="290" cy="365" r={16 + Math.sin(t * 6) * 3} fill="#FACC15" stroke="#FFFFFF" strokeWidth="4" />

      {impulseUp.map((pt, i) => (
        <circle key={`u${i}`} cx={pt.x} cy={pt.y} r="9" fill="#FEF08A" stroke="#F59E0B" strokeWidth="3" />
      ))}
      {impulseUluHati.map((pt, i) => (
        <circle key={`r${i}`} cx={pt.x} cy={pt.y} r="9" fill="#F43F5E" stroke="#FFE4E6" strokeWidth="3" />
      ))}

      <polygon points="290,104 274,132 306,132" fill="#FACC15" />

      <CalloutPill x={290} y={135} tx={145} ty={135} label="SINYAL KE OTAK" color="#38BDF8" opacity={calloutOp} />
      <CalloutPill x={465} y={365} tx={645} ty={295} label="JANTUNG BAWAH" color="#FACC15" opacity={calloutOp} />
      <CalloutPill x={290} y={365} tx={128} ty={375} label="SARAF SAMA" color="#FDE047" opacity={calloutOp} />
      <CalloutPill x={432} y={532} tx={645} ty={565} label="NYERI ULU HATI" color="#F43F5E" opacity={calloutOp} />
    </svg>
  );
};

export const SUPPORTED_SIMULATORS = [
  "gallbladder_bile",
  "stomach_thermal",
  "bloodstream_glucose",
  "kidney_filtration",
  "insulin_gate",
  "fat_soup_cooling",
  "thermometer_compare",
  "sugar_stack",
  "water_zero_kcal",
  "heart_coronary_flow",
  "plaque_rupture_clot",
  "heart_nerve_referred_pain",
] as const;

export const ScienceSimulator: React.FC<SimulatorProps> = (props) => {
  switch (props.simulator) {
    case "gallbladder_bile":
      return <GallbladderBileSim {...props} />;
    case "stomach_thermal":
      return <StomachThermalSim {...props} />;
    case "bloodstream_glucose":
      return <BloodstreamGlucoseSim {...props} />;
    case "kidney_filtration":
      return <KidneyFiltrationSim {...props} />;
    case "insulin_gate":
      return <InsulinGateSim {...props} />;
    case "fat_soup_cooling":
      return <FatSoupCoolingSim {...props} />;
    case "thermometer_compare":
      return <ThermometerCompareSim {...props} />;
    case "sugar_stack":
      return <SugarStackSim {...props} />;
    case "water_zero_kcal":
      return <WaterZeroSim {...props} />;
    case "heart_coronary_flow":
      return <HeartCoronaryFlowSim {...props} />;
    case "plaque_rupture_clot":
      return <PlaqueRuptureClotSim {...props} />;
    case "heart_nerve_referred_pain":
      return <HeartNerveReferredPainSim {...props} />;
    default:
      return null;
  }
};
