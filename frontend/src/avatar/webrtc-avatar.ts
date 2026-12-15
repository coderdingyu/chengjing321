/**
 * FR-DIGITAL-03: Real-time photorealistic human interviewer stage client.
 * Primary transport: WebRTC (via /api/v1/avatar/offer, supporting local GPU LiveTalking & cloud WHEP).
 * Automatic TCP fallback: When the browser disables non-proxied UDP (e.g. privacy/proxy browsers)
 * or ICE fails to deliver frames for a local LiveTalking engine, seamlessly switches to LiveTalking's
 * 25 FPS binary WebSocket A/V stream (/ws_avatar) with synchronized 16kHz PCM16 audio & lip-sync.
 */
import { api } from "../api";
import type { InterviewerBehaviorCue } from "./vrm-avatar";

export type WebRtcAvatarConfig = {
  enabled: boolean;
  provider: "livetalking" | "whep";
  endpoint: string;
  avatarMap?: Record<string, string>;
};

export type WebRtcStatus = "connecting" | "connected" | "error" | "disconnected";

const AVATAR_EDGE_VOICES: Record<string, string> = {
  lin: "zh-CN-XiaoxiaoNeural",
  shen: "zh-CN-YunxiNeural",
  lu: "zh-CN-XiaoyiNeural",
};

function toWsAvatarUrl(endpoint: string, avatarId: string): string {
  const clean = endpoint.replace(/\/+$/, "");
  const wsBase = clean.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  const params = new URLSearchParams({
    avatar: avatarId || "shen",
    quality: "82",
    max_width: "640",
  });
  return `${wsBase}/ws_avatar?${params.toString()}`;
}

export class WebRtcDigitalHuman {
  private readonly host: HTMLElement;
  private readonly onStatus: (status: WebRtcStatus, message?: string) => void;
  private readonly onAnalyser?: (analyser: AnalyserNode | null) => void;

  private pc: RTCPeerConnection | null = null;
  private video: HTMLVideoElement | null = null;
  private ws: WebSocket | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private resizeObs: ResizeObserver | null = null;
  private audioCtx: AudioContext | null = null;
  private audioAnalyser: AnalyserNode | null = null;
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private nextAudioTime = 0;
  private decodingFrame = false;
  private frameCount = 0;
  private transport: "webrtc" | "ws-live" = "webrtc";
  private sessionId: string | number | null = null;
  private avatarId = "shen";
  private disposed = false;

  constructor(
    host: HTMLElement,
    opts: {
      onStatus: (status: WebRtcStatus, message?: string) => void;
      onAnalyser?: (analyser: AnalyserNode | null) => void;
    },
  ) {
    this.host = host;
    this.onStatus = opts.onStatus;
    this.onAnalyser = opts.onAnalyser;
  }

