/**
 * FR-DIGITAL-02: Phoneme-aware viseme & bilabial-closure engine for Chinese & English speech.
 * Replaces random vowel guessing and fuses text-derived syllable/consonant articulation with
 * real-time Web Audio AnalyserNode energy for crisp lip closures (b/p/m/f) and vowel coarticulation.
 */
import type { VisemeKey, VisemeWeights } from "./audio";

export type PhonemeFrame = {
  visemes: VisemeWeights;
  /** 0 = normal open articulation, 1 = full bilabial/labiodental closure (b/p/m/f) */
  closure: number;
  /** 0..1 syllable emphasis impulse for subtle eyebrow/hand beat sync */
  beat: number;
};

type TimedUnit = {
  startSec: number;
  endSec: number;
  vowel: VisemeKey | null;
  bilabialLead: boolean;
  emphasis: boolean;
};

// High-frequency Chinese interview characters mapped to dominant articulatory shape & bilabial onset
const BILABIAL_CHARS = new Set(
  Array.from(
    "不把本比并边步部报保备标表变白百班办半帮包抱北倍背奔崩逼鼻避编辨便遍别宾冰兵柄病播拨波博补布步满慢忙毛贸冒没美每门们梦米秘密面免勉描秒民明命模磨末莫某母目木牧幕排派盘判旁跑配培赔佩喷盆碰批披皮疲匹偏片骗飘票拼品平评屏瓶破迫普谱扑铺发法反返范方房防访放非飞肥费分份纷粉风丰封峰逢否夫服福府辅付负复副富附",
  ),
);

const ROUNDED_OU_CHARS = new Set(
  Array.from(
    "我不都多作做说所过果国落逻错措通同统动懂重中种终众总走奏口扣构购够后候厚候某谋收手受授首守售熟数术述书输舒属主住注柱助组阻租突图途吐土度读独督路录陆鲁率处触初出除楚储入如辱呼湖护互户苦库控空恐共工功攻公供功",
  ),
);

const OPEN_AA_CHARS = new Set(
  Array.from(
    "大打达答那哪他她它把八巴怕爬马吗码发法拉拿加家假价下夏查差察啥杀杂咱卡开看刊感干刚高告稿找照招早造道到导倒老劳脑闹好号耗少烧稍超抄朝操草槽方放防访长常场厂尝产阐单但担弹谈探叹难南男站占战展产差案按安暗算散三",
  ),
);

const SPREAD_IH_CHARS = new Set(
  Array.from(
    "一以已意议义异艺益易亿你拟逆里理利力立历例丽离励其起期企器弃气汽奇骑齐几记计技既寄继际纪季极级集急及即鸡西系细戏洗吸息析习席喜起七期漆机基积激击及级极鸡低底地第敌递的体提题替梯齐期七清轻情请庆亲钦青星性信新心辛兴行型形进近紧仅尽金今津今精经景警境静竞净竟径",
  ),
);

const MID_EE_CHARS = new Set(
  Array.from(
    "这着者遮折哲得德的特色测策彻撤车扯设社射涉舍摄责则择泽格各革隔个给黑每美梅媒妹没内累类泪雷飞非肥费废费配赔佩培被备背倍贝谁水睡税对队堆退推追最罪脆催随碎岁会回汇惠慧绘位为委维卫未味谓内",
  ),
);

const PUNCT_PAUSE: Record<string, number> = {
  "，": 0.16,
  ",": 0.16,
  "、": 0.12,
  "；": 0.22,
  ";": 0.22,
  "：": 0.2,
  ":": 0.2,
  "。": 0.34,
  "？": 0.36,
  "?": 0.36,
  "！": 0.34,
  "!": 0.34,
  "…": 0.32,
  "\n": 0.3,
};

function classifyChar(ch: string): { vowel: VisemeKey; bilabial: boolean } {
  const lower = ch.toLowerCase();
  if (/[a-z]/.test(lower)) {
    const bilabial = "bpmfvw".includes(lower);
    if ("a".includes(lower)) return { vowel: "aa", bilabial };
    if ("o".includes(lower)) return { vowel: "oh", bilabial };
    if ("uw".includes(lower)) return { vowel: "ou", bilabial };
    if ("e".includes(lower)) return { vowel: "ee", bilabial };
    if ("iy".includes(lower)) return { vowel: "ih", bilabial };
    return { vowel: bilabial ? "oh" : "ee", bilabial };
  }
  const bilabial = BILABIAL_CHARS.has(ch);
  if (OPEN_AA_CHARS.has(ch)) return { vowel: "aa", bilabial };
  if (ROUNDED_OU_CHARS.has(ch)) return { vowel: "ou", bilabial };
  if (SPREAD_IH_CHARS.has(ch)) return { vowel: "ih", bilabial };
  if (MID_EE_CHARS.has(ch)) return { vowel: "ee", bilabial };

  // Deterministic code-point spread across natural Mandarin final distribution
  const code = ch.codePointAt(0) ?? 0;
  const mod = code % 10;
  const vowel: VisemeKey =
    mod <= 2 ? "aa" : mod <= 4 ? "ih" : mod <= 6 ? "ee" : mod <= 8 ? "oh" : "ou";
  return { vowel, bilabial };
}

