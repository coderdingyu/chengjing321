export {
  VISEMES,
  emptyVisemes,
  silentFrame,
  frameFromBands,
  FeatureExtractor,
  LipSmoother,
  SpeechSimulator,
  createSpeakerBus,
  createMicAnalyser,
  type VisemeKey,
  type VisemeWeights,
  type AudioFeatureFrame,
  type FeatureReadOptions,
  type SpeakerBusTap,
} from "./audio";

export {
  WarmVoiceOrb,
  type OrbState,
  type OrbTheme,
  type WarmOrbUpdateInput,
} from "./warm-orb";

export {
  InterviewerAvatar,
  useAvatarMode,
  normalizeAvatarState,
  INTERVIEWER_VRM_URLS,
  AVATAR_MODE_STORAGE_KEY,
  type AvatarMode,
  type AvatarKind,
  type PresetAvatarId,
  type CoreAvatarState,
  type AvatarModeControls,
  type UseAvatarModeResult,
  type InterviewerAvatarProps,
} from "./InterviewerAvatar";

export {
  useInterviewerSpeech,
  SPEECH_PREF_KEY,
  type SpeakOptions,
  type UseInterviewerSpeechOptions,
  type UseInterviewerSpeechResult,
} from "./useInterviewerSpeech";

export {
  DeviceCheckModal,
  DeviceCheckPanel,
  PREFERRED_MIC_STORAGE_KEY,
  type DeviceCheckResult,
  type DeviceCheckPanelProps,
  type DeviceCheckModalProps,
} from "./DeviceCheckModal";

export type { InterviewerBehaviorCue } from "./vrm-avatar";
export type { WebRtcAvatarConfig } from "./webrtc-avatar";
