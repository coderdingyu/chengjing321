import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';

const code = ts.transpileModule(
  readFileSync(new URL('../frontend/src/coach/jargonCorrector.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText;
const { correctInterviewJargon } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);

test('corrects common backend and cloud ASR homophones cleanly', () => {
  const res = correctInterviewJargon(
    '我们用瑞迪斯做缓存，卡夫卡削峰，麦塞阔开启麦维CC，屁九九从 800ms 降到 120ms，Q屁S 提升到 3 万。',
  );
  assert.equal(
    res.corrected,
    '我们用Redis做缓存，Kafka削峰，MySQL开启MVCC，P99从 800ms 降到 120ms，QPS 提升到 3 万。',
  );
  assert.ok(res.replacements.length >= 6);
});

test('preserves normal Chinese prose and hesitations untouched', () => {
  const text = '嗯，然后我当时主要负责订单模块的排查，花了两天定位到锁冲突。';
  const res = correctInterviewJargon(text);
  assert.equal(res.corrected, text);
  assert.equal(res.replacements.length, 0);
});

test('normalizes product metrics and frontend/infra acronyms', () => {
  const res = correctInterviewJargon('通过 A/B测试 和 道克 容器化部署到 K八S，d a u 和 g m v 均有提升。');
  assert.ok(res.corrected.includes('A/B 测试'));
  assert.ok(res.corrected.includes('Docker'));
  assert.ok(res.corrected.includes('Kubernetes'));
  assert.ok(res.corrected.includes('DAU'));
  assert.ok(res.corrected.includes('GMV'));
});