export function buildVisemeTimeline(text: string, charsPerSec = 4.6): TimedUnit[] {
  const units: TimedUnit[] = [];
  let cursor = 0;
  const clean = (text || "").trim();
  if (!clean) return units;

  const baseDur = 1 / Math.max(2.5, Math.min(7.5, charsPerSec));
  let wordIndex = 0;

  for (let i = 0; i < clean.length; ) {
    const ch = clean[i];

    // Group ASCII word into compact syllable beats
    if (/[A-Za-z0-9]/.test(ch)) {
      let j = i;
      while (j < clean.length && /[A-Za-z0-9_-]/.test(clean[j])) j++;
      const word = clean.slice(i, j);
      const chunks = Math.max(1, Math.min(4, Math.ceil(word.length / 3)));
      const step = Math.max(1, Math.floor(word.length / chunks));
      for (let c = 0; c < chunks; c++) {
        const sample = word[Math.min(word.length - 1, c * step)];
        const cls = classifyChar(sample);
        const dur = baseDur * 0.95;
        units.push({
          startSec: cursor,
          endSec: cursor + dur,
          vowel: cls.vowel,
          bilabialLead: c === 0 && cls.bilabial,
          emphasis: c === 0 && wordIndex % 3 === 0,
        });
        cursor += dur;
      }
      wordIndex++;
      i = j;
      continue;
    }

    if (PUNCT_PAUSE[ch] !== undefined) {
      const dur = PUNCT_PAUSE[ch];
      units.push({
        startSec: cursor,
        endSec: cursor + dur,
        vowel: null,
        bilabialLead: false,
        emphasis: false,
      });
      cursor += dur;
      i++;
      continue;
    }

    if (/\s/.test(ch)) {
      cursor += 0.06;
      i++;
      continue;
    }

    const cls = classifyChar(ch);
    const dur = baseDur * (0.88 + ((ch.charCodeAt(0) % 5) * 0.06));
    units.push({
      startSec: cursor,
      endSec: cursor + dur,
      vowel: cls.vowel,
      bilabialLead: cls.bilabial,
      emphasis: wordIndex % 5 === 0,
    });
    cursor += dur;
    wordIndex++;
    i++;
  }

  return units;
}

export class PhonemeVisemePlayer {
  private text = "";
  private units: TimedUnit[] = [];
  private totalDur = 0;
  private elapsed = 0;

  public setText(text: string): void {
    const clean = (text || "").trim();
    if (clean === this.text) return;
    this.text = clean;
    this.units = buildVisemeTimeline(clean);
    this.totalDur = this.units.length ? this.units[this.units.length - 1].endSec : 0;
    this.elapsed = 0;
  }

  public resetClock(): void {
    this.elapsed = 0;
  }

  /**
   * Advance clock and fuse text phoneme articulation with real-time AnalyserNode weights.
   * When audioLevel > 0 (real TTS/Live audio), audio envelope gates amplitude while phoneme timeline
   * supplies accurate vowel shape & bilabial lip closures.
   */
  public sample(
    dt: number,
    speaking: boolean,
    audioVisemes: VisemeWeights,
    audioLevel: number,
    usePureTextClock: boolean,
  ): PhonemeFrame {
    const empty: VisemeWeights = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    if (!speaking) {
      this.elapsed = 0;
      return { visemes: empty, closure: 0, beat: 0 };
    }

    // Advance timeline only when voiced (or during browser speechSynthesis clock)
    if (usePureTextClock || audioLevel > 0.05) {
      this.elapsed += dt;
      if (this.totalDur > 0 && this.elapsed > this.totalDur + 0.35) {
        // Loop gently if TTS is slightly slower than estimated cadence
        this.elapsed = this.elapsed % Math.max(0.5, this.totalDur);
      }
    }

    const unit = this.units.find((u) => this.elapsed >= u.startSec && this.elapsed < u.endSec);
    if (!unit || !unit.vowel) {
      // Inter-phrase pause: close lips cleanly
      return {
        visemes: usePureTextClock
          ? empty
          : {
              aa: audioVisemes.aa * 0.25,
              ih: audioVisemes.ih * 0.25,
              ou: audioVisemes.ou * 0.25,
              ee: audioVisemes.ee * 0.25,
              oh: audioVisemes.oh * 0.25,
            },
        closure: 0.7,
        beat: 0,
      };
    }

    const span = Math.max(0.05, unit.endSec - unit.startSec);
    const localP = (this.elapsed - unit.startSec) / span;

    // Leading bilabial closure (first 26% of syllable for b/p/m/f)
    const closure = unit.bilabialLead && localP < 0.28 ? Math.sin((localP / 0.28) * Math.PI) : 0;

    // Smooth syllable arch envelope (0 -> peak -> coarticulated tail)
    const env = Math.sin(Math.min(1, Math.max(0, localP)) * Math.PI) * (1 - closure * 0.92);
    const amplitude = usePureTextClock ? 0.72 * env : Math.min(1, Math.max(0.18, audioLevel * 1.35)) * env;

    const out: VisemeWeights = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    if (usePureTextClock) {
      out[unit.vowel] = amplitude;
    } else {
      // Fuse 62% phoneme-aligned articulation + 38% acoustic formant track, suppressed during bilabial closure
      const openGate = 1 - closure * 0.9;
      for (const k of ["aa", "ih", "ou", "ee", "oh"] as const) {
        const textWeight = k === unit.vowel ? amplitude : 0;
        out[k] = Math.min(1, (textWeight * 0.62 + (audioVisemes[k] ?? 0) * 0.38) * openGate);
      }
    }

    const beat = unit.emphasis && localP > 0.15 && localP < 0.55 ? Math.sin(((localP - 0.15) / 0.4) * Math.PI) : 0;
    return { visemes: out, closure, beat };
  }
}
