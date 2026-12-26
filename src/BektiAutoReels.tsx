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
import timelineData from "./data/timeline.json";

interface WordTiming {
  word: string;
  start: number;
  end: number;
}

interface CaptionChunk {
  start: number;
  end: number;
  words: WordTiming[];
}

interface AutoScene {
  id: number;
  start: number;
  end: number;
  step_index: number;
  layout?: "vector_stage" | "compare_split" | "gauge_meter" | "checklist_steps" | string;
  badge: string;
  headline: string;
  metric_value?: string;
  metric_label?: string;
  compare_left?: string;
  compare_right?: string;
  meter_label?: string;
  meter_value?: string;
  meter_percent?: number;
  points?: string[];
  accent: string;
  motion_style?: "float" | "pulse" | "sway" | "bounce" | "orbit" | string;
  sfx: string;
  character_mode: "hero" | "pip" | "hidden" | string;
  pose: number;
  svg_bg?: string;
  svg_main?: string;
  svg_fx?: string;
}

const ACCENTS: Record<
  string,
  { main: string; soft: string; glow: string; bgTop: string; bgMid: string }
> = {
  amber: {
    main: "#F59E0B",
    soft: "#FEF3C7",
    glow: "rgba(245, 158, 11, 0.36)",
    bgTop: "#1C1306",
    bgMid: "#0B1120",
  },
  cyan: {
    main: "#38BDF8",
    soft: "#E0F2FE",
    glow: "rgba(56, 189, 248, 0.36)",
    bgTop: "#061B2E",
    bgMid: "#071022",
  },
  emerald: {
    main: "#10B981",
    soft: "#D1FAE5",
    glow: "rgba(16, 185, 129, 0.36)",
    bgTop: "#051F1B",
    bgMid: "#071220",
  },
  crimson: {
    main: "#F43F5E",
    soft: "#FFE4E6",
    glow: "rgba(244, 63, 94, 0.36)",
    bgTop: "#240814",
    bgMid: "#0C0E1D",
  },
  gold: {
    main: "#FACC15",
    soft: "#FEF9C3",
    glow: "rgba(250, 204, 21, 0.38)",
    bgTop: "#1F1906",
    bgMid: "#0B1120",
  },
};

const SFX_FILES: Record<string, string> = {
  boom: "sfx/sfx_boom.wav",
  whoosh: "sfx/sfx_whoosh.wav",
  tick: "sfx/sfx_tick.wav",
  ding: "sfx/sfx_ding.wav",
  warning: "sfx/sfx_warning.wav",
  pop: "sfx/sfx_pop.wav",
};

const AMBIENT_DOTS = [
  { x: 110, y: 310, r: 5, speed: 0.7, phase: 0.2 },
  { x: 940, y: 360, r: 7, speed: 0.9, phase: 1.4 },
  { x: 180, y: 740, r: 6, speed: 0.6, phase: 2.5 },
  { x: 890, y: 780, r: 5, speed: 1.1, phase: 0.9 },
  { x: 140, y: 1180, r: 8, speed: 0.8, phase: 3.1 },
  { x: 920, y: 1120, r: 6, speed: 0.75, phase: 4.2 },
  { x: 520, y: 460, r: 4, speed: 1.0, phase: 1.9 },
  { x: 760, y: 520, r: 5, speed: 0.85, phase: 5.0 },
  { x: 310, y: 1020, r: 4, speed: 0.95, phase: 2.1 },
  { x: 780, y: 1290, r: 7, speed: 0.65, phase: 3.8 },
];

