import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  OffthreadVideo,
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
  badge: string;
  headline: string;
  metric_value: string;
  metric_label: string;
  accent: string;
  sfx: string;
  character_mode: "hero" | "pip" | "hidden" | string;
  pose: number;
  camera_motion: "zoom_in" | "zoom_out" | "pan_left" | "pan_right" | string;
  asset_path: string;
  asset_kind: "video" | "image" | "none" | string;
  media_duration: number;
}

const ACCENTS: Record<string, { main: string; soft: string; glow: string }> = {
  amber: { main: "#F59E0B", soft: "#FEF3C7", glow: "rgba(245, 158, 11, 0.45)" },
  cyan: { main: "#38BDF8", soft: "#E0F2FE", glow: "rgba(56, 189, 248, 0.45)" },
  emerald: { main: "#10B981", soft: "#D1FAE5", glow: "rgba(16, 185, 129, 0.48)" },
  crimson: { main: "#F43F5E", soft: "#FFE4E6", glow: "rgba(244, 63, 94, 0.48)" },
  gold: { main: "#FACC15", soft: "#FEF9C3", glow: "rgba(250, 204, 21, 0.50)" },
};

const SFX_FILES: Record<string, string> = {
  boom: "sfx/sfx_boom.wav",
  whoosh: "sfx/sfx_whoosh.wav",
  tick: "sfx/sfx_tick.wav",
  ding: "sfx/sfx_ding.wav",
  warning: "sfx/sfx_warning.wav",
  pop: "sfx/sfx_pop.wav",
};

