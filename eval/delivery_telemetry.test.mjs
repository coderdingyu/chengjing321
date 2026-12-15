import test from "node:test";
import assert from "node:assert/strict";
import { DeliveryTelemetryTracker } from "../frontend/src/coach/deliveryTelemetry.ts";

test("FR-DELIVERY-01 fluent speech yields low latency, zero long pauses, and stable trailing volume", () => {
  const tracker = new DeliveryTelemetryTracker("VOICE_LIVE");
  tracker.markQuestionEnded(1000);
  // 1.1s natural start latency
  for (let t = 1100; t < 2100; t += 100) tracker.feed(0.006, t, false);
  // 6 seconds steady confident voice (RMS ~ 0.12)
  for (let t = 2100; t <= 8100; t += 100) tracker.feed(0.12, t, false);

  const snap = tracker.snapshot(8200);
  assert.ok(snap);
  assert.equal(snap.mode, "VOICE_LIVE");
  assert.ok(snap.responseLatencyMs !== null && snap.responseLatencyMs >= 1000 && snap.responseLatencyMs <= 1400);
  assert.equal(snap.longPauseCount, 0);
  assert.equal(snap.severePauseCount, 0);
  assert.ok(snap.trailingFadeRatio >= 0.95);
  assert.ok(snap.voicedMs >= 5800);
});

test("FR-DELIVERY-01 hesitant speech with long stall and trailing fade is accurately measured", () => {
  const tracker = new DeliveryTelemetryTracker("VOICE_CLASSIC");
  tracker.markQuestionEnded(0);
  // 5.2s blank hesitation before starting
  for (let t = 100; t < 5200; t += 100) tracker.feed(0.005, t, false);
  // 2s normal speaking
  for (let t = 5200; t < 7200; t += 100) tracker.feed(0.14, t, false);
  // 2.8s severe mid-utterance stall
  for (let t = 7200; t < 10000; t += 100) tracker.feed(0.005, t, false);
  // 2s trailing off softly (RMS drops from 0.14 to 0.045)
  for (let t = 10000; t <= 12000; t += 100) tracker.feed(0.045, t, false);
  tracker.appendRawTranscript("嗯，那个，我当时就是说，大概可能用了缓存吧");

  const snap = tracker.snapshot(12100);
  assert.ok(snap);
  assert.ok(snap.responseLatencyMs !== null && snap.responseLatencyMs >= 5000);
  assert.equal(snap.longPauseCount, 1);
  assert.equal(snap.severePauseCount, 1);
  assert.ok(snap.maxPauseMs >= 2600);
  assert.ok(snap.trailingFadeRatio < 0.65);
  assert.ok(snap.energyDropCount >= 1);
  assert.ok(snap.rawTranscript?.includes("那个"));
});

test("FR-DELIVERY-01 blocked interviewer playback frames do not pollute candidate telemetry", () => {
  const tracker = new DeliveryTelemetryTracker("VOICE_LIVE");
  // Loud frames while interviewer is speaking (blocked=true) must be ignored
  for (let t = 0; t < 3000; t += 100) tracker.feed(0.35, t, true);
  assert.equal(tracker.snapshot(3100), null);
});
