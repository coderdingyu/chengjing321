import { useState } from "react";
import {
  InterviewerAvatar,
  useAvatarMode,
  type AvatarMode,
} from "../avatar/InterviewerAvatar";
import "./avatar.css";
import "./avatarModel.css";

export { InterviewerAvatar, useAvatarMode, type AvatarMode };

export const avatars = [
  {
    id: "lin",
    name: "林知",
    description: "短发 · 奶油白职业装",
    realisticDescription: "实拍真人 · 亲和女面试官",
    color: "#FF7A59",
    portrait: "/avatars/cartoon-v1/lin-thumb.webp",
    portraitFull: "/avatars/cartoon-v1/lin.png",
    realisticPortrait: "/avatars/realistic/lin.png",
    vrmUrl: "/avatars/vrm/lin.vrm",
  },
  {
    id: "shen",
    name: "沈言",
    description: "短发 · 雾蓝衬衫西装",
    realisticDescription: "实拍真人 · 严谨男面试官",
    color: "#4AA3E8",
    portrait: "/avatars/cartoon-v1/shen-thumb.webp",
    portraitFull: "/avatars/cartoon-v1/shen.png",
    realisticPortrait: "/avatars/realistic/shen.png",
    vrmUrl: "/avatars/vrm/shen.vrm",
  },
  {
    id: "lu",
    name: "陆遥",
    description: "干练 · 商务主管风",
    realisticDescription: "实拍真人 · 干练女主管",
    color: "#2FBF8F",
    portrait: "/avatars/cartoon-v1/lu-thumb.webp",
    portraitFull: "/avatars/cartoon-v1/lu.png",
    realisticPortrait: "/avatars/realistic/lu.png",
    vrmUrl: "/avatars/vrm/lu.vrm",
  },
] as const;

export type AvatarId = (typeof avatars)[number]["id"];

export function useAvatar() {
  const [id, setId] = useState<AvatarId>(() => {
    try {
      const saved = localStorage.getItem("interview-avatar");
      return avatars.find((a) => a.id === saved)?.id || "lin";
    } catch {
      return "lin";
    }
  });
  return [
    id,
    (next: AvatarId) => {
      setId(next);
      try {
        localStorage.setItem("interview-avatar", next);
      } catch {
        /* ignore */
      }
    },
  ] as const;
}

export function AvatarPicker({
  value,
  onChange,
}: {
  value: AvatarId;
  onChange: (id: AvatarId) => void;
}) {
  const { mode } = useAvatarMode();
  const useRealistic = mode === "webrtc";
  return (
    <div className="av-picker" role="group" aria-label="选择面试官形象">
      {avatars.map((a) => {
        const primarySrc = useRealistic ? a.realisticPortrait : a.portrait;
        return (
          <button
            type="button"
            key={a.id}
            aria-pressed={value === a.id}
            onClick={() => onChange(a.id)}
            style={{ "--av-color": a.color } as React.CSSProperties}
          >
            <img
              src={primarySrc}
              alt=""
              loading="lazy"
              decoding="async"
              style={useRealistic ? { objectFit: "cover", objectPosition: "center top" } : undefined}
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.src.endsWith(a.portraitFull)) {
                  img.src = a.portraitFull;
                }
              }}
            />
            <span>
              <strong>{a.name}</strong>
              <small>{useRealistic ? a.realisticDescription : a.description}</small>
            </span>
            <i aria-hidden="true">{value === a.id ? "✓" : "+"}</i>
          </button>
        );
      })}
    </div>
  );
}

/**
 * 兼容旧版调用方的统一虚拟面试官入口：
 * 自动支持「温暖教练声波光球」与「3D VRM 实时口型形象」一键无缝切换。
 */
export function Avatar({
  id,
  state = "idle",
  nextId,
  paused = false,
  speakerAnalyser = null,
  micAnalyser = null,
  simulatedSpeaking = false,
  mode,
  onModeChange,
}: {
  id: AvatarId;
  state?: string;
  nextId?: AvatarId;
  paused?: boolean;
  speakerAnalyser?: AnalyserNode | null;
  micAnalyser?: AnalyserNode | null;
  simulatedSpeaking?: boolean;
  mode?: AvatarMode;
  onModeChange?: (mode: AvatarMode) => void;
}) {
  return (
    <InterviewerAvatar
      avatarId={id}
      state={state}
      nextAvatarId={nextId}
      paused={paused}
      speakerAnalyser={speakerAnalyser}
      micAnalyser={micAnalyser}
      simulatedSpeaking={simulatedSpeaking}
      mode={mode}
      onModeChange={onModeChange}
      className="av-stage av-companion"
    />
  );
}
