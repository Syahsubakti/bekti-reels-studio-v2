import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export interface HybridWordTiming {
  word: string;
  start: number;
  end: number;
}

export interface HybridCaptionChunk {
  start: number;
  end: number;
  words: HybridWordTiming[];
}

export interface HybridBeatScene {
  id: number;
  start: number;
  end: number;
  step_index: number;
  image_path: string;
  zoom_crop_alt?: boolean;
  badge: string;
  headline: string;
  stat_pop?: string;
  camera_motion: string;
  transition: string;
  overlay_fx: string;
  accent: string;
  sfx: string;
  show_host?: boolean;
}

export interface HybridKurzgesagtProps {
  series: string;
  topicTitle: string;
  progressSteps: string[];
  scenes: HybridBeatScene[];
  captions: HybridCaptionChunk[];
}

const ACCENTS: Record<string, { main: string; fg: string; soft: string }> = {
  crimson: { main: "#FF4D6D", fg: "#FFFFFF", soft: "#FFE4E6" },
  amber: { main: "#FB8500", fg: "#0B1024", soft: "#FEF3C7" },
  gold: { main: "#FFD166", fg: "#0B1024", soft: "#FFFBEB" },
  cyan: { main: "#4CC9F0", fg: "#061229", soft: "#E0F2FE" },
  emerald: { main: "#06D6A0", fg: "#062029", soft: "#D1FAE5" },
};

const SFX_FILES: Record<string, string> = {
  boom: "sfx/sfx_boom.wav",
  whoosh: "sfx/sfx_whoosh.wav",
  tick: "sfx/sfx_tick.wav",
  ding: "sfx/sfx_ding.wav",
  warning: "sfx/sfx_warning.wav",
  pop: "sfx/sfx_pop.wav",
};

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

