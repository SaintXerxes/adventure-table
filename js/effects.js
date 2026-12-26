// Fire, water and painted surfaces.
import * as THREE from 'three';

// Steady pseudo-random number, so that a tree keeps its shape.
export const noise = (x, y, n = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---- fire: flat shapes that always face you, with a moving flame painted on ----

const time = { value: 0 };
export const setTime = t => { time.value = t; };

export function flameMaterial(power = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { time, power: { value: power } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv; varying float seed;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          mat4 m = modelMatrix * instanceMatrix;
        #else
          mat4 m = modelMatrix;
        #endif
        vec3 base = m[3].xyz;
        seed = fract(sin(dot(base.xz, vec2(12.9898, 78.233))) * 43758.5453) * 40.0;
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.35));
        vec3 p = base + right * position.x * length(m[0].xyz) + up * position.y * length(m[1].xyz);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float time, power; varying vec2 vUv; varying float seed;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.1 + 7.3) * 0.3 + vnoise(p * 4.3 + 1.7) * 0.15; }
      void main() {
        float y = vUv.y, t = time * 1.25 + seed;
        float n = fbm(vec2(vUv.x * 3.2 + seed, y * 2.6 - t * 1.7));
        float x = (vUv.x - 0.5) * 2.0 + (n - 0.5) * 1.5 * y + sin(t * 2.3 + y * 4.0) * 0.12 * y;
        float width = 0.62 * pow(1.0 - y, 0.75) * smoothstep(-0.12, 0.2, y);
        float body = 1.0 - abs(x) / max(width, 0.001);
        float f = clamp(body * 1.3 + (n - 0.55) * 1.5 * y, 0.0, 1.0) * smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.7, y);
        vec3 col = mix(vec3(0.75, 0.07, 0.0), vec3(2.6, 0.72, 0.07), smoothstep(0.05, 0.45, f));
        col = mix(col, vec3(4.2, 2.3, 0.62), smoothstep(0.45, 0.95, f * (1.15 - y * 0.6)));
        gl_FragColor = vec4(col * power, smoothstep(0.02, 0.35, f));
      }`,
  });
}
export const flameShape = () => new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0);

// Unsteady light, like a real fire.
export const flicker = (t, seed = 0) => 0.86 + 0.07 * Math.sin(t * 7.3 + seed) + 0.05 * Math.sin(t * 13.7 + seed * 2.3) + 0.04 * Math.sin(t * 23.1 + seed * 5.1);

// ---- water: one sheet with soft banks instead of square tiles ----

export function rippleTexture() {
  const s = 128, data = new Uint8Array(s * s * 4), k = Math.PI * 2 / s;
  const waves = [[1, 2, 0], [-2, 1, 1.7], [3, 1, 4], [1, -3, 2.2], [4, 3, 0.6], [-3, 5, 3.1]];
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    let dx = 0, dy = 0;
    for (const [a, b, p] of waves) { const c = Math.cos((a * x + b * y) * k + p) / Math.hypot(a, b); dx += a * c; dy += b * c; }
    data.set([128 + dx * 20, 128 + dy * 20, 255, 255], (y * s + x) * 4);
  }
  const t = new THREE.DataTexture(data, s, s);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function waterMask(w, h, isWet) {
  const n = 6, W = w * n, H = h * n;
  let a = new Float32Array(W * H);
  // Water runs on past the edge of the map, so its banks do not close there.
  const wet = (x, y) => isWet(Math.min(w - 1, Math.max(0, x)), Math.min(h - 1, Math.max(0, y))) ? 1 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = wet(Math.floor(x / n), Math.floor(y / n));
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let i = -2; i <= 2; i++) sum += a[Math.min(H - 1, Math.max(0, y + i * dy)) * W + Math.min(W - 1, Math.max(0, x + i * dx))];
      b[y * W + x] = sum / 5;
    }
    a = b;
  }
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.fill(a[y * W + x] * 255, ((H - 1 - y) * W + x) * 4, ((H - 1 - y) * W + x) * 4 + 4);
  const t = new THREE.DataTexture(data, W, H);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function waterMaterial(mask, ripples, w, h) {
  const normalMap = ripples.clone();
  normalMap.repeat.set(w / 3.2, h / 3.2);
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0, transparent: true, alphaMap: mask, normalMap, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 0.9 });
  m.onBeforeCompile = s => {
    s.uniforms.time = time;
    s.fragmentShader = 'uniform float time;\n' + s.fragmentShader.replace('#include <alphamap_fragment>', `
      float depth = texture2D(alphaMap, vAlphaMapUv).g;
      vec2 at = vNormalMapUv * 3.2;
      depth += (sin(at.x * 5.0 + sin(at.y * 3.1) * 1.6) * 0.5 + sin(at.y * 6.3 + at.x * 1.7) * 0.5) * 0.045;
      if (depth < 0.36) discard;
      float d = smoothstep(0.42, 0.95, depth);
      diffuseColor.rgb = mix(vec3(0.075, 0.235, 0.225), vec3(0.012, 0.075, 0.1), d);
      float line = depth - 0.47 - 0.03 * sin(time * 0.9 + at.x * 1.9 + at.y * 1.3);
      diffuseColor.rgb += vec3(0.4, 0.5, 0.48) * smoothstep(0.03, 0.0, abs(line)) * 0.55;
      // Wet earth right at the bank.
      float bank = 1.0 - smoothstep(0.405, 0.43, depth);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.022, 0.012), bank);
      diffuseColor.a = mix(0.93, smoothstep(0.36, 0.41, depth) * 0.75, bank);`);
  };
  return m;
}

// ---- painted surfaces ----

export function paintTexture(w, h, draw, perCell = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  let seed = 7;
  draw(c.getContext('2d'), w, () => (seed = (seed * 16807) % 2147483647) / 2147483647, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData = { perCell };
  return t;
}
export function speckle(g, s, rnd, base, colors, count, min, max) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < count; i++) {
    const r = min + rnd() * (max - min), x = rnd() * s, y = rnd() * s;
    g.fillStyle = colors[Math.floor(rnd() * colors.length)];
    g.globalAlpha = 0.12 + rnd() * 0.3;
    // Drawn on both sides of an edge so that the tiles join without a seam.
    for (const dx of [0, -s, s]) for (const dy of [0, -s, s]) {
      if (x + dx < -r || x + dx > s + r || y + dy < -r || y + dy > s + r) continue;
      g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.6, i, 0, 7); g.fill();
    }
  }
  g.globalAlpha = 1;
}
export function slabs(g, s, rnd, n, tones, joint) {
  const u = s / n;
  g.fillStyle = joint; g.fillRect(0, 0, s, s);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = x * u + 3, Y = y * u + 3, S = u - 6;
    g.save(); g.beginPath(); g.roundRect(X, Y, S, S, 9); g.clip();
    g.fillStyle = tones[Math.floor(rnd() * tones.length)]; g.fillRect(X, Y, S, S);
    for (let i = 0; i < 34; i++) {
      g.fillStyle = rnd() > 0.5 ? '#ffffff' : '#000000'; g.globalAlpha = rnd() * 0.07;
      g.beginPath(); g.ellipse(X + rnd() * S, Y + rnd() * S, 2 + rnd() * u * 0.12, 2 + rnd() * u * 0.07, rnd() * 3, 0, 7); g.fill();
    }
    // Light catches the upper edge, the lower one is in shade.
    g.lineWidth = Math.max(3, u * 0.035); g.globalAlpha = 0.22;
    g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X, Y + S); g.lineTo(X, Y); g.lineTo(X + S, Y); g.stroke();
    g.strokeStyle = '#000'; g.globalAlpha = 0.34; g.beginPath(); g.moveTo(X + S, Y); g.lineTo(X + S, Y + S); g.lineTo(X, Y + S); g.stroke();
    if (rnd() < 0.22) {
      g.globalAlpha = 0.35; g.lineWidth = 1.5; g.beginPath(); let px = X + rnd() * S, py = Y; g.moveTo(px, py);
      for (let i = 0; i < 4; i++) g.lineTo(px += (rnd() - 0.5) * u * 0.4, py += S * 0.16); g.stroke();
    }
    g.restore();
  }
}
export function planks(g, s, rnd, tones, rows = 8) {
  const h = s / rows;
  for (let i = 0; i < rows; i++) {
    g.fillStyle = tones[Math.floor(rnd() * tones.length)]; g.fillRect(0, i * h, s, h);
    g.save(); g.beginPath(); g.rect(0, i * h, s, h); g.clip();
    for (let k = 0; k < 16; k++) {
      const y = i * h + rnd() * h, d = rnd() * 7;
      g.strokeStyle = rnd() > 0.3 ? '#1c0f08' : '#e8c79a'; g.globalAlpha = 0.05 + rnd() * 0.13; g.lineWidth = 0.8 + rnd() * 2;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s / 3, y + d, s / 1.5, y - d, s, y); g.stroke();
    }
    if (rnd() < 0.5) {
      const x = rnd() * s, y = (i + 0.5) * h;
      for (let r = 4; r > 0; r--) { g.globalAlpha = 0.14; g.fillStyle = '#1c0f08'; g.beginPath(); g.ellipse(x, y, r * h * 0.07, r * h * 0.045, 0, 0, 7); g.fill(); }
    }
    g.restore();
    g.globalAlpha = 0.6; g.fillStyle = '#120a07'; g.fillRect(0, i * h, s, 2.5);
    g.fillRect(rnd() * s, i * h, 2.5, h);
    g.globalAlpha = 0.13; g.fillStyle = '#fff'; g.fillRect(0, i * h + 2.5, s, 1.5);
    g.globalAlpha = 1;
  }
}
export function bricks(g, s, rnd, rows = 5, base = [138, 128, 117]) {
  g.fillStyle = '#383231'; g.fillRect(0, 0, s, s);
  const h = s / rows;
  for (let y = 0; y < rows; y++) for (let i = 0; i < 2; i++) {
    const w = s / 2, k = (rnd() - 0.5) * 34;
    for (const wrap of [0, -s]) {
      const X = i * w + (y % 2) * w / 2 + wrap + 4, Y = y * h + 4;
      if (X > s || X + w < 0) continue;
      g.globalAlpha = 1; g.fillStyle = `rgb(${base.map(v => v + k)})`;
      g.beginPath(); g.roundRect(X, Y, w - 8, h - 8, 12); g.fill();
      g.globalAlpha = 0.2; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(X, Y, w - 8, h * 0.13, 6); g.fill();
      g.globalAlpha = 0.3; g.fillStyle = '#000'; g.beginPath(); g.roundRect(X, Y + h - 8 - h * 0.15, w - 8, h * 0.15, 6); g.fill();
    }
  }
  for (let i = 0; i < 260; i++) { g.globalAlpha = rnd() * 0.12; g.fillStyle = rnd() > 0.5 ? '#fff' : '#000'; g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 2 + rnd() * 14, 2 + rnd() * 7, rnd() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}