const VectorSceneStage: React.FC<{
  scene: AutoScene;
  accent: { main: string; soft: string; glow: string; bgTop: string; bgMid: string };
}> = ({ scene, accent }) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = localFrame / Math.max(1, fps);

  const fadeIn = interpolate(localFrame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const flashOpacity = interpolate(localFrame, [0, 8], [0.2, 0], {
    extrapolateRight: "clamp",
  });

  const enterSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 14, stiffness: 150, mass: 0.85 },
  });

  const fxSpring = spring({
    frame: Math.max(0, localFrame - 6),
    fps,
    config: { damping: 16, stiffness: 130 },
  });

  // Gerak utama vektor 2D sinkron frame-by-frame
  const motion = scene.motion_style || "float";
  let mainTx = 0;
  let mainTy = 0;
  let mainRot = 0;
  let mainScale = 1.0;

  if (motion === "float") {
    mainTy = Math.sin(t * 2.1) * 14;
    mainRot = Math.sin(t * 1.3) * 2.2;
  } else if (motion === "pulse") {
    mainScale = 1.0 + Math.sin(t * 3.0) * 0.048;
    mainTy = Math.sin(t * 1.5) * 6;
  } else if (motion === "sway") {
    mainRot = Math.sin(t * 2.0) * 4.5;
    mainTx = Math.sin(t * 2.0) * 10;
  } else if (motion === "bounce") {
    mainTy = -Math.abs(Math.sin(t * 2.8)) * 20;
    mainScale = 1.0 + Math.abs(Math.sin(t * 2.8)) * 0.03;
  } else if (motion === "orbit") {
    mainTx = Math.cos(t * 1.8) * 14;
    mainTy = Math.sin(t * 1.8) * 12;
  }

  // Lapisan latar & efek bergerak independen
  const bgScale = 1.0 + Math.sin(t * 1.1) * 0.035;
  const bgRot = Math.sin(t * 0.6) * 3.0;
  const fxTy = Math.sin(t * 3.2 + 0.8) * 16;
  const fxTx = Math.cos(t * 2.2) * 8;
  const fxOpacity = 0.82 + Math.sin(t * 3.6) * 0.18;

  const layout = scene.layout || "vector_stage";
  const hasLowerWidget =
    layout === "compare_split" ||
    layout === "gauge_meter" ||
    layout === "checklist_steps" ||
    Boolean(scene.metric_value);

  const stageSize =
    layout === "checklist_steps"
      ? 430
      : hasLowerWidget
      ? 490
      : 640;

  const stageTop =
    layout === "checklist_steps"
      ? 435
      : hasLowerWidget
      ? 445
      : 525;

  const meterProgress = spring({
    frame: Math.max(0, localFrame - 10),
    fps,
    config: { damping: 18, stiffness: 90 },
  });

  const targetPct = Math.max(5, Math.min(100, scene.meter_percent || 70));
  const animatedPct = interpolate(meterProgress, [0, 1], [0, targetPct]);

  return (
    <AbsoluteFill style={{ opacity: fadeIn }}>
      {/* Latar atmosfer sains 2D bersih */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 44%, ${accent.glow} 0%, ${accent.bgTop} 36%, ${accent.bgMid} 74%, #030712 100%)`,
        }}
      />

      {/* Pola titik halus bergerak */}
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(rgba(255,255,255,0.09) 1.5px, transparent 1.5px)`,
          backgroundSize: "48px 48px",
          backgroundPosition: `${(localFrame * 0.35) % 48}px ${(localFrame * 0.55) % 48}px`,
          opacity: 0.65,
        }}
      />

      {/* Partikel bokeh melayang */}
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        {AMBIENT_DOTS.map((d, idx) => {
          const dy = Math.sin(t * d.speed + d.phase) * 24;
          const dx = Math.cos(t * d.speed * 0.7 + d.phase) * 14;
          const op = 0.22 + (Math.sin(t * 2.0 + d.phase) + 1) * 0.22;
          return (
            <div
              key={idx}
              style={{
                position: "absolute",
                left: d.x + dx,
                top: d.y + dy,
                width: d.r * 2,
                height: d.r * 2,
                borderRadius: "50%",
                backgroundColor: idx % 2 === 0 ? accent.soft : accent.main,
                opacity: op,
                boxShadow: `0 0 ${d.r * 3}px ${accent.main}`,
              }}
            />
          );
        })}
      </AbsoluteFill>

      {/* PANGGUNG ANIMASI VEKTOR 2D 3-LAPIS */}
      <div
        style={{
          position: "absolute",
          top: stageTop,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            position: "relative",
            width: stageSize,
            height: stageSize,
          }}
        >
          {/* Halo cahaya lembut di belakang objek vektor */}
          <div
            style={{
              position: "absolute",
              inset: 40,
              borderRadius: "50%",
              background: `radial-gradient(circle, ${accent.glow} 0%, rgba(0,0,0,0) 70%)`,
              transform: `scale(${bgScale})`,
            }}
          />

          {/* Lapis 1: Background SVG */}
          {scene.svg_bg ? (
            <svg
              viewBox="0 0 800 800"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                transform: `scale(${interpolate(enterSpring, [0, 1], [0.82, 1]) * bgScale}) rotate(${bgRot}deg)`,
                opacity: enterSpring,
              }}
              dangerouslySetInnerHTML={{ __html: scene.svg_bg }}
            />
          ) : null}

          {/* Lapis 2: Objek Utama Vektor 2D */}
          {scene.svg_main ? (
            <svg
              viewBox="0 0 800 800"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                transform: `translate(${mainTx}px, ${
                  mainTy + interpolate(enterSpring, [0, 1], [54, 0])
                }px) scale(${interpolate(enterSpring, [0, 1], [0.68, 1]) * mainScale}) rotate(${mainRot}deg)`,
                opacity: enterSpring,
                filter: "drop-shadow(0 18px 28px rgba(0,0,0,0.55))",
              }}
              dangerouslySetInnerHTML={{ __html: scene.svg_main }}
            />
          ) : null}

          {/* Lapis 3: Efek Partikel / Uap / Gelembung Independen */}
          {scene.svg_fx ? (
            <svg
              viewBox="0 0 800 800"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                transform: `translate(${fxTx}px, ${fxTy}px) scale(${interpolate(
                  fxSpring,
                  [0, 1],
                  [0.75, 1]
                )})`,
                opacity: fxSpring * fxOpacity,
              }}
              dangerouslySetInnerHTML={{ __html: scene.svg_fx }}
            />
          ) : null}
        </div>
      </div>

      {/* WIDGET INFOGRAFIS DINAMIS SESUAI LAYOUT ADEGAN */}
      {layout === "compare_split" && scene.compare_left && scene.compare_right ? (
        <div
          style={{
            position: "absolute",
            top: 970,
            left: 52,
            right: 52,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 18,
            transform: `translateY(${interpolate(fxSpring, [0, 1], [32, 0])}px)`,
            opacity: fxSpring,
          }}
        >
          <div
            style={{
              flex: 1,
              padding: "22px 20px",
              borderRadius: 24,
              background: "rgba(244, 63, 94, 0.16)",
              border: "2px solid rgba(244, 63, 94, 0.65)",
              backdropFilter: "blur(12px)",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: "#FDA4AF", letterSpacing: 1.2 }}>
              SEBELUM / MITOS
            </div>
            <div style={{ marginTop: 8, fontSize: 28, fontWeight: 900, color: "#FFFFFF", lineHeight: 1.2 }}>
              {scene.compare_left}
            </div>
          </div>

          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: "50%",
              background: "linear-gradient(135deg, #F59E0B, #FACC15)",
              color: "#030712",
              fontSize: 26,
              fontWeight: 900,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: "0 0 28px rgba(250, 204, 21, 0.55)",
            }}
          >
            VS
          </div>

          <div
            style={{
              flex: 1,
              padding: "22px 20px",
              borderRadius: 24,
              background: "rgba(16, 185, 129, 0.16)",
              border: "2px solid rgba(16, 185, 129, 0.72)",
              backdropFilter: "blur(12px)",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 800, color: "#6EE7B7", letterSpacing: 1.2 }}>
              REALITA / FAKTA
            </div>
            <div style={{ marginTop: 8, fontSize: 28, fontWeight: 900, color: "#FFFFFF", lineHeight: 1.2 }}>
              {scene.compare_right}
            </div>
          </div>
        </div>
      ) : null}

      {layout === "gauge_meter" && scene.meter_value ? (
        <div
          style={{
            position: "absolute",
            top: 970,
            left: 84,
            right: 84,
            padding: "24px 32px",
            borderRadius: 26,
            background: "rgba(8, 15, 29, 0.78)",
            border: `2px solid ${accent.main}`,
            backdropFilter: "blur(14px)",
            boxShadow: `0 18px 40px rgba(0,0,0,0.45), 0 0 24px ${accent.glow}`,
            transform: `translateY(${interpolate(fxSpring, [0, 1], [32, 0])}px)`,
            opacity: fxSpring,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              marginBottom: 14,
            }}
          >
            <span style={{ fontSize: 22, fontWeight: 800, color: accent.soft, letterSpacing: 1.2 }}>
              {scene.meter_label || "INDIKATOR SAINS"}
            </span>
            <span style={{ fontSize: 48, fontWeight: 900, color: "#FACC15", lineHeight: 1 }}>
              {scene.meter_value}
            </span>
          </div>
          <div
            style={{
              width: "100%",
              height: 22,
              borderRadius: 999,
              background: "rgba(255,255,255,0.14)",
              overflow: "hidden",
              padding: 3,
            }}
          >
            <div
              style={{
                width: `${animatedPct}%`,
                height: "100%",
                borderRadius: 999,
                background: `linear-gradient(90deg, ${accent.main}, #FACC15)`,
                boxShadow: `0 0 18px ${accent.main}`,
              }}
            />
          </div>
        </div>
      ) : null}

      {layout === "checklist_steps" && scene.points && scene.points.length > 0 ? (
        <div
          style={{
            position: "absolute",
            top: 895,
            left: 72,
            right: 72,
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {scene.points.slice(0, 3).map((pt, idx) => {
            const itemSpring = spring({
              frame: Math.max(0, localFrame - (8 + idx * 14)),
              fps,
              config: { damping: 16, stiffness: 140 },
            });
            return (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 18,
                  padding: "16px 24px",
                  borderRadius: 20,
                  background: "rgba(8, 16, 30, 0.80)",
                  border: `1.5px solid ${accent.main}`,
                  backdropFilter: "blur(12px)",
                  transform: `translateX(${interpolate(itemSpring, [0, 1], [-45, 0])}px)`,
                  opacity: itemSpring,
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: accent.main,
                    color: "#030712",
                    fontSize: 22,
                    fontWeight: 900,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </div>
                <div style={{ fontSize: 27, fontWeight: 800, color: "#FFFFFF", lineHeight: 1.2 }}>
                  {pt}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {layout === "vector_stage" && scene.metric_value ? (
        <div
          style={{
            position: "absolute",
            top: 985,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            transform: `translateY(${interpolate(fxSpring, [0, 1], [28, 0])}px)`,
            opacity: fxSpring,
          }}
        >
          <div
            style={{
              padding: "16px 38px",
              borderRadius: 24,
              background: "rgba(8, 15, 29, 0.82)",
              border: `2px solid ${accent.main}`,
              backdropFilter: "blur(14px)",
              boxShadow: `0 16px 36px rgba(0,0,0,0.5), 0 0 24px ${accent.glow}`,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div style={{ fontSize: 58, fontWeight: 900, color: "#FACC15", lineHeight: 1.0 }}>
              {scene.metric_value}
            </div>
            {scene.metric_label ? (
              <div
                style={{
                  marginTop: 6,
                  fontSize: 21,
                  fontWeight: 800,
                  color: accent.soft,
                  letterSpacing: 1.2,
                }}
              >
                {scene.metric_label}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Kilatan transisi singkat antar adegan */}
      <AbsoluteFill
        style={{
          backgroundColor: accent.main,
          opacity: flashOpacity,
          mixBlendMode: "screen",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

export const BektiAutoReels: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const nowSec = frame / fps;
  const totalProgress = Math.min(1, frame / Math.max(1, durationInFrames));

  const scenes = ((timelineData.scenes || []) as unknown) as AutoScene[];
  const captions = ((timelineData.captions || []) as unknown) as CaptionChunk[];
  const steps = (timelineData.progress_steps || [
    "MITOS",
    "ANALOGI",
    "SAINS",
    "FAKTA",
    "SOLUSI",
  ]) as string[];

  const activeScene =
    scenes.find((s) => nowSec >= s.start && nowSec < s.end) ||
    scenes[scenes.length - 1];

  const accent = ACCENTS[activeScene?.accent || "emerald"] || ACCENTS.emerald;
  const sceneStartFrame = Math.floor((activeScene?.start || 0) * fps);
  const localFrame = Math.max(0, frame - sceneStartFrame);

  const hudSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 15, stiffness: 170, mass: 0.8 },
  });

  const pipSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 18, stiffness: 145 },
  });

  const activeCaption = captions.find(
    (c) => nowSec >= c.start - 0.06 && nowSec <= c.end + 0.14
  );

  const stepCount = Math.max(2, steps.length);
  const dotPct = totalProgress * 100;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#030712",
        fontFamily: "'Segoe UI', Inter, system-ui, -apple-system, sans-serif",
        color: "#FFFFFF",
        overflow: "hidden",
      }}
    >
      <Audio src={staticFile("audio.mp3")} volume={1.0} />

      <Loop durationInFrames={Math.round(20 * fps)}>
        <Audio src={staticFile("sfx/bgm_ambient.wav")} volume={0.14} />
      </Loop>

      {scenes.map((sc) => {
        const from = Math.max(0, Math.round(sc.start * fps));
        const dur = Math.max(10, Math.round((sc.end - sc.start) * fps));
        const scAccent = ACCENTS[sc.accent] || ACCENTS.emerald;
        const sfxPath = SFX_FILES[sc.sfx] || SFX_FILES.whoosh;
        return (
          <Sequence key={sc.id} from={from} durationInFrames={dur}>
            <VectorSceneStage scene={sc} accent={scAccent} />
            <Audio src={staticFile(sfxPath)} volume={0.34} />
          </Sequence>
        );
      })}

      {/* 1. BILAH SKALA PROGRES KONTEKSTUAL ATAS */}
      <div
        style={{
          position: "absolute",
          top: 50,
          left: 44,
          right: 44,
          padding: "18px 24px 20px 24px",
          borderRadius: 24,
          background: "rgba(6, 12, 24, 0.76)",
          border: "1px solid rgba(255,255,255,0.16)",
          backdropFilter: "blur(16px)",
          boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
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
              color: accent.main,
            }}
          >
            ● {timelineData.series}
          </span>
          <span
            style={{
              fontSize: 19,
              fontWeight: 700,
              color: "#CBD5E1",
              letterSpacing: 1.2,
            }}
          >
            {timelineData.topic_title}
          </span>
        </div>

        <div style={{ position: "relative", height: 22, display: "flex", alignItems: "center" }}>
          <div
            style={{
              width: "100%",
              height: 5,
              borderRadius: 99,
              background: "rgba(255,255,255,0.20)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${dotPct}%`,
                height: "100%",
                background: `linear-gradient(90deg, #10B981, ${accent.main}, #FACC15)`,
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
              background: "#FACC15",
              border: "3px solid #04090F",
              boxShadow: "0 0 18px #FACC15",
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
            const isActive = idx === (activeScene?.step_index ?? 0);
            const isPassed = idx < (activeScene?.step_index ?? 0);
            return (
              <span
                key={idx}
                style={{
                  fontSize: 18,
                  fontWeight: isActive ? 900 : 600,
                  color: isActive ? "#FACC15" : isPassed ? "#E2E8F0" : "#64748B",
                  letterSpacing: 0.8,
                  textAlign: idx === 0 ? "left" : idx === stepCount - 1 ? "right" : "center",
                }}
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>

      {/* 2. CALLOUT BADGE & HEADLINE ATAS */}
      {activeScene && (
        <div
          style={{
            position: "absolute",
            top: 222,
            left: 48,
            right: 48,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            transform: `translateY(${interpolate(hudSpring, [0, 1], [-24, 0])}px)`,
            opacity: hudSpring,
          }}
        >
          <div
            style={{
              padding: "8px 22px",
              borderRadius: 999,
              background: accent.main,
              color: "#030A10",
              fontSize: 22,
              fontWeight: 900,
              letterSpacing: 1.6,
              marginBottom: 14,
              boxShadow: `0 6px 24px ${accent.glow}`,
            }}
          >
            {activeScene.badge}
          </div>

          <div
            style={{
              fontSize: 48,
              fontWeight: 900,
              textAlign: "center",
              lineHeight: 1.15,
              color: "#FFFFFF",
              textShadow: "0 6px 24px rgba(0,0,0,0.85)",
              maxWidth: 940,
            }}
          >
            {activeScene.headline}
          </div>
        </div>
      )}

      {/* 3. KARAKTER @bekti_2d PNG TRANSPARAN MURNI (TANPA KOTAK) */}
      {activeScene && activeScene.character_mode === "hero" && (
        <div
          style={{
            position: "absolute",
            bottom: 290,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            transform: `translateY(${interpolate(pipSpring, [0, 1], [60, 0])}px)`,
            opacity: pipSpring,
            pointerEvents: "none",
          }}
        >
          <Img
            src={staticFile(`poses/${activeScene.pose}.png`)}
            style={{
              height: 540,
              objectFit: "contain",
              filter: "drop-shadow(0 20px 36px rgba(0,0,0,0.85))",
            }}
          />
        </div>
      )}

      {activeScene && activeScene.character_mode === "pip" && (
        <div
          style={{
            position: "absolute",
            bottom: 295,
            left: 26,
            transform: `translateX(${interpolate(pipSpring, [0, 1], [-100, 0])}px) scale(${interpolate(
              pipSpring,
              [0, 1],
              [0.9, 1]
            )})`,
            opacity: pipSpring,
            pointerEvents: "none",
          }}
        >
          <Img
            src={staticFile(`poses/${activeScene.pose}.png`)}
            style={{
              height: 310,
              objectFit: "contain",
              filter: "drop-shadow(0 14px 26px rgba(0,0,0,0.88))",
            }}
          />
        </div>
      )}

      {/* 4. SUBTITLE KARAOKE PENDEK 1-2 BARIS SINKRON PRESISI WHISPER AI */}
      {activeCaption && (
        <div
          style={{
            position: "absolute",
            bottom: 112,
            left: 44,
            right: 44,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              padding: "20px 30px",
              borderRadius: 24,
              background: "rgba(4, 8, 15, 0.86)",
              border: "1.5px solid rgba(255,255,255,0.16)",
              boxShadow: "0 16px 42px rgba(0,0,0,0.72)",
              maxWidth: 960,
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 42,
                fontWeight: 900,
                lineHeight: 1.32,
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
                        ? "#FACC15"
                        : isSpoken
                        ? "#FFFFFF"
                        : "#CBD5E1",
                      transform: isSpeaking ? "scale(1.04)" : "scale(1.0)",
                      textShadow: isSpeaking
                        ? "0 0 18px rgba(250,204,21,0.75)"
                        : "0 2px 6px rgba(0,0,0,0.9)",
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