  public async connect(avatarId: string): Promise<boolean> {
    if (this.disposed) return false;
    this.avatarId = avatarId || "shen";
    this.onStatus("connecting", "正在建立真人视频数字人实时连接…");

    try {
      const cfg = await api<WebRtcAvatarConfig>("/avatar/config");
      if (this.disposed) return false;
      if (!cfg.enabled || !cfg.endpoint) {
        this.onStatus("error", "尚未配置实时真人数字人服务（可在模型设置中填入 LiveTalking / WHEP 地址）");
        return false;
      }

      const mappedAvatar = cfg.avatarMap?.[this.avatarId] || this.avatarId;
      const isLiveTalking = cfg.provider !== "whep";
      const isLocalEndpoint = /127\.0\.0\.1|localhost/i.test(cfg.endpoint);

      const pc = new RTCPeerConnection(
        isLocalEndpoint ? {} : { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] },
      );
      this.pc = pc;

      // LiveTalking server binds audio at transceiver[0] and video at transceiver[1]
      pc.addTransceiver("audio", { direction: "recvonly" });
      pc.addTransceiver("video", { direction: "recvonly" });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await new Promise<void>((resolve) => {
        if (pc.iceGatheringState === "complete") {
          resolve();
          return;
        }
        const timer = window.setTimeout(resolve, 1400);
        const onState = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timer);
            pc.removeEventListener("icegatheringstatechange", onState);
            resolve();
          }
        };
        pc.addEventListener("icegatheringstatechange", onState);
      });

      if (this.disposed || !pc.localDescription) return false;

      // Detect browsers that disable non-proxied UDP (e.g. privacy/proxy policy):
      // SDP will contain zero `a=candidate:... udp` lines. Immediately use LiveTalking TCP WebSocket stream.
      const hasUdpCandidate = /a=candidate:.*\sudp\s/i.test(pc.localDescription.sdp);
      if (!hasUdpCandidate && isLiveTalking) {
        this.cleanupPeerConnection();
        return await this.connectWebSocketStream(cfg.endpoint, mappedAvatar);
      }

      const video = document.createElement("video");
      video.autoplay = true;
      video.playsInline = true;
      video.muted = false;
      video.className = "cj-webrtc-video";
      video.dataset.transport = "webrtc";
      video.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 22%;display:block;border-radius:inherit;background:#1b1614;";
      this.video = video;
      this.host.appendChild(video);

      const stream = new MediaStream();
      video.srcObject = stream;

      let gotFrames = false;
      pc.ontrack = (ev) => {
        if (this.disposed) return;
        const incoming = ev.streams[0];
        if (incoming) {
          video.srcObject = incoming;
        } else {
          stream.addTrack(ev.track);
        }
        if (ev.track.kind === "audio" && this.onAnalyser) {
          this.attachMediaStreamAnalyser(ev.track);
        }
        void video.play().catch(() => {
          video.muted = true;
          void video.play().catch(() => {});
        });
      };

      const answer = await api<{ sdp: string; type?: RTCSdpType; sessionid?: string | number }>(
        "/avatar/offer",
        {
          method: "POST",
          body: JSON.stringify({
            sdp: pc.localDescription.sdp,
            type: pc.localDescription.type,
            avatarId: this.avatarId,
          }),
        },
      );

      if (this.disposed) return false;
      this.sessionId = answer.sessionid ?? null;

      await pc.setRemoteDescription(
        new RTCSessionDescription({
          type: answer.type || "answer",
          sdp: answer.sdp,
        }),
      );

      // Verify WebRTC ICE actually connects & decodes frames; if UDP is silently blocked, fall over to TCP WS stream
      const connected = await new Promise<boolean>((resolve) => {
        const deadline = window.setTimeout(() => resolve(false), 3200);
        const check = () => {
          if (this.disposed) {
            clearTimeout(deadline);
            resolve(false);
            return;
          }
          if (video.videoWidth > 0 && video.readyState >= 2) {
            gotFrames = true;
            clearTimeout(deadline);
            resolve(true);
            return;
          }
          if (pc.connectionState === "failed") {
            clearTimeout(deadline);
            resolve(false);
          }
        };
        video.addEventListener("loadeddata", check, { once: true });
        pc.addEventListener("connectionstatechange", check);
        const poll = window.setInterval(() => {
          if (gotFrames || this.disposed) {
            clearInterval(poll);
            return;
          }
          check();
        }, 250);
        window.setTimeout(() => clearInterval(poll), 3300);
      });

      if (this.disposed) return false;

      if (!connected && isLiveTalking) {
        const staleSid = this.sessionId;
        this.cleanupPeerConnection();
        if (staleSid) {
          void api("/avatar/close", {
            method: "POST",
            body: JSON.stringify({ sessionid: staleSid }),
          }).catch(() => {});
        }
        return await this.connectWebSocketStream(cfg.endpoint, mappedAvatar);
      }

      pc.onconnectionstatechange = () => {
        if (this.disposed) return;
        if (pc.connectionState === "connected") {
          this.onStatus("connected", "真人视频数字人已就绪");
        } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          this.onStatus("error", "真人视频连接中断，已自动回退至 3D 形象");
        }
      };

      this.transport = "webrtc";
      this.onStatus("connected", "真人视频数字人已就绪");
      return true;
    } catch (err) {
      if (!this.disposed) {
        this.onStatus("error", (err as Error)?.message || "无法连接真人视频数字人");
      }
      return false;
    }
  }

  private async connectWebSocketStream(endpoint: string, avatarId: string): Promise<boolean> {
    if (this.disposed) return false;
    this.transport = "ws-live";
    this.onStatus("connecting", "检测到代理网络限制 UDP，正在通过实时高速通道连接真人数字人…");

    const canvas = document.createElement("canvas");
    canvas.className = "cj-webrtc-video cj-webrtc-canvas";
    canvas.dataset.transport = "ws-live";
    canvas.dataset.frames = "0";
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;border-radius:inherit;background:#1b1614;";
    this.canvas = canvas;
    this.ctx2d = canvas.getContext("2d", { alpha: false });
    this.host.appendChild(canvas);

    const syncCanvasSize = () => {
      if (!this.canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(160, Math.round(this.host.clientWidth * dpr));
      const h = Math.max(160, Math.round(this.host.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
    };
    syncCanvasSize();
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObs = new ResizeObserver(syncCanvasSize);
      this.resizeObs.observe(this.host);
    }

    const wsUrl = toWsAvatarUrl(endpoint, avatarId);

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean, errMsg?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (!ok && !this.disposed) {
          this.onStatus("error", errMsg || "真人视频通道连接失败，已回退至 3D 形象");
        }
        resolve(ok);
      };

      const timeout = window.setTimeout(() => {
        finish(false, "真人视频通道首帧超时，已回退至 3D 形象");
      }, 9000);

      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      ws.onmessage = (ev) => {
        if (this.disposed) return;
        if (typeof ev.data === "string") {
          try {
            const msg = JSON.parse(ev.data) as { type?: string; sessionid?: string; message?: string };
            if (msg.type === "ready" && msg.sessionid) {
              this.sessionId = msg.sessionid;
              canvas.dataset.sessionId = msg.sessionid;
            } else if (msg.type === "error") {
              finish(false, msg.message || "数字人服务返回错误");
            }
          } catch {}
          return;
        }

        if (!(ev.data instanceof ArrayBuffer) || ev.data.byteLength < 2) return;
        const view = new Uint8Array(ev.data);
        const kind = view[0];
        if (kind === 1) {
          this.renderVideoFrame(ev.data.slice(1), () => {
            if (!settled) {
              this.onStatus("connected", "真人视频数字人已就绪");
              finish(true);
            }
          });
        } else if (kind === 2) {
          this.enqueuePcmAudio(ev.data.slice(1));
        }
      };

      ws.onerror = () => {
        finish(false, "无法连接本地真人视频数字人服务");
      };

      ws.onclose = () => {
        if (!settled) {
          finish(false, "真人视频连接已关闭");
        } else if (!this.disposed) {
          this.onStatus("error", "真人视频连接中断，已自动回退至 3D 形象");
        }
      };
    });
  }

  private renderVideoFrame(jpegBytes: ArrayBuffer, onFirstFrame?: () => void): void {
    if (this.disposed || this.decodingFrame || !this.canvas || !this.ctx2d) return;
    this.decodingFrame = true;
    const blob = new Blob([jpegBytes], { type: "image/jpeg" });

    const drawSource = (img: CanvasImageSource, iw: number, ih: number, cleanup?: () => void) => {
      try {
        if (this.disposed || !this.canvas || !this.ctx2d) return;
        const cw = this.canvas.width;
        const ch = this.canvas.height;
        if (cw <= 0 || ch <= 0 || iw <= 0 || ih <= 0) return;

        // Studio medium-shot framing: on wide stages, avoid over-zooming a 9:16 portrait
        // by drawing a soft blurred ambient fill behind a naturally framed headshot + shoulders.
        const coverScale = Math.max(cw / iw, ch / ih);
        const containScale = Math.min(cw / iw, ch / ih);
        const portraitOnWideStage = ih > iw && cw > ch * 1.12;
        if (portraitOnWideStage) {
          const bgW = iw * coverScale;
          const bgH = ih * coverScale;
          this.ctx2d.save();
          this.ctx2d.filter = "blur(22px) brightness(0.92)";
          this.ctx2d.drawImage(img, (cw - bgW) * 0.5, (ch - bgH) * 0.12, bgW, bgH);
          this.ctx2d.restore();

          const fgScale = Math.min(coverScale, containScale * 1.38);
          const fgW = iw * fgScale;
          const fgH = ih * fgScale;
          const dx = (cw - fgW) * 0.5;
          const dy = Math.min(0, (ch - fgH) * 0.06);
          this.ctx2d.drawImage(img, dx, dy, fgW, fgH);
        } else {
          const dw = iw * coverScale;
          const dh = ih * coverScale;
          const dx = (cw - dw) * 0.5;
          const dy = (ch - dh) * 0.08;
          this.ctx2d.drawImage(img, dx, dy, dw, dh);
        }
        this.frameCount += 1;
        this.canvas.dataset.frames = String(this.frameCount);
        this.canvas.dataset.sourceWidth = String(iw);
        this.canvas.dataset.sourceHeight = String(ih);
        if (this.frameCount === 1) {
          onFirstFrame?.();
        }
      } finally {
        cleanup?.();
        this.decodingFrame = false;
      }
    };

    if (typeof createImageBitmap === "function") {
      createImageBitmap(blob)
        .then((bmp) => drawSource(bmp, bmp.width, bmp.height, () => bmp.close()))
        .catch(() => {
          this.decodingFrame = false;
        });
    } else {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => drawSource(img, img.naturalWidth, img.naturalHeight, () => URL.revokeObjectURL(url));
      img.onerror = () => {
        URL.revokeObjectURL(url);
        this.decodingFrame = false;
      };
      img.src = url;
    }
  }

  private ensureAudioPipeline(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx({ sampleRate: 16000 });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.2;
      analyser.connect(ctx.destination);
      this.audioCtx = ctx;
      this.audioAnalyser = analyser;
      this.onAnalyser?.(analyser);
    }
    return this.audioCtx;
  }

  private enqueuePcmAudio(pcmBytes: ArrayBuffer): void {
    const sampleCount = Math.floor(pcmBytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const int16 = new Int16Array(pcmBytes, 0, sampleCount);
    // Skip scheduling pure-silence frames until AudioContext is active/unlocked
    let peak = 0;
    for (let i = 0; i < sampleCount; i += 8) {
      const v = Math.abs(int16[i]);
      if (v > peak) peak = v;
    }
    if (this.canvas) {
      this.canvas.dataset.audioPeak = String(peak);
    }
    if (peak < 12 && (!this.audioCtx || this.audioCtx.state !== "running")) return;

    const ctx = this.ensureAudioPipeline();
    if (!ctx || !this.audioAnalyser) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const buffer = ctx.createBuffer(1, sampleCount, 16000);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      channel[i] = int16[i] / 32768;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.audioAnalyser);

    const now = ctx.currentTime;
    if (this.nextAudioTime < now + 0.015 || this.nextAudioTime > now + 0.45) {
      this.nextAudioTime = now + 0.04;
    }
    src.start(this.nextAudioTime);
    this.nextAudioTime += buffer.duration;
    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
    };
  }

  private flushAudioQueue(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {}
    }
    this.activeSources.clear();
    this.nextAudioTime = 0;
  }

  private attachMediaStreamAnalyser(track: MediaStreamTrack): void {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx && !this.audioCtx) {
        const ctx = new Ctx();
        this.audioCtx = ctx;
        const src = ctx.createMediaStreamSource(new MediaStream([track]));
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.2;
        src.connect(analyser);
        this.audioAnalyser = analyser;
        this.onAnalyser?.(analyser);
      }
    } catch {}
  }

  private cleanupPeerConnection(): void {
    if (this.video) {
      this.video.srcObject = null;
      this.video.remove();
      this.video = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {}
      this.pc = null;
    }
  }

  public async speak(text: string, cue?: InterviewerBehaviorCue): Promise<void> {
    if (this.disposed || !text.trim()) return;
    if (this.transport === "webrtc" && (!this.pc || this.pc.connectionState === "closed")) return;
    if (this.transport === "ws-live" && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) return;

    if (this.video && this.video.muted) {
      this.video.muted = false;
      void this.video.play().catch(() => {});
    }
    if (this.transport === "ws-live") {
      const ctx = this.ensureAudioPipeline();
      if (ctx && ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      this.flushAudioQueue();
    }

    const voice = AVATAR_EDGE_VOICES[this.avatarId] || "zh-CN-YunxiNeural";
    await api("/avatar/speak", {
      method: "POST",
      body: JSON.stringify({
        sessionid: this.sessionId,
        text: text.trim(),
        interrupt: true,
        cue: cue || {},
        tts: { ref_file: voice },
      }),
    }).catch(() => {});
  }

  public async interrupt(): Promise<void> {
    if (this.disposed) return;
    this.flushAudioQueue();
    if (!this.sessionId) return;
    await api("/avatar/interrupt", {
      method: "POST",
      body: JSON.stringify({ sessionid: this.sessionId }),
    }).catch(() => {});
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const sid = this.sessionId;
    const wasWebRtc = this.transport === "webrtc";
    this.sessionId = null;

    this.onAnalyser?.(null);
    this.flushAudioQueue();
    this.resizeObs?.disconnect();
    this.resizeObs = null;

    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    if (this.canvas) {
      this.canvas.remove();
      this.canvas = null;
      this.ctx2d = null;
    }
    this.cleanupPeerConnection();

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.audioAnalyser = null;
    }

    if (wasWebRtc && sid) {
      void api("/avatar/close", {
        method: "POST",
        body: JSON.stringify({ sessionid: sid }),
      }).catch(() => {});
    }
  }
}
