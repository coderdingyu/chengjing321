// 澄镜 Avatar Lab — page controller. Wires audio sources -> features -> VRM avatar / voice orb + meters.
import { AudioBus, LipSmoother, SpeechSimulator, VISEMES } from './audio.js';
import { VoiceOrb } from './orb.js';

const MODELS = [
  { name: '男 · 衬衫西装（Sakurada Fumiriya · VRM0）', url: 'models/Sakurada_Fumiriya.vrm' },
  { name: '女 · 白衬衫（Sendagaya Shino · VRM0）', url: 'models/Sendagaya_Shino.vrm' },
  { name: 'VRM 1.0 示例（Constraint Twist Sample）', url: 'models/VRM1_Constraint_Twist_Sample.vrm' },
];
const DEMO_URL = 'demo-zh.wav';
const DEMO_TEXT = '你好，我是今天的二面面试官沈言。你在简历里提到，把商品列表接口的 P99 从八百毫秒降到一百二十毫秒，能具体讲讲你是怎么定位瓶颈的吗？';
const STATE_LABEL = { idle: '待机', speaking: '面试官正在说话', listening: '在听你说', thinking: '思考中' };
const SRC_LABEL = { none: '无音频', demo: '示例语音 → AnalyserNode', mic: '麦克风 → AnalyserNode', sim: '程序模拟包络' };
const VIS_LABEL = { aa: 'aa 啊', ih: 'ih 衣', ou: 'ou 乌', ee: 'ee 诶', oh: 'oh 哦' };

const $ = (id) => document.getElementById(id);
const app = { mode: 'vrm', state: 'idle', source: 'none', auto: false, autoT: 0, autoIdx: 0 };
const bus = new AudioBus();
const sim = new SpeechSimulator();
const smoother = new LipSmoother({ attack: 0.04, release: 0.09 });
const SILENT = { level: 0, rmsDb: -120, bands: [0, 0, 0, 0, 0], visemesRaw: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }, voiced: false };
const vad = { active: false, on: 0, off: 0 };
let avatar = null, avatarModule = null, orb = null;

