import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { api } from "../api";
import { Button } from "../ui/core";
import { RoundInterviewerCard } from "./RoundInterviewerCard";
import {
  type InterviewCatalog,
  type RoundConfig,
  type VoiceConfig,
} from "./interviewerProfiles";

export function RoomInterviewerSettings({
  configs,
  currentRound,
  onSave,
  onSpeakerAnalyser,
  onPlayingChange,
}: {
  configs: RoundConfig[];
  currentRound: number;
  onSave: (config: RoundConfig) => Promise<void>;
  onSpeakerAnalyser?: (analyser: AnalyserNode | null) => void;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const [values, setValues] = useState(configs);
  const [catalog, setCatalog] = useState<InterviewCatalog>();
  const [voice, setVoice] = useState<VoiceConfig>();
  const [saving, setSaving] = useState<number>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<number>();

  useEffect(() => {
    setValues(configs);
  }, [configs]);

  useEffect(() => {
    api<InterviewCatalog>("/immersive/catalog")
      .then(setCatalog)
      .catch((e) => setError((e as Error).message));
    api<VoiceConfig>("/immersive/live/status")
      .then(setVoice)
      .catch(() => {});
  }, []);

  async function save(config: RoundConfig) {
    setSaving(config.round);
    setError("");
    setSaved(undefined);
    try {
      await onSave(config);
      setSaved(config.round);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(undefined);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <p
          className="rounded-2xl bg-coral-50 px-4 py-2.5 text-[13px] text-coral-700"
          role="alert"
        >
          {error}
        </p>
      )}
      {!catalog ? (
        <p className="text-[13px] text-ink-3 py-4">正在读取面试官名录…</p>
      ) : (
        values
          .filter((p) => p.round >= currentRound)
          .map((p) => (
            <div key={p.round} className="space-y-2.5">
              <RoundInterviewerCard
                value={p}
                onChange={(next) => {
                  setSaved(undefined);
                  setValues((current) =>
                    current.map((v) => (v.round === next.round ? next : v)),
                  );
                }}
                catalog={catalog}
                voiceConfig={voice}
                disabled={saving !== undefined}
                onSpeakerAnalyser={onSpeakerAnalyser}
                onPlayingChange={onPlayingChange}
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant={saved === p.round ? "mint" : "primary"}
                  loading={saving === p.round}
                  disabled={saving !== undefined}
                  icon={saved === p.round ? <Check size={14} /> : undefined}
                  onClick={() => void save(p)}
                >
                  {saving === p.round
                    ? "正在保存…"
                    : saved === p.round
                      ? "本轮配置已保存"
                      : "保存这一轮设置"}
                </Button>
              </div>
            </div>
          ))
      )}
    </div>
  );
}
