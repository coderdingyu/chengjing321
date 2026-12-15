// 澄镜 Avatar Lab — abstract voice orb (raw WebGL, no dependencies).
//   const orb = new VoiceOrb(hostEl);  every frame: orb.update(dt, { state, level }); orb.render();

const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uLevel;
uniform vec4 uW; // weights: idle, speaking, listening, thinking

// Ashima / Stefan Gustavson 3D simplex noise (MIT)
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}

// Palettes blended by state weight. A = body, B = highlight, C = deep.
vec3 palA(vec4 w){ return w.x*vec3(0.27,0.40,0.96)+w.y*vec3(0.20,0.47,1.00)+w.z*vec3(0.06,0.66,0.58)+w.w*vec3(0.47,0.31,0.96); }
vec3 palB(vec4 w){ return w.x*vec3(0.55,0.80,1.00)+w.y*vec3(0.45,0.93,1.00)+w.z*vec3(0.55,0.98,0.84)+w.w*vec3(0.98,0.62,0.88); }
vec3 palC(vec4 w){ return w.x*vec3(0.07,0.09,0.32)+w.y*vec3(0.05,0.11,0.40)+w.z*vec3(0.02,0.20,0.24)+w.w*vec3(0.17,0.07,0.34); }

void main(){
  float s = min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - 0.5*uRes) / s;
  float t = uTime, L = uLevel;
  float act = uW.y + uW.z*0.75;
  float r = length(p);
  float a = atan(p.y, p.x);
  vec2 dir = p / max(r, 1e-4);

  float breath = sin(t*1.25)*0.014*(uW.x + uW.z*0.6);
  float R = 0.265*(1.0 + breath + L*0.17*act - uW.w*0.05);
  float spd = 0.35 + uW.y*0.8 + uW.w*0.55 + L*1.4*act;
  float n1 = snoise(vec3(dir*1.25, t*spd*0.55));
  float n2 = snoise(vec3(dir*3.2 + 7.0, t*spd*1.15));
  float amp = 0.010 + uW.w*0.010 + L*(0.055*uW.y + 0.035*uW.z);
  float edge = R + n1*amp*1.6 + n2*amp*0.75;
  float px = 1.6/s;
  float inside = smoothstep(edge+px, edge-px, r);

  // Pseudo-3D interior.
  float q = clamp(r/edge, 0.0, 1.0);
  float z = sqrt(max(0.0, 1.0 - q*q));
  vec3 n = normalize(vec3(p/edge, z));
  float ang = t*(0.12 + uW.w*0.6) + (1.0-q)*(0.4 + uW.w*1.8);
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 uv = rot*(n.xy*1.45);
  float f = snoise(vec3(uv*1.15, t*0.22*spd))*0.55 + snoise(vec3(uv*2.6 + 3.0, t*0.38*spd))*0.28;
  f = f*0.5 + 0.5;
  vec3 cA = palA(uW), cB = palB(uW), cC = palC(uW);
  vec3 col = mix(cC, cA, smoothstep(0.05, 0.75, f + n.y*0.22));
  col = mix(col, cB, smoothstep(0.55, 1.05, f*0.7 + (1.0-q)*0.3 + L*0.35*act));
  col += cB*pow(z, 3.0)*(0.10 + L*0.55*uW.y + L*0.35*uW.z);
  col += cB*pow(1.0 - z, 2.4)*0.65;                       // fresnel rim
  vec3 ld = normalize(vec3(-0.45, 0.62, 0.64));
  col += vec3(1.0)*pow(max(dot(n, ld), 0.0), 26.0)*0.32;  // soft specular
  col = min(col, vec3(1.0));

  // Outside: glow, listening ripples, thinking orbit sparkle, speaking halo.
  float d = max(r - edge, 0.0);
  float glow = exp(-d*13.0)*(0.30 + L*0.9*act + uW.w*0.08);
  vec3 gcol = mix(cA, cB, 0.45);
  float ripple = uW.z*smoothstep(0.0, 0.02, d)*exp(-d*7.5)*(0.18 + L*1.6)*pow(0.5 + 0.5*sin(d*68.0 - t*4.5), 6.0);
  float orbitR = edge + 0.05;
  float ring = exp(-pow((r - orbitR)/0.0055, 2.0));
  float ph = a - t*2.3;
  float arc = pow(max(cos(ph), 0.0), 18.0) + 0.55*pow(max(cos(ph + 3.14159), 0.0), 36.0);
  float sparkle = uW.w*ring*(arc + 0.06);
  float halo = uW.y*exp(-pow((r - (edge + 0.025 + L*0.06))/0.009, 2.0))*L*0.9;
  vec3 outside = gcol*glow + cB*ripple + vec3(1.0, 0.86, 1.0)*sparkle*1.2 + cB*halo;
  float aOut = clamp(glow*0.85 + ripple + sparkle + halo, 0.0, 1.0);
  vec3 rgb = col*inside + min(outside, vec3(1.0))*(1.0 - inside);
  gl_FragColor = vec4(rgb, max(inside, aOut)); // premultiplied alpha
}`;

const STATES = ['idle', 'speaking', 'listening', 'thinking'];

export class VoiceOrb {
  constructor(container) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'orb-canvas';
    container.appendChild(this.canvas);
    this.w = [1, 0, 0, 0];
    this.level = 0;
    this.t = 0;
    const gl = (this.gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false }));
    if (!gl) { this.failed = 'WebGL 不可用，无法渲染光球'; return; }
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    try {
      const prog = (this.prog = gl.createProgram());
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { this.failed = `光球着色器编译失败：${e.message}`; return; }
    gl.useProgram(this.prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(['uRes', 'uTime', 'uLevel', 'uW'].map((n) => [n, gl.getUniformLocation(this.prog, n)]));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
  }
  resize() {
    const cw = this.container.clientWidth, ch = this.container.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.canvas.width = Math.max(1, Math.round(cw * dpr));
    this.canvas.height = Math.max(1, Math.round(ch * dpr));
  }
  /** @param {{state:string, level:number}} inp level 0..1 (interviewer audio when speaking, mic when listening) */
  update(dt, inp) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 4);
    STATES.forEach((s, i) => { this.w[i] += ((inp.state === s ? 1 : 0) - this.w[i]) * k; });
    const target = inp.state === 'speaking' || inp.state === 'listening' ? inp.level : 0;
    this.level += (target - this.level) * (1 - Math.exp(-dt * (target > this.level ? 20 : 7)));
  }
  render() {
    if (this.failed) return;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.u.uTime, this.t);
    gl.uniform1f(this.u.uLevel, this.level);
    gl.uniform4f(this.u.uW, ...this.w);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  dispose() { this.ro?.disconnect(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.remove(); }
}