// ---------- UI helpers ----------
function toast(msg, ms = 3500) {
  const el = $('toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, ms);
}
function setState(s) {
  app.state = s;
  document.querySelectorAll('#stateBtns button').forEach((b) => b.classList.toggle('on', b.dataset.state === s));
  $('statePill').textContent = STATE_LABEL[s];
  $('stateDot').dataset.state = s;
}
function setSource(src) {
  app.source = src;
  document.querySelectorAll('#srcBtns button').forEach((b) => b.classList.toggle('on', b.dataset.src === src || (b.dataset.src === 'mic' && !!bus.micStream && src === 'mic')));
  $('srcLabel').textContent = SRC_LABEL[src];
}
function setMode(m) {
  app.mode = m;
  $('stage').dataset.mode = m;
  document.querySelectorAll('#modeSeg button').forEach((b) => { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  $('modelGroup').style.opacity = m === 'orb' ? 0.45 : 1;
  if (m !== 'orb') ensureAvatar();
  requestAnimationFrame(() => { avatar?.resize(); orb?.resize(); });
}

// ---------- meters ----------
const visRows = {};
for (const k of VISEMES) {
  const row = document.createElement('div');
  row.className = 'meter vis';
  row.innerHTML = `<span>${k}</span><div class="bar"><i></i></div><b>${VIS_LABEL[k].split(' ')[1]} 0.00</b>`;
  $('visemeMeters').appendChild(row);
  visRows[k] = { bar: row.querySelector('i'), txt: row.querySelector('b') };
}
const bandEls = Array.from({ length: 5 }, () => { const i = document.createElement('i'); $('bands').appendChild(i); return i; });

// ---------- VRM avatar (lazy, so the orb still works if three.js fails) ----------
async function ensureAvatar() {
  if (avatar || avatarModule === 'loading') return;
  avatarModule = 'loading';
  try {
    const { VrmAvatar } = await import('./vrm-avatar.js');
    avatar = new VrmAvatar($('vrmHost'), { onStatus: onAvatarStatus });
    avatarModule = 'ok';
    loadModel($('modelSelect').value);
  } catch (e) {
    avatarModule = 'failed';
    showVrmError(`three.js / three-vrm 加载失败：${e.message}\n请确认通过 http 访问且 vendor/ 目录完整。`);
  }
}
function showVrmError(msg) { const el = $('vrmError'); el.textContent = msg; el.hidden = false; $('vrmLoading').hidden = true; }
function onAvatarStatus(s) {
  if (s.type === 'loading') {
    $('vrmError').hidden = true; $('vrmLoading').hidden = false;
    $('vrmLoadingText').textContent = `加载模型… ${Math.round((s.progress || 0) * 100)}%`;
    $('modelInfo').innerHTML = '<dt>状态</dt><dd>加载中…</dd>';
  } else if (s.type === 'error') {
    showVrmError(`${s.message}\n\n可尝试切换其他模型，或检查 models/ 目录与本地服务器。`);
    $('modelInfo').innerHTML = `<dt>状态</dt><dd style="color:#c92a2a">加载失败</dd>`;
  } else if (s.type === 'ready') {
    $('vrmLoading').hidden = true; $('vrmError').hidden = true;
    const i = s.info;
    const missing = VISEMES.filter((k) => !i.visemes.includes(k));
    $('modelInfo').innerHTML = `<dt>格式</dt><dd>${i.version}</dd><dt>标题</dt><dd>${esc(i.title)}</dd><dt>作者</dt><dd>${esc(i.author)}</dd><dt>许可</dt><dd>${esc(i.license)}</dd>
      <dt>口型</dt><dd>${missing.length ? `缺少 ${missing.join('/')}` : '5 个元音齐全 ✓'}${i.hasBlink ? ' · 眨眼 ✓' : ' · 无眨眼'}${i.hasRelaxed ? ' · relaxed ✓' : ''}</dd>`;
  }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let blobUrl = null;
function loadModel(url) { if (avatar) avatar.load(url); }

for (const m of MODELS) { const o = document.createElement('option'); o.value = m.url; o.textContent = m.name; $('modelSelect').appendChild(o); }
$('modelSelect').addEventListener('change', (e) => loadModel(e.target.value));
$('fileInput').addEventListener('change', (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = URL.createObjectURL(f);
  const o = document.createElement('option'); o.value = blobUrl; o.textContent = `本地：${f.name}`;
  $('modelSelect').appendChild(o); $('modelSelect').value = blobUrl;
  ensureAvatar().then(() => loadModel(blobUrl));
});

// ---------- orb ----------
orb = new VoiceOrb($('orbHost'));
if (orb.failed) { $('orbError').textContent = orb.failed; $('orbError').hidden = false; }

// ---------- controls ----------
function pickManualState(s) {
  app.auto = false;
  $('autoCycle').checked = false;
  setState(s);
  if (s === 'speaking' && app.source === 'none') setSource('sim');
}
document.querySelectorAll('#modeSeg button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('#stateBtns button').forEach((b) => b.addEventListener('click', () => pickManualState(b.dataset.state)));
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea')) return;
  const s = ['idle', 'speaking', 'listening', 'thinking'][Number(e.key) - 1];
  if (s) pickManualState(s);
});
$('autoCycle').addEventListener('change', (e) => { app.auto = e.target.checked; app.autoIdx = -1; app.autoT = 0; });

bus.onDemoEnded = () => {
  setSource(bus.micStream ? 'mic' : 'none');
  setState('listening');
  setTimeout(() => { if (!bus.demoPlaying) $('caption').hidden = true; }, 2200);
};
document.querySelectorAll('#srcBtns button').forEach((b) => b.addEventListener('click', async () => {
  const src = b.dataset.src;
  try {
    if (src === 'demo') {
      bus.ensure();
      await bus.playDemo(DEMO_URL);
      app.demoStart = bus.ctx.currentTime + 0.03;
      setSource('demo'); setState('speaking');
    } else if (src === 'mic') {
      if (bus.micStream && app.source === 'mic') { bus.stopMic(); setSource('none'); return; }
      bus.stopDemo(); await bus.startMic(); setSource('mic'); setState('listening');
    } else if (src === 'sim') {
      bus.stopDemo(); setSource('sim'); if (app.state === 'idle') setState('speaking');
    }
  } catch (e) {
    const msg = e?.name === 'NotAllowedError' ? '麦克风权限被拒绝，请在浏览器地址栏允许麦克风后重试' : (e?.message || String(e));
    toast(msg, 5000);
  }
}));
$('stopBtn').addEventListener('click', () => { bus.stopDemo(); bus.stopMic(); setSource('none'); $('caption').hidden = true; });

// ---------- main loop ----------
let last = performance.now(), raf = 0, fpsAvg = 60, fpsT = 0;
const AUTO = [['idle', 2.5], ['speaking', 7], ['thinking', 3], ['listening', 6]];

function readDrive(dt) {
  if (app.source === 'demo' && bus.analyser) return bus.speakerFx.read();
  if (app.source === 'mic' && bus.micAnalyser) return bus.micFx.read({ adaptiveFloor: true });
  if (app.source === 'sim') return sim.read(dt);
  return SILENT;
}

function tick(now) {
  raf = requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAvg += (1 / Math.max(dt, 1e-3) - fpsAvg) * 0.05;
  if ((fpsT += dt) > 0.5) { fpsT = 0; $('fps').textContent = `${Math.round(fpsAvg)} fps`; }

  if (app.auto) {
    app.autoT -= dt;
    if (app.autoT <= 0) {
      app.autoIdx = (app.autoIdx + 1) % AUTO.length;
      const [s, d] = AUTO[app.autoIdx];
      app.autoT = d; setState(s);
      if (app.source === 'none') setSource('sim');
    }
  }

  const frame = readDrive(dt);
  const vis = smoother.update(frame, dt, true);

  // Simple VAD on the drive signal (used as "user is talking" while listening).
  if (frame.level > 0.14) { vad.on += dt; vad.off = 0; if (vad.on > 0.12) vad.active = true; }
  else { vad.off += dt; vad.on = 0; if (vad.off > 0.45) vad.active = false; }
  const userActive = app.state === 'listening' && vad.active;

  const inp = {
    state: app.state,
    visemes: vis,
    level: smoother.level,
    userLevel: app.state === 'listening' ? smoother.level : 0,
    userActive,
  };

  if (app.mode !== 'orb' && avatar) { avatar.update(dt, inp); avatar.render(); }
  if (app.mode !== 'vrm' && orb && !orb.failed) { orb.update(dt, inp); orb.render(); }

  // Caption follows demo playback.
  if (app.source === 'demo' && bus.demoPlaying && bus.demoBuffer) {
    const p = Math.max(0, Math.min(1, (bus.ctx.currentTime - app.demoStart) / bus.demoBuffer.duration));
    const n = Math.ceil(DEMO_TEXT.length * Math.min(1, p * 1.04));
    const cap = $('caption'); cap.hidden = false; cap.textContent = DEMO_TEXT.slice(0, n);
  }

  // Meters.
  $('mLevel').style.transform = `scaleX(${smoother.level.toFixed(3)})`;
  $('mDb').textContent = frame.rmsDb > -100 ? `${frame.rmsDb.toFixed(0)} dB` : '-∞ dB';
  $('vad').classList.toggle('on', vad.active && app.source !== 'none');
  for (const k of VISEMES) {
    visRows[k].bar.style.transform = `scaleX(${vis[k].toFixed(3)})`;
    visRows[k].txt.textContent = `${VIS_LABEL[k].split(' ')[1]} ${vis[k].toFixed(2)}`;
  }
  frame.bands.forEach((v, i) => { bandEls[i].style.transform = `scaleY(${Math.min(1, v * 1.6).toFixed(3)})`; });
}

function start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
function stop() { cancelAnimationFrame(raf); raf = 0; }
document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

// ---------- boot ----------
if (location.protocol === 'file:') {
  showVrmError('请通过本地 http 服务器打开本页（file:// 下无法加载模型与 ES Module）。\n例如：npx --yes http-server design/mockups/v2 -p 5600 -c-1');
}
setState('idle'); setSource('none'); setMode('vrm');
start();
