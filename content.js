// YouTube Video Dark Mode — content script (by Kedar Sarnobat)
const DEFAULTS = { enabled: true, darkness: 0.92, sensitivity: 0.5 };
let cfg = { ...DEFAULTS };
let status = "Starting…";

// ---------- shader ----------
// For each pixel:
//  - white pixel inside a white area (card, slide)           -> darken
//  - dark, neutral pixel surrounded by white (text on cards) -> lighten
//  - anything sitting on a coloured shape (white text on a red banner),
//    coloured pixels themselves, and small bright bits (eyes, earrings) -> left alone
// Only brightness is flipped, so colours are kept.
const FRAG = `
precision mediump float;
uniform sampler2D tex;
uniform vec2 stepUV;
uniform float whiteLo;
uniform float darkness;
varying vec2 uv;

float sat(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
float whiteness(vec3 c) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return smoothstep(whiteLo, whiteLo + 0.10, l) * (1.0 - smoothstep(0.10, 0.20, sat(c)));
}
float colourful(vec3 c) { return smoothstep(0.18, 0.30, sat(c)); }

// 1.0 if a strongly coloured pixel is met walking from this pixel in direction d
float rayHitsColour(vec2 d) {
  float h = 0.0;
  for (int k = 1; k <= 12; k++) h = max(h, colourful(texture2D(tex, uv + d * float(k)).rgb));
  return h;
}

void main() {
  vec3 c = texture2D(tex, uv).rgb;

  // neighbourhood, split into left / right / down / up halves (each 45 samples incl. centre line).
  // Average whiteness alone fails next to big dark objects (a person, the board frame): half the
  // window is dark, the average drops, and a thick band of board stays white (the "halo").
  float sumW = 0.0, sumC = 0.0;
  float wL = 0.0, wR = 0.0, wD = 0.0, wU = 0.0;
  float q1 = 0.0, q2 = 0.0, q3 = 0.0, q4 = 0.0;
  for (int i = -4; i <= 4; i++) {
    for (int j = -4; j <= 4; j++) {
      vec3 n = texture2D(tex, uv + vec2(float(i), float(j)) * stepUV).rgb;
      float nw = whiteness(n);
      sumW += nw;
      sumC += colourful(n);
      if (i <= 0) wL += nw;
      if (i >= 0) wR += nw;
      if (j <= 0) wD += nw;
      if (j >= 0) wU += nw;
      if (i <= 0 && j <= 0) q1 += nw;
      if (i >= 0 && j <= 0) q2 += nw;
      if (i <= 0 && j >= 0) q3 += nw;
      if (i >= 0 && j >= 0) q4 += nw;
    }
  }
  float frac = sumW / 81.0;
  float col = sumC / 81.0;
  float halfMax = max(max(wL, wR), max(wD, wU)) / 45.0;   // whitest side
  float quadMin = min(min(q1, q2), min(q3, q4)) / 25.0;    // least white corner

  // is this pixel enclosed by colour (e.g. a letter on a red banner)?
  vec2 r = stepUV * 0.35;
  float sides = rayHitsColour(vec2(r.x, 0.0)) + rayHitsColour(vec2(-r.x, 0.0))
              + rayHitsColour(vec2(0.0, r.y)) + rayHitsColour(vec2(0.0, -r.y));
  float onColour = smoothstep(2.5, 3.5, sides) * smoothstep(-0.20, 0.0, col - frac);

  float w = whiteness(c);
  // white pixel: darken if the area overall is white-ish OR any one side is solidly white
  // (board edge next to a person / frame). Small bright bits (eyes, earrings) have no white side.
  float whiteMask = max(smoothstep(0.12, 0.25, frac), smoothstep(0.40, 0.65, halfMax));
  // dark pixel: lighten only if there is white in EVERY corner (real text). Hair / clothes at the
  // edge of a person have the body filling at least one corner, so they are left alone.
  float textMask = smoothstep(0.25, 0.40, quadMin) * smoothstep(0.42, 0.58, frac) * (1.0 - colourful(c));
  float mask = mix(textMask, whiteMask, w) * (1.0 - onColour);

  float y = dot(c, vec3(0.299, 0.587, 0.114));
  float ny = darkness - (2.0 * darkness - 1.0) * y;   // white -> (1-darkness), black -> darkness
  vec3 inv = clamp(c + (ny - y), 0.0, 1.0);
  gl_FragColor = vec4(mix(c, inv, mask), 1.0);
}`;

