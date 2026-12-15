import test from "node:test";
import assert from "node:assert/strict";
import { buildVisemeTimeline, PhonemeVisemePlayer } from "../frontend/src/avatar/phoneme-viseme.ts";

test("FR-DIGITAL-02 bilabial characters trigger lip closure before vowel opening", () => {
  const units = buildVisemeTimeline("不是这个问题，麻烦详细讲讲。");
  assert.ok(units.length >= 10);
  // First char '不' is bilabial
  assert.equal(units[0].bilabialLead, true);
  // Punctuation creates a silent pause unit (vowel === null)
  assert.ok(units.some((u) => u.vowel === null));

  const player = new PhonemeVisemePlayer();
  player.setText("不是这个问题");
  const early = player.sample(0.03, true, { aa: 0.7, ih: 0, ou: 0, ee: 0, oh: 0 }, 0.6, false);
  assert.ok(early.closure > 0.3, "Expected bilabial lip closure at onset of '不'");
  const vowelPeak = player.sample(0.09, true, { aa: 0.2, ih: 0, ou: 0.7, ee: 0, oh: 0 }, 0.6, false);
  assert.ok(vowelPeak.closure < 0.1, "Expected lips to open during vowel nucleus");
  assert.ok(vowelPeak.visemes.ou > 0.25);
});

test("FR-DIGITAL-02 non-speaking state immediately closes mouth", () => {
  const player = new PhonemeVisemePlayer();
  player.setText("请你介绍一下核心项目");
  const idle = player.sample(0.1, false, { aa: 0.8, ih: 0, ou: 0, ee: 0, oh: 0 }, 0.8, false);
  assert.equal(idle.visemes.aa, 0);
  assert.equal(idle.visemes.ou, 0);
});
