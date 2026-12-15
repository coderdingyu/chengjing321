import { AvatarPicker, avatars, useAvatarMode } from "./Avatar";
import { VoicePreview } from "./VoicePreview";
import {
  type RoundConfig,
  type InterviewCatalog,
  type VoiceConfig,
  roundFocus,
  roundNames,
  withAvatar,
} from "./interviewerProfiles";

export function RoundInterviewerCard({
  value,
  onChange,
  catalog,
  voiceConfig,
  onPreview,
  disabled,
  onSpeakerAnalyser,
  onPlayingChange,
}: {
  value: RoundConfig;
  onChange: (value: RoundConfig) => void;
  catalog: InterviewCatalog;
  voiceConfig?: VoiceConfig;
  onPreview?: () => void;
  disabled?: boolean;
  onSpeakerAnalyser?: (analyser: AnalyserNode | null) => void;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const actor = avatars.find((a) => a.id === value.avatarId) || avatars[0];
  const { mode: avatarMode } = useAvatarMode();
  const actorThumb = avatarMode === "webrtc" ? actor.realisticPortrait : actor.portrait;
  const voice = voiceConfig ? value.voices[voiceConfig.provider] || "" : "";

  return (
    <section
      className="rounded-xl3 border border-line bg-surface p-4 sm:p-5 shadow-soft transition-colors hover:border-coral-200"
      aria-label={`${roundNames[value.round - 1]}面试官配置`}
      onFocus={onPreview}
    >
      <div className="flex items-center gap-3 mb-3">
        <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-full bg-coral-50 text-coral-700 text-[11px] font-semibold tracking-wide">
          ROUND 0{value.round}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-ink leading-snug">
            {roundNames[value.round - 1]}
          </h3>
          <p className="text-[12px] text-ink-3 truncate">{roundFocus[value.round - 1]}</p>
        </div>
        {onPreview && (
          <button
            type="button"
            className="w-11 h-11 rounded-2xl overflow-hidden border border-line bg-cream shrink-0 hover:border-coral-300 transition"
            onClick={onPreview}
            aria-label={`在舞台预览${actor.name}`}
            title={`预览${actor.name}`}
          >
            <img
              src={actorThumb}
              alt={actor.name}
              className="w-full h-full object-cover object-top"
            />
          </button>
        )}
      </div>

      <fieldset disabled={disabled} className="space-y-3 border-0 p-0 m-0 min-w-0">
        <legend className="sr-only">独立配置本轮人物、职责、性格和声音</legend>

        <AvatarPicker
          value={value.avatarId}
          onChange={(avatarId) => onChange(withAvatar(value, avatarId))}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-[12.5px] font-medium text-ink-2">
            <span className="block mb-1">面试官职责</span>
            <select
              aria-label={`${roundNames[value.round - 1]}面试官职责`}
              value={value.roleId}
              onChange={(e) => onChange({ ...value, roleId: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-line bg-cream/60 text-ink text-[13px] outline-none focus:border-coral-300"
            >
              {catalog.personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-[12.5px] font-medium text-ink-2">
            <span className="block mb-1">
              音色 {voiceConfig ? <span className="text-ink-3 font-normal">· {voiceConfig.providerName}</span> : null}
            </span>
            <select
              aria-label={`${roundNames[value.round - 1]}音色`}
              value={voice}
              disabled={!voiceConfig || !voiceConfig.voices.length}
              onChange={(e) => {
                if (voiceConfig) {
                  onChange({
                    ...value,
                    voices: { ...value.voices, [voiceConfig.provider]: e.target.value },
                  });
                }
              }}
              className="w-full h-10 px-3 rounded-xl border border-line bg-cream/60 text-ink text-[13px] outline-none focus:border-coral-300 disabled:opacity-50"
            >
              {!voiceConfig && <option>正在读取声音…</option>}
              {voiceConfig && !voiceConfig.voices.some((v) => v.id === voice) && (
                <option value="">请选择可用音色</option>
              )}
              {voiceConfig?.voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div>
          <div
            className="inline-flex flex-wrap gap-1.5 p-1 rounded-full bg-cream-100"
            role="group"
            aria-label={`${roundNames[value.round - 1]}沟通性格`}
          >
            {catalog.styles.map((s) => {
              const active = value.style === s.id;
              return (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={active}
                  onClick={() => onChange({ ...value, style: s.id })}
                  title={s.description}
                  className={`h-8 px-3.5 rounded-full text-[12.5px] font-medium transition ${
                    active
                      ? "bg-surface text-ink font-semibold shadow-soft"
                      : "text-ink-2 hover:text-ink"
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[12px] text-ink-3 leading-relaxed">
            {catalog.styles.find((s) => s.id === value.style)?.description}
          </p>
        </div>

        {voiceConfig?.configured && (
          <div className="pt-1">
            <VoicePreview
              voice={voice}
              avatarId={value.avatarId}
              style={value.style}
              disabled={disabled || !voice}
              onSpeakerAnalyser={onSpeakerAnalyser}
              onPlayingChange={(playing) => {
                if (playing) onPreview?.();
                onPlayingChange?.(playing);
              }}
            />
          </div>
        )}
      </fieldset>
    </section>
  );
}