const SceneVisualLayer: React.FC<{
  scene: AutoScene;
  accent: { main: string; soft: string; glow: string };
}> = ({ scene, accent }) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sceneDurFrames = Math.max(15, Math.round((scene.end - scene.start) * fps));
  const p = Math.min(1, localFrame / sceneDurFrames);

  let scale = 1.08;
  let tx = 0;
  if (scene.camera_motion === "zoom_in") {
    scale = interpolate(p, [0, 1], [1.02, 1.15]);
  } else if (scene.camera_motion === "zoom_out") {
    scale = interpolate(p, [0, 1], [1.16, 1.03]);
  } else if (scene.camera_motion === "pan_left") {
    scale = 1.14;
    tx = interpolate(p, [0, 1], [35, -35]);
  } else if (scene.camera_motion === "pan_right") {
    scale = 1.14;
    tx = interpolate(p, [0, 1], [-35, 35]);
  }

  const fade = interpolate(localFrame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const flashOpacity = interpolate(localFrame, [0, 7], [0.22, 0], {
    extrapolateRight: "clamp",
  });

  const loopFrames = Math.max(
    30,
    Math.floor(Math.max(2.0, (scene.media_duration || 6.0) - 0.25) * fps)
  );

  return (
    <AbsoluteFill style={{ opacity: fade, backgroundColor: "#04090F" }}>
      {scene.asset_kind === "video" && scene.asset_path ? (
        <AbsoluteFill
          style={{
            transform: `scale(${scale}) translateX(${tx}px)`,
          }}
        >
          <Loop durationInFrames={loopFrames}>
            <OffthreadVideo
              src={staticFile(scene.asset_path)}
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />
          </Loop>
        </AbsoluteFill>
      ) : scene.asset_kind === "image" && scene.asset_path ? (
        <AbsoluteFill
          style={{
            transform: `scale(${scale}) translateX(${tx}px)`,
          }}
        >
          <Img
            src={staticFile(scene.asset_path)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 42%, ${accent.glow} 0%, #07131E 52%, #020509 100%)`,
          }}
        >
          <AbsoluteFill
            style={{
              backgroundImage: `linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px),
                                linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)`,
              backgroundSize: "72px 72px",
              backgroundPosition: `0px ${(localFrame * 1.4) % 72}px`,
            }}
          />
        </AbsoluteFill>
      )}

      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(2,6,14,0.84) 0%, rgba(2,6,14,0.22) 26%, rgba(2,6,14,0.16) 58%, rgba(2,6,14,0.88) 88%, rgba(2,6,14,0.96) 100%)",
        }}
      />

      <AbsoluteFill
        style={{
          backgroundColor: accent.main,
          opacity: flashOpacity,
          mixBlendMode: "screen",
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

  const scenes = (timelineData.scenes || []) as AutoScene[];
  const captions = (timelineData.captions || []) as CaptionChunk[];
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
        backgroundColor: "#020509",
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
            <SceneVisualLayer scene={sc} accent={scAccent} />
            <Audio src={staticFile(sfxPath)} volume={0.34} />
          </Sequence>
        );
      })}

      {/* 1. BILAH SKALA PROGRES KONTEKSTUAL ATAS (ALA VIDEO REFERENSI) */}
      <div
        style={{
          position: "absolute",
          top: 52,
          left: 44,
          right: 44,
          padding: "18px 24px 20px 24px",
          borderRadius: 24,
          background: "rgba(6, 12, 22, 0.72)",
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

      {/* 2. CALLOUT HEADLINE & ANGKA STAT MINIMALIS */}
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
            transform: `translateY(${interpolate(hudSpring, [0, 1], [-26, 0])}px)`,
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
              textShadow: "0 6px 24px rgba(0,0,0,0.92)",
              maxWidth: 940,
            }}
          >
            {activeScene.headline}
          </div>

          {activeScene.metric_value ? (
            <div
              style={{
                marginTop: 22,
                padding: "16px 34px",
                borderRadius: 24,
                background: "rgba(6, 14, 24, 0.76)",
                border: `2px solid ${accent.main}`,
                backdropFilter: "blur(16px)",
                boxShadow: `0 16px 40px rgba(0,0,0,0.55), 0 0 28px ${accent.glow}`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              <div
                style={{
                  fontSize: 66,
                  fontWeight: 900,
                  color: "#FACC15",
                  lineHeight: 1.0,
                }}
              >
                {activeScene.metric_value}
              </div>
              {activeScene.metric_label ? (
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 22,
                    fontWeight: 700,
                    color: accent.soft,
                    letterSpacing: 1.2,
                  }}
                >
                  {activeScene.metric_label}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {/* 3. KARAKTER @bekti_2d MODE SMART PiP */}
      {activeScene && activeScene.character_mode === "hero" && (
        <div
          style={{
            position: "absolute",
            bottom: 295,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            transform: `translateY(${interpolate(pipSpring, [0, 1], [60, 0])}px)`,
            opacity: pipSpring,
          }}
        >
          <Img
            src={staticFile(`poses/${activeScene.pose}.png`)}
            style={{
              height: 620,
              objectFit: "contain",
              filter: "drop-shadow(0 20px 36px rgba(0,0,0,0.8))",
            }}
          />
        </div>
      )}

      {activeScene && activeScene.character_mode === "pip" && (
        <div
          style={{
            position: "absolute",
            bottom: 318,
            left: 44,
            width: 228,
            height: 228,
            borderRadius: 34,
            overflow: "hidden",
            background:
              "radial-gradient(circle at 50% 35%, rgba(16,185,129,0.28) 0%, rgba(4,10,18,0.88) 100%)",
            border: `3px solid ${accent.main}`,
            boxShadow: `0 16px 38px rgba(0,0,0,0.68), 0 0 24px ${accent.glow}`,
            transform: `translateX(${interpolate(pipSpring, [0, 1], [-120, 0])}px) scale(${interpolate(pipSpring, [0, 1], [0.85, 1])})`,
            opacity: pipSpring,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
          }}
        >
          <Img
            src={staticFile(`poses/${activeScene.pose}.png`)}
            style={{
              height: 238,
              objectFit: "contain",
              transform: "translateY(14px)",
            }}
          />
        </div>
      )}

      {/* 4. SUBTITLE KARAOKE PENDEK 1-2 BARIS SINKRON PRESISI WHISPER AI */}
      {activeCaption && (
        <div
          style={{
            position: "absolute",
            bottom: 120,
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
              background: "rgba(4, 8, 15, 0.84)",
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
                gap: "4px 12px",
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
                      transform: isSpeaking ? "scale(1.08)" : "scale(1.0)",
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
