// Depth-3D photo stage: real photos plus depth maps estimated from them.
// Each photo is shifted per pixel by its depth so the camera seems to move through it,
// and one photo grows out of the next from near to far as you scroll.
// Plain WebGL 1, no libraries. Returns null when WebGL is not available.

const VERT = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;

const FRAG = `precision highp float;
varying vec2 v;
uniform sampler2D uA,uDA,uB,uDB;
uniform vec2 uRes,uSizeA,uSizeB;
uniform vec3 uCamA,uCamB,uAccent;
uniform float uMix,uStrength,uTime;
vec2 cover(vec2 uv,vec2 s){float rs=uRes.x/uRes.y,ri=s.x/s.y;vec2 k=rs>ri?vec2(1.,ri/rs):vec2(rs/ri,1.);return(uv-.5)*k+.5;}
vec3 look(sampler2D img,sampler2D dep,vec2 size,vec3 cam,out float d){
  vec2 uv=(cover(v,size)-.5)/cam.z+.5;
  float z=texture2D(dep,uv).r;
  vec2 o=cam.xy*(z-.4)*uStrength;
  z=texture2D(dep,uv+o).r;
  o=cam.xy*(z-.4)*uStrength;
  d=z;
  return texture2D(img,uv+o).rgb;
}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  float dA,dB;
  vec3 a=look(uA,uDA,uSizeA,uCamA,dA);
  vec3 b=look(uB,uDB,uSizeB,uCamB,dB);
  float th=1.12-uMix*1.4;
  float m=smoothstep(th-.07,th+.07,dB+(h(floor(v*uRes*.5))-.5)*.03);
  m=uMix<=0.?0.:uMix>=1.?1.:m;
  vec3 c=mix(a,b,m);
  float e=(1.-abs(m*2.-1.))*step(.001,uMix)*step(uMix,.999);
  c=mix(c,c+uAccent*.55,e*.6);
  vec2 q=v-.5;c*=1.-dot(q,q)*.6;
  c+=(h(v*uRes+fract(uTime))-.5)*.03;
  gl_FragColor=vec4(c,1.);
}`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ src: string, depth: string }[]} items
 * @param {{ strength?: number, maxDpr?: number, onReady?: () => void }} opts
 */
export function createDepthStage(canvas, items, { strength = 0.05, maxDpr = 1.75, onReady = () => {} } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ['uA', 'uDA', 'uB', 'uDB', 'uRes', 'uSizeA', 'uSizeB', 'uCamA', 'uCamB', 'uAccent', 'uMix', 'uStrength', 'uTime']) U[n] = gl.getUniformLocation(prog, n);
  gl.uniform1i(U.uA, 0);
  gl.uniform1i(U.uDA, 1);
  gl.uniform1i(U.uB, 2);
  gl.uniform1i(U.uDB, 3);
  gl.uniform1f(U.uStrength, strength);
  gl.uniform3f(U.uAccent, 0.6, 0.63, 0.36);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  const blank = makeTex(null);
  const slots = items.map(() => ({ img: blank, dep: blank, w: 3, h: 2, ready: false }));

  function makeTex(source, luminance = false) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (source) {
      const fmt = luminance ? gl.LUMINANCE : gl.RGB;
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, fmt, gl.UNSIGNED_BYTE, source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([14, 12, 10]));
    }
    return t;
  }

  let firstReady = false;
  async function load(i) {
    const [img, dep] = await Promise.all([loadImage(items[i].src), loadImage(items[i].depth)]);
    slots[i] = { img: makeTex(img), dep: makeTex(dep, true), w: img.naturalWidth, h: img.naturalHeight, ready: true };
    dirty = true;
    if (i === 0 && !firstReady) {
      firstReady = true;
      requestAnimationFrame(() => onReady());
    }
  }
  // First two photos first, then the rest one by one so the network stays free.
  (async () => {
    try {
      await Promise.all([load(0), items.length > 1 ? load(1) : null]);
      for (let i = 2; i < items.length; i++) await load(i);
    } catch (err) {
      console.warn(err.message);
    }
  })();

  // State: targets set from outside, smoothed every frame (framerate independent).
  const target = { p: 0, mx: 0, my: 0 };
  const cur = { p: 0, mx: 0, my: 0 };
  let dirty = true;
  let running = false;
  let raf = 0;
  let last = performance.now();
  let w = 0;
  let h = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const r = canvas.getBoundingClientRect();
    const nw = Math.max(1, Math.round(r.width * dpr));
    const nh = Math.max(1, Math.round(r.height * dpr));
    if (nw !== w || nh !== h) {
      w = canvas.width = nw;
      h = canvas.height = nh;
      gl.viewport(0, 0, w, h);
      dirty = true;
    }
  }

  const n = items.length;
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // Camera for a photo at local time t (-1 entering, 0 centered, 1 leaving).
  const cam = (t, i) => {
    const dir = i % 2 ? -1 : 1;
    return [dir * t * 0.9 + cur.mx * 0.35, -0.25 * t + cur.my * 0.25, 1.1 + 0.05 * (1 - Math.abs(t)) + 0.03 * t];
  };

  /** Chapter state for a progress value, shared with the captions. */
  function chapterAt(p) {
    const q = Math.min(1, Math.max(0, (p - 0.03) / 0.94));
    const f = q * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const u = f - i;
    const mix = smooth(0.45, 0.92, u);
    return { i, u, mix, active: mix > 0.5 ? i + 1 : i };
  }

  function draw(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const k = 1 - Math.pow(1 - 0.12, dt * 60);
    const before = cur.p + cur.mx + cur.my;
    cur.p += (target.p - cur.p) * k;
    cur.mx += (target.mx - cur.mx) * k * 0.6;
    cur.my += (target.my - cur.my) * k * 0.6;
    if (Math.abs(cur.p + cur.mx + cur.my - before) > 1e-5) dirty = true;

    if (dirty) {
      const { i, u, mix } = chapterAt(cur.p);
      const A = slots[i];
      const B = slots[i + 1].ready ? slots[i + 1] : A;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, A.img);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, A.dep);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, B.img);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, B.dep);
      gl.uniform2f(U.uRes, w, h);
      gl.uniform2f(U.uSizeA, A.w, A.h);
      gl.uniform2f(U.uSizeB, B.w, B.h);
      gl.uniform3f(U.uCamA, ...cam(u, i));
      gl.uniform3f(U.uCamB, ...cam(u - 1, i + 1));
      gl.uniform1f(U.uMix, slots[i + 1].ready ? mix : 0);
      gl.uniform1f(U.uTime, now / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      dirty = false;
    }
    if (running) raf = requestAnimationFrame(draw);
  }

  return {
    chapterAt,
    setProgress(p) {
      target.p = p;
    },
    setPointer(x, y) {
      target.mx = x;
      target.my = y;
    },
    setAccent(rgb) {
      gl.useProgram(prog);
      gl.uniform3f(U.uAccent, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
      dirty = true;
    },
    resize,
    start() {
      if (running) return;
      running = true;
      resize();
      last = performance.now();
      raf = requestAnimationFrame(draw);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    jump(p) {
      target.p = cur.p = p;
      dirty = true;
    },
  };
}
