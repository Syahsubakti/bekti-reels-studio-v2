import React from "react";
import { Composition } from "remotion";
import timelineData from "./data/timeline.json";
import { BektiAutoReels } from "./BektiAutoReels";

const FPS = Number(timelineData.fps) || 30;
const DURATION_SEC = Math.max(5, Number(timelineData.duration_seconds) || 10);

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="BektiAutoReels"
      component={BektiAutoReels}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={Math.ceil(DURATION_SEC * FPS)}
    />
  );
};
