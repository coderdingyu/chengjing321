export type InterviewStyle = "gentle" | "strict" | "rigorous";
export type RoundConfig = { round: number; roleId: string; avatarId: "lin" | "shen" | "lu"; style: InterviewStyle; voices: Record<string, string> };
export type InterviewerProfile = RoundConfig & { avatarName: string; roleName: string; styleName: string; focus: string; gender: string };
export type VoiceConfig = { configured: boolean; provider: string; providerName: string; model: string; inputSampleRate: number; autoOpening: boolean; note: string; voices: { id: string; name: string }[] };
export type InterviewCatalog = { personas: { id: string; name: string; focus: string }[]; modes: { id: string; name: string }[]; styles: { id: InterviewStyle; name: string; description: string }[]; roundDefaults: RoundConfig[] };
export const roundNames = ["一面", "二面", "三面"];
export const roundFocus = ["简历、本人贡献与岗位基础", "复杂决策、风险与验证", "岗位动机、成长与反问"];
export function selectedRounds(mode: string) { return mode === "ALL" ? [1, 2, 3] : [mode === "FIRST" ? 1 : mode === "SECOND" ? 2 : 3]; }
export function recommendedVoices(avatar: RoundConfig["avatarId"]) { return { stepfun: avatar === "shen" ? "wenrounansheng" : avatar === "lu" ? "zhixingjiejie" : "linjiajiejie", openai: avatar === "shen" ? "cedar" : avatar === "lu" ? "coral" : "marin", "qwen-live": "Tina" }; }
export function withAvatar(value: RoundConfig, avatarId: RoundConfig["avatarId"]): RoundConfig {
  const old = recommendedVoices(value.avatarId), next = recommendedVoices(avatarId);
  const voices = { ...value.voices };
  for (const provider of Object.keys(next) as (keyof typeof next)[]) if (!voices[provider] || voices[provider] === old[provider]) voices[provider] = next[provider];
  return { ...value, avatarId, voices };
}