const VERT = `
attribute vec2 p;
varying vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

let canvas, gl, U = {}, glError = null, lastKey = "";

function initGL() {
  canvas = document.createElement("canvas");
  canvas.id = "yvdm-canvas";
  gl = canvas.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL is not available (turn on hardware acceleration in browser settings).");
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
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const n of ["stepUV", "whiteLo", "darkness"]) U[n] = gl.getUniformLocation(prog, n);
}

function mainVideo() {
  const main = document.querySelector("#movie_player video, video.html5-main-video");
  if (main && main.offsetWidth) return main;
  let best = null;
  for (const v of document.querySelectorAll("video"))
    if (v.offsetWidth * v.offsetHeight > (best ? best.offsetWidth * best.offsetHeight : 0)) best = v;
  return best;
}

function hideCanvas() {
  if (canvas) canvas.style.display = "none";
  lastKey = "";
}

function render() {
  requestAnimationFrame(render);
  if (!cfg.enabled) { hideCanvas(); status = "Off"; return; }
  if (glError) { hideCanvas(); status = glError; return; }
  const v = mainVideo();
  if (!v) { hideCanvas(); status = "No video found on this page"; return; }
  if (v.readyState < 2 || !v.videoWidth) { hideCanvas(); status = "Waiting for the video to load…"; return; }

  if (!gl) {
    try { initGL(); } catch (e) { glError = String(e.message || e); return; }
  }

  // sit the canvas right after the video, inside the player, so YouTube's controls stay on top
  if (canvas.parentElement !== v.parentElement || canvas.previousElementSibling !== v) v.after(canvas);
  canvas.style.display = "block";
  const op = canvas.offsetParent || v.parentElement;
  const vr = v.getBoundingClientRect(), pr = op.getBoundingClientRect();
  const s = canvas.style;
  s.left = vr.left - pr.left - op.clientLeft + "px";
  s.top = vr.top - pr.top - op.clientTop + "px";
  s.width = vr.width + "px";
  s.height = vr.height + "px";
  const z = parseInt(getComputedStyle(v).zIndex, 10);
  s.zIndex = isNaN(z) ? "" : String(z + 1);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.max(1, Math.round(vr.width * dpr)), H = Math.max(1, Math.round(vr.height * dpr));
  const key = [v.currentTime, W, H, v.currentSrc, cfg.darkness, cfg.sensitivity].join("|");
  if (key === lastKey) return;
  if (v.seeking) return;
  lastKey = key;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }

  try {
    gl.viewport(0, 0, W, H);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
    const sx = 0.014;
    gl.uniform2f(U.stepUV, sx, sx * v.videoWidth / v.videoHeight);
    gl.uniform1f(U.whiteLo, 0.84 - 0.2 * cfg.sensitivity);
    gl.uniform1f(U.darkness, cfg.darkness);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    status = v.paused ? "Working (video paused)" : "Working";
  } catch (e) {
    glError = "Can't read this video's pixels: " + (e.name || e);
    hideCanvas();
  }
}

// ---------- settings ----------
chrome.storage.local.get(DEFAULTS, (r) => { cfg = { ...DEFAULTS, ...r }; lastKey = ""; });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const k in changes) if (k in DEFAULTS) cfg[k] = changes[k].newValue;
  lastKey = "";
});
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === "yvdm-status") reply({ status, enabled: cfg.enabled });
});
["seeked", "loadeddata"].forEach((ev) => document.addEventListener(ev, () => { lastKey = ""; }, true));

// ---------- Alt+I shortcut ----------
function toast(msg) {
  let el = document.getElementById("yvdm-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "yvdm-toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = "1";
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.style.opacity = "0"), 1400);
}

window.addEventListener(
  "keydown",
  (e) => {
    if (e.altKey && e.code === "KeyI") {
      e.preventDefault();
      e.stopPropagation();
      const enabled = !cfg.enabled;
      chrome.storage.local.set({ enabled });
      toast("Video Dark Mode: " + (enabled ? "ON" : "OFF"));
    }
  },
  true
);

requestAnimationFrame(render);