const smootherstep = (x: number): number => {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

// ---------------------------------------------------------------------------
// EFEK VISUAL 2D RINGAN ALA KURZGESAGT (100% RINGAN DI CPU)
// ---------------------------------------------------------------------------
const BeatOverlayFx: React.FC<{
  fx: string;
  color: string;
  t: number;
}> = ({ fx, color, t }) => {
  if (fx === "alert_pulse") {
    const p1 = (t * 1.15) % 1;
    const p2 = (t * 1.15 + 0.5) % 1;
    return (
      <svg
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
      >
        <circle cx="540" cy="960" r={110 + p1 * 320} fill="none" stroke={color} strokeWidth="7" opacity={(1 - p1) * 0.55} />
        <circle cx="540" cy="960" r={110 + p2 * 320} fill="none" stroke="#FFD166" strokeWidth="5" opacity={(1 - p2) * 0.45} />
      </svg>
    );
  }

  if (fx === "ekg_line") {
    const shift = (t * 210) % 240;
    return (
      <svg
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
      >
        <defs>
          <clipPath id="hkEkgClip">
            <rect x="140" y="1430" width="800" height="76" rx="18" />
          </clipPath>
        </defs>
        <rect x="132" y="1426" width="816" height="84" rx="22" fill="rgba(9, 13, 30, 0.72)" stroke={color} strokeWidth="3.5" />
        <g clipPath="url(#hkEkgClip)">
          {[0, 1, 2, 3, 4].map((k) => {
            const ox = 120 + k * 240 - shift;
            return (
              <path
                key={k}
                d={`M ${ox} 1468 L ${ox + 72} 1468 L ${ox + 88} 1452 L ${ox + 102} 1484 L ${ox + 118} 1440 L ${ox + 134} 1494 L ${ox + 148} 1468 L ${ox + 240} 1468`}
                fill="none"
                stroke="#06D6A0"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
        </g>
      </svg>
    );
  }

  if (fx === "warning_rays") {
    const rays = [];
    for (let i = 0; i < 12; i++) {
      const a1 = (i * 30 * Math.PI) / 180;
      const a2 = ((i * 30 + 11) * Math.PI) / 180;
      rays.push(
        <polygon
          key={i}
          points={`540,960 ${(540 + Math.cos(a1) * 1250).toFixed(0)},${(960 + Math.sin(a1) * 1250).toFixed(0)} ${(540 + Math.cos(a2) * 1250).toFixed(0)},${(960 + Math.sin(a2) * 1250).toFixed(0)}`}
          fill={color}
        />
      );
    }
    return (
      <svg
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
      >
        <g opacity={0.11} transform={`rotate(${(t * 9).toFixed(1)} 540 960)`}>
          {rays}
        </g>
      </svg>
    );
  }

  if (fx === "nerve_bolts") {
    const p1 = (t * 0.95) % 1;
    const p2 = (t * 0.95 + 0.5) % 1;
    return (
      <svg
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
      >
        <line x1="88" y1="420" x2="88" y2="1460" stroke="#4CC9F0" strokeWidth="4" strokeDasharray="12 12" opacity="0.45" />
        <line x1="992" y1="420" x2="992" y2="1460" stroke="#FFD166" strokeWidth="4" strokeDasharray="12 12" opacity="0.45" />
        <circle cx="88" cy={1460 - p1 * 1040} r="12" fill="#4CC9F0" />
        <circle cx="992" cy={1460 - p2 * 1040} r="12" fill="#FFD166" />
      </svg>
    );
  }

  const stars = [
    { x: 118, y: 470, s: 22, ph: 0.3 },
    { x: 955, y: 540, s: 26, ph: 1.5 },
    { x: 132, y: 1350, s: 20, ph: 2.7 },
    { x: 938, y: 1290, s: 24, ph: 3.9 },
  ];
  return (
    <svg
      viewBox="0 0 1080 1920"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
    >
      {stars.map((st, idx) => {
        const pulse = 0.5 + Math.sin(t * 4.5 + st.ph) * 0.5;
        const sz = st.s * (0.65 + pulse * 0.5);
        return (
          <path
            key={idx}
            d={`M ${st.x} ${st.y - sz} Q ${st.x} ${st.y}, ${st.x + sz} ${st.y} Q ${st.x} ${st.y}, ${st.x} ${st.y + sz} Q ${st.x} ${st.y}, ${st.x - sz} ${st.y} Q ${st.x} ${st.y}, ${st.x} ${st.y - sz} Z`}
            fill={idx % 2 === 0 ? "#FFF3B0" : color}
            opacity={0.35 + pulse * 0.6}
          />
        );
      })}
    </svg>
  );
};

// ---------------------------------------------------------------------------
// LAYER ILUSTRASI AI DENGAN GERAK KAMERA 2.5D
// ---------------------------------------------------------------------------
const MovingIllustration: React.FC<{
  beat: HybridBeatScene;
  progress: number;
  localSec: number;
}> = ({ beat, progress, localSec }) => {
  const ease = smootherstep(progress);
  const alt = Boolean(beat.zoom_crop_alt);

  let scale = alt ? 1.24 : 1.06;
  let tx = 0;
  let ty = 0;
  let rot = 0;

  switch (beat.camera_motion) {
    case "zoom_in":
      scale = interpolate(ease, [0, 1], alt ? [1.18, 1.34] : [1.03, 1.16]);
      ty = interpolate(ease, [0, 1], [12, -16]);
      break;
    case "zoom_out":
      scale = interpolate(ease, [0, 1], alt ? [1.34, 1.18] : [1.18, 1.04]);
      ty = interpolate(ease, [0, 1], [-14, 10]);
      break;
    case "pan_left":
      scale = alt ? 1.28 : 1.15;
      tx = interpolate(ease, [0, 1], [46, -46]);
      break;
    case "pan_right":
      scale = alt ? 1.28 : 1.15;
      tx = interpolate(ease, [0, 1], [-46, 46]);
      break;
    case "tilt_zoom":
      scale = interpolate(ease, [0, 1], [1.06, 1.2]);
      rot = interpolate(ease, [0, 1], [-1.6, 1.6]);
      break;
    case "punch_zoom":
    default:
      scale =
        interpolate(Math.min(1, localSec / 0.35), [0, 1], [1.22, 1.08]) +
        ease * 0.07;
      break;
  }

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#090D1E" }}>
      <Img
        src={staticFile(beat.image_path)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${scale.toFixed(
            4
          )}) rotate(${rot.toFixed(2)}deg)`,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(9,13,30,0.78) 0%, rgba(9,13,30,0.16) 24%, rgba(9,13,30,0.04) 56%, rgba(9,13,30,0.22) 78%, rgba(9,13,30,0.84) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// KOMPONEN UTAMA: HYBRID KURZGESAGT RAPID-CUT ENGINE (TIAP ~3 DETIK)
// ---------------------------------------------------------------------------
export const HybridKurzgesagtReels: React.FC<HybridKurzgesagtProps> = ({
  series,
  progressSteps,
  scenes,
  captions,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const nowSec = frame / Math.max(1, fps);
  const totalProgress = clamp(frame / Math.max(1, durationInFrames), 0, 1);

  const activeIdx = Math.max(
    0,
    scenes.findIndex((s) => nowSec >= s.start && nowSec < s.end)
  );
  const activeBeat = scenes[activeIdx] || scenes[scenes.length - 1];
  const prevBeat = activeIdx > 0 ? scenes[activeIdx - 1] : null;

  const beatDurSec = Math.max(0.5, activeBeat.end - activeBeat.start);
  const localSec = Math.max(0, nowSec - activeBeat.start);
  const localFrame = Math.round(localSec * fps);
  const beatProgress = clamp(localSec / beatDurSec, 0, 1);

  const accent = ACCENTS[activeBeat.accent] || ACCENTS.crimson;

  // Transisi cepat 0.45 detik di atas beat sebelumnya (0% layar hitam/keruh)
  const transDur = 0.45;
  const transP = smootherstep(clamp(localSec / transDur, 0, 1));
  const inTransition = Boolean(prevBeat && localSec < transDur);

  let enterStyle: React.CSSProperties = {};
  if (inTransition) {
    if (activeBeat.transition === "iris_wipe") {
      const rPct = interpolate(transP, [0, 1], [6, 125]);
      enterStyle = { clipPath: `circle(${rPct.toFixed(1)}% at 50% 50%)` };
    } else if (activeBeat.transition === "diagonal_wipe") {
      const edge = interpolate(transP, [0, 1], [-30, 135]);
      enterStyle = {
        clipPath: `polygon(0% 0%, ${edge.toFixed(1)}% 0%, ${(edge - 25).toFixed(1)}% 100%, 0% 100%)`,
      };
    } else if (activeBeat.transition === "slide_left") {
      enterStyle = { transform: `translateX(${interpolate(transP, [0, 1], [1080, 0])}px)` };
    } else if (activeBeat.transition === "slide_up") {
      enterStyle = { transform: `translateY(${interpolate(transP, [0, 1], [1920, 0])}px)` };
    } else {
      enterStyle = {
        opacity: transP,
        transform: `scale(${interpolate(transP, [0, 1], [1.12, 1])})`,
      };
    }
  }

  const hudSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 13, stiffness: 215 },
  });

  // Sub-beat stat pill muncul di detik +1.05 untuk perubahan visual tiap ~1.5 detik
  const statDelayFrames = Math.round(1.05 * fps);
  const statSpring = spring({
    frame: Math.max(0, localFrame - statDelayFrames),
    fps,
    config: { damping: 11, stiffness: 230 },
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
    config: { damping: 14, stiffness: 225 },
  });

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

      {scenes.map((sc) => {
        const from = Math.max(0, Math.round(sc.start * fps));
        const dur = Math.max(12, Math.round(Math.min(2.0, sc.end - sc.start) * fps));
        const sfxPath = SFX_FILES[sc.sfx] || SFX_FILES.pop;
        return (
          <Sequence key={sc.id} from={from} durationInFrames={dur}>
            <Audio src={staticFile(sfxPath)} volume={0.26} />
          </Sequence>
        );
      })}

      {/* Underlay beat sebelumnya selama 0.45 detik transisi */}
      {inTransition && prevBeat && (
        <MovingIllustration beat={prevBeat} progress={1.0} localSec={2.5} />
      )}

      {/* Beat aktif */}
      <AbsoluteFill style={enterStyle}>
        <MovingIllustration
          beat={activeBeat}
          progress={beatProgress}
          localSec={localSec}
        />
        <BeatOverlayFx fx={activeBeat.overlay_fx} color={accent.main} t={nowSec} />
      </AbsoluteFill>

      {/* 1. GARIS PROGRES ULTRA-BERSIH DI TEPI ATAS */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 10,
          background: "rgba(9, 13, 30, 0.50)",
        }}
      >
        <div
          style={{
            width: `${totalProgress * 100}%`,
            height: "100%",
            background: `linear-gradient(90deg, #FFD166, ${accent.main}, #06D6A0)`,
          }}
        />
      </div>

      <div
        style={{
          position: "absolute",
          top: 40,
          left: 42,
          right: 42,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span
          style={{
            padding: "6px 16px",
            borderRadius: 999,
            background: "rgba(9, 13, 30, 0.78)",
            fontSize: 18,
            fontWeight: 900,
            letterSpacing: 1.4,
            color: accent.main,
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
            background: "rgba(9, 13, 30, 0.72)",
          }}
        >
          {progressSteps.map((lbl, idx) => (
            <span
              key={idx}
              style={{
                fontSize: 15,
                fontWeight: idx === activeBeat.step_index ? 900 : 600,
                color:
                  idx === activeBeat.step_index
                    ? "#FFD166"
                    : idx < activeBeat.step_index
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

      {/* 2. JUDUL KURZGESAGT TEGAS */}
      <div
        style={{
          position: "absolute",
          top: 118,
          left: 44,
          right: 44,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          transform: `translateY(${interpolate(hudSpring, [0, 1], [-22, 0])}px) scale(${interpolate(
            hudSpring,
            [0, 1],
            [0.93, 1]
          )})`,
          opacity: hudSpring,
        }}
      >
        <div
          style={{
            padding: "7px 24px",
            borderRadius: 999,
            background: accent.main,
            color: accent.fg,
            fontSize: 21,
            fontWeight: 900,
            letterSpacing: 1.7,
            marginBottom: 10,
          }}
        >
          {activeBeat.badge}
        </div>
        <div
          style={{
            fontSize: 52,
            fontWeight: 900,
            textAlign: "center",
            lineHeight: 1.1,
            color: "#FFFFFF",
            textShadow:
              "0 6px 0 rgba(9, 13, 30, 0.92), 3px 3px 0 rgba(9, 13, 30, 0.85), -3px 3px 0 rgba(9, 13, 30, 0.85)",
            maxWidth: 980,
          }}
        >
          {activeBeat.headline}
        </div>
      </div>

      {/* 3. SUB-BEAT STAT PILL (DETIK +1.05) */}
      {activeBeat.stat_pop && localFrame >= statDelayFrames ? (
        <div
          style={{
            position: "absolute",
            top: 312,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              padding: "10px 26px",
              borderRadius: 999,
              background: "#0B1024",
              border: `3px solid ${accent.main}`,
              color: "#FFD166",
              fontSize: 26,
              fontWeight: 900,
              letterSpacing: 1.2,
              transform: `scale(${statSpring}) rotate(-1.5deg)`,
              opacity: statSpring,
            }}
          >
            ⚡ {activeBeat.stat_pop}
          </div>
        </div>
      ) : null}

      {/* 4. SIGNATURE HOST @bekti_2d PNG TRANSPARAN DI PENUTUP */}
      {activeBeat.show_host && (
        <div
          style={{
            position: "absolute",
            bottom: 270,
            left: 26,
            transform: `translateY(${Math.sin(nowSec * 3.4) * 5}px)`,
            opacity: hudSpring,
            pointerEvents: "none",
          }}
        >
          <Img
            src={staticFile("poses/9.png")}
            style={{ height: 280, objectFit: "contain" }}
          />
        </div>
      )}

      {/* 5. SUBTITLE KARAOKE BERSIH ANTI-DEMPET */}
      {activeCaption && (
        <div
          style={{
            position: "absolute",
            bottom: 122,
            left: 48,
            right: 48,
            display: "flex",
            justifyContent: "center",
            transform: `scale(${interpolate(capSpring, [0, 1], [0.92, 1])})`,
          }}
        >
          <div
            style={{
              fontSize: 48,
              fontWeight: 900,
              lineHeight: 1.32,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              rowGap: 10,
              columnGap: 26,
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
                    transform: isSpeaking ? "scale(1.08)" : "scale(1.0)",
                    padding: "0 4px",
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
