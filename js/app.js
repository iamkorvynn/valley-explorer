function startValley() {
  'use strict';
  var errorBox = document.getElementById('error');
  function showError(msg) { errorBox.style.display = 'block'; errorBox.textContent = msg; }
  window.addEventListener('error', function (e) { showError('Something failed while building the valley: ' + (e.message || e.type)); });
  window.addEventListener('unhandledrejection', function (e) { showError('Something failed while building the valley: ' + (e.reason && e.reason.message || e.reason)); });

  /* ---------------- seeded rng + value noise ---------------- */
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rand = mulberry32(20261226);
  function hash2(x, y) {
    var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct) {
    var s = 0, amp = 0.5, f = 1, norm = 0;
    for (var i = 0; i < (oct || 4); i++) { s += amp * vnoise(x * f, y * f); norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm;
  }
  function ridged(x, y, oct) {
    var s = 0, amp = 0.55, f = 1, norm = 0;
    for (var i = 0; i < (oct || 5); i++) {
      var n = 1 - Math.abs(2 * vnoise(x * f, y * f) - 1);
      s += amp * n * n; norm += amp; amp *= 0.52; f *= 2.11;
    }
    return s / norm;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sstep(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ---------------- valley height field ---------------- */
  var LAKE = { x: 2, z: -6, rx: 48, rz: 35 };
  var CABIN = { x: -36, z: 16 };
  function lakeDist(x, z) {
    var dx = (x - LAKE.x) / LAKE.rx, dz = (z - LAKE.z) / LAKE.rz;
    return Math.sqrt(dx * dx + dz * dz);
  }
  function heightAt(x, z) {
    var floor = 1.1
      + sstep(16, 58, z) * 7.5                       // meadow rising toward camera
      + sstep(52, 115, Math.abs(x)) * 9              // valley walls begin
      + (fbm(x * 0.016 + 7, z * 0.016 - 3, 4) - 0.5) * 5.2;
    var back = sstep(50, 165, -z);                   // far range
    var side = sstep(76, 195, Math.abs(x));
    var behind = sstep(95, 200, z) * 0.55;
    var rim = Math.max(back, side * 0.92, behind);
    var peaks = Math.pow(rim, 1.55) * (34 + ridged(x * 0.0075 + 31, z * 0.0075 - 12, 5) * 88);
    var gullies = Math.pow(rim, 1.2) * (fbm(x * 0.045, z * 0.045, 3) - 0.5) * 9;
    var h = floor + peaks + gullies + (fbm(x * 0.06, z * 0.06, 3) - 0.5) * (1.1 + rim * 3.2);
    // lake basin
    var d = lakeDist(x, z);
    var bed = -0.35 - 4.4 * Math.pow(clamp(1 - d * d, 0, 1), 0.65);
    h = lerp(h, bed, sstep(1.14, 0.80, d));
    // cabin clearing, left shore
    var cd = Math.hypot(x - CABIN.x, z - CABIN.z);
    h = lerp(2.1, h, sstep(7, 16, cd));
    return h;
  }
  function slopeAt(x, z) {
    var e = 1.4;
    var dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    var dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }

  /* ---------------- canvas textures (all drawn in code) ---------------- */
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  // One spruce branch fan: stems radiating from the base, hundreds of needles.
  var branchTex = canvasTex(256, 256, function (g) {
    g.clearRect(0, 0, 256, 256);
    var greens = ['#18301d', '#1f3f24', '#274c2a', '#315c31', '#3d6b38', '#4a783e'];
    for (var s = 0; s < 34; s++) {
      var ang = -Math.PI / 2 + (s / 33 - 0.5) * 2.15 + (rand() - 0.5) * 0.16;
      var len = 96 + rand() * 118 - Math.abs(s / 33 - 0.5) * 66;
      var bx = 128 + (rand() - 0.5) * 26, by = 252;
      var ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len + len * 0.16; // droop
      var mx = bx + Math.cos(ang) * len * 0.5, my = by + Math.sin(ang) * len * 0.5;
      g.strokeStyle = 'rgba(58,44,30,0.9)'; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      var needles = 46;
      for (var i = 0; i < needles; i++) {
        var t = 0.12 + 0.88 * (i / needles);
        var px = (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * mx + t * t * ex;
        var py = (1 - t) * (1 - t) * by + 2 * (1 - t) * t * my + t * t * ey;
        var nl = (7 + rand() * 13) * (1 - t * 0.45);
        for (var k = -1; k <= 1; k += 2) {
          var na = ang + k * (0.85 + rand() * 0.5) + 0.35;
          g.strokeStyle = greens[(rand() * greens.length) | 0];
          g.globalAlpha = 0.75 + rand() * 0.25;
          g.lineWidth = 1.5;
          g.beginPath(); g.moveTo(px, py);
          g.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl + nl * 0.35);
          g.stroke();
        }
      }
    }
    g.globalAlpha = 1;
  });
  var grassTex = canvasTex(128, 128, function (g) {
    g.clearRect(0, 0, 128, 128);
    var cols = ['#3d5c26', '#4d7030', '#5f8438', '#759548', '#8aa354', '#a8a05e'];
    for (var i = 0; i < 90; i++) {
      var bx = 14 + rand() * 100, lean = (rand() - 0.5) * 52, hgt = 62 + rand() * 62;
      g.strokeStyle = cols[(rand() * cols.length) | 0];
      g.lineWidth = 1.6 + rand() * 1.6;
      g.beginPath(); g.moveTo(bx, 128);
      g.quadraticCurveTo(bx + lean * 0.3, 128 - hgt * 0.6, bx + lean, 128 - hgt);
      g.stroke();
    }
  });
  // One flower species per texture: stems/leaves stay green, petals carry the
  // species colour, so instance tint is only used for brightness variation.
  function makeFlowerTex(petal, petalEdge, centre) {
    return canvasTex(128, 128, function (g) {
      g.clearRect(0, 0, 128, 128);
      for (var i = 0; i < 42; i++) {
        var bx = 10 + rand() * 108, top = 16 + rand() * 66, lean = (rand() - 0.5) * 26;
        g.strokeStyle = rand() < 0.5 ? '#3f5e29' : '#4d6f31'; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(bx, 128); g.quadraticCurveTo(bx + lean * 0.4, 92, bx + lean, top); g.stroke();
        var fx = bx + lean, fy = top, r = 3.6 + rand() * 3.4;
        if (rand() < 0.14) { // closed bud
          g.fillStyle = petalEdge;
          g.beginPath(); g.ellipse(fx, fy, r * 0.55, r * 0.85, lean * 0.02, 0, Math.PI * 2); g.fill();
          continue;
        }
        var petals = 5 + ((rand() * 3) | 0);
        for (var p = 0; p < petals; p++) {
          var a = (p / petals) * Math.PI * 2 + rand() * 0.3;
          g.fillStyle = rand() < 0.35 ? petalEdge : petal;
          g.beginPath();
          g.ellipse(fx + Math.cos(a) * r * 0.95, fy + Math.sin(a) * r * 0.95, r, r * 0.62, a, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = centre;
        g.beginPath(); g.arc(fx, fy, r * 0.55, 0, Math.PI * 2); g.fill();
      }
      // leaves at the base
      for (var j = 0; j < 22; j++) {
        g.fillStyle = rand() < 0.5 ? 'rgba(66,96,42,0.95)' : 'rgba(84,116,50,0.95)';
        var lx = 6 + rand() * 116;
        g.beginPath(); g.ellipse(lx, 106 + rand() * 18, 10, 3.6, (rand() - 0.5) * 1.3, 0, Math.PI * 2); g.fill();
      }
    });
  }
  var flowerTexes = [
    makeFlowerTex('#f7f2e2', '#e9dfc6', '#e8b23a'),  // white daisy
    makeFlowerTex('#ffd23e', '#f2a81e', '#b45f16'),  // yellow
    makeFlowerTex('#ffb7c9', '#f28bb0', '#fff3d6'),  // pink
    makeFlowerTex('#b388e8', '#8f5fd6', '#ffd95e'),  // purple
    makeFlowerTex('#ff7a45', '#e64e2e', '#ffe27a'),  // red-orange poppy
    makeFlowerTex('#93a8e8', '#6f87d8', '#fff3d6')   // blue cornflower
  ];
  var logTex = canvasTex(512, 512, function (g) {
    g.fillStyle = '#4a3826'; g.fillRect(0, 0, 512, 512);
    var rows = 9, rh = 512 / rows;
    for (var r = 0; r < rows; r++) {
      var y = r * rh;
      var grad = g.createLinearGradient(0, y, 0, y + rh);
      grad.addColorStop(0, '#6d5136'); grad.addColorStop(0.35, '#7d5f3f');
      grad.addColorStop(0.8, '#5d4530'); grad.addColorStop(1, '#38281a');
      g.fillStyle = grad; g.fillRect(0, y, 512, rh);
      for (var i = 0; i < 130; i++) { // grain
        g.strokeStyle = 'rgba(' + (40 + rand() * 50 | 0) + ',' + (28 + rand() * 34 | 0) + ',18,' + (0.16 + rand() * 0.3) + ')';
        g.lineWidth = 1;
        var gy = y + rand() * rh, gx = rand() * 512;
        g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + 30 + rand() * 90, gy + (rand() - 0.5) * 3); g.stroke();
      }
      g.fillStyle = 'rgba(20,13,8,0.85)'; g.fillRect(0, y + rh - 3, 512, 3);
    }
  });
  logTex.wrapS = logTex.wrapT = THREE.RepeatWrapping;
  var roofTex = canvasTex(256, 256, function (g) {
    g.fillStyle = '#3a3230'; g.fillRect(0, 0, 256, 256);
    var rows = 8, rh = 256 / rows;
    for (var r = 0; r < rows; r++) {
      for (var x = -1; x < 6; x++) {
        var off = (r % 2) * 26, sx = x * 52 + off, sy = r * rh;
        var v = 52 + rand() * 26;
        g.fillStyle = 'rgb(' + (v + 14) + ',' + v + ',' + (v - 6) + ')';
        g.fillRect(sx + 1, sy + 1, 50, rh - 2);
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(sx + 1, sy + rh - 5, 50, 4);
      }
    }
  });
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  var softTex = canvasTex(128, 128, function (g) {
    var grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });

  /* ---------------- renderer / scene ---------------- */
  var container = document.getElementById('scene');
  var isSoftware = false;
  try {
    var probeCanvas = document.createElement('canvas');
    var probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    var dbg = probeGl && probeGl.getExtension('WEBGL_debug_renderer_info');
    var rendererName = dbg ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    isSoftware = /swiftshader|llvmpipe|software rasterizer/i.test(rendererName);
  } catch (e) { isSoftware = false; }
  var renderer = new THREE.WebGLRenderer({ antialias: !isSoftware, powerPreference: 'high-performance' });
  renderer.setPixelRatio(isSoftware ? 0.55 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  container.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc7b49a, 95, 420);
  var camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 1600);

  var timeU = { value: 0 };
  var sunDirU = { value: new THREE.Vector3(-0.62, 0.30, -0.55).normalize() };
  var sssU = { value: 0.85 };

  var sun = new THREE.DirectionalLight(0xffc98a, 3.4);
  sun.castShadow = true;
  var smallScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
  var shadowSize = isSoftware ? 1024 : (smallScreen ? 2048 : 4096);
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -125; sun.shadow.camera.right = 125;
  sun.shadow.camera.top = 125; sun.shadow.camera.bottom = -125;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 460;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.9; sun.shadow.radius = 2;
  scene.add(sun); scene.add(sun.target);
  var hemi = new THREE.HemisphereLight(0x9db8d8, 0x4a4438, 0.55);
  scene.add(hemi);
  var bounce = new THREE.DirectionalLight(0xffe0b8, 0.32);
  bounce.position.set(70, 36, 90);
  scene.add(bounce);

  /* GLSL noise shared by injected materials */
  var NOISE_GLSL = [
    'float vhash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);',
    '  return mix(mix(vhash(i), vhash(i+vec2(1,0)), u.x), mix(vhash(i+vec2(0,1)), vhash(i+vec2(1,1)), u.x), u.y); }',
    'float fbm2(vec2 p){ return (vnoise(p) * 0.667 + vnoise(p * 2.03) * 0.333); }',
    'float fbm3(vec2 p){ float s=0.0; float a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s/0.9375; }',
    'vec3 srgb3(vec3 c){ return c * c * (0.82 + 0.18 * c); }'
  ].join('\n');

  function injectWorldPos(shader) {
    shader.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWNormal;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', [
      '#include <worldpos_vertex>',
      ' vec4 wp4 = vec4(transformed, 1.0);',
      '#ifdef USE_INSTANCING',
      ' wp4 = instanceMatrix * wp4;',
      '#endif',
      ' vWPos = (modelMatrix * wp4).xyz;',
      ' vWNormal = normalize(mat3(modelMatrix) * objectNormal);'
    ].join('\n'));
    shader.fragmentShader = 'varying vec3 vWPos;\nvarying vec3 vWNormal;\n' + NOISE_GLSL + '\n' + shader.fragmentShader;
  }
  function injectSSS(shader, strength) {
    shader.uniforms.uSunDir = sunDirU;
    shader.uniforms.uSSS = sssU;
    shader.fragmentShader = 'uniform vec3 uSunDir;\nuniform float uSSS;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n' +
      ' vec3 viewDirW = normalize(cameraPosition - vWPos);\n' +
      ' float backlit = pow(max(dot(-viewDirW, normalize(uSunDir)), 0.0), 3.0);\n' +
      ' totalEmissiveRadiance += diffuseColor.rgb * vec3(1.15, 1.25, 0.55) * backlit * uSSS * ' + strength.toFixed(2) + ';');
  }
  function injectSway(shader, amount) {
    shader.uniforms.uTime = timeU;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n' +
      '#ifdef USE_INSTANCING\n' +
      ' float swayPhase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;\n' +
      ' transformed.x += sin(uTime * 1.7 + swayPhase) * ' + amount.toFixed(3) + ' * uv.y;\n' +
      ' transformed.z += cos(uTime * 1.3 + swayPhase * 1.7) * ' + (amount * 0.6).toFixed(3) + ' * uv.y;\n' +
      '#endif\n');
  }

  /* ---------------- sky ---------------- */
  var skyUniforms = {
    uTime: timeU,
    uSunDir: sunDirU,
    uZenith: { value: new THREE.Color(0x3d6396) },
    uHorizon: { value: new THREE.Color(0xf2c48d) },
    uSunColor: { value: new THREE.Color(0xffd9a0) },
    uCloud: { value: new THREE.Color(0xf7e3c8) }
  };
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(760, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: skyUniforms,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform float uTime; uniform vec3 uSunDir, uZenith, uHorizon, uSunColor, uCloud;',
        NOISE_GLSL,
        'void main(){',
        ' vec3 d = normalize(vDir);',
        ' float h = clamp(d.y, -0.08, 1.0);',
        ' vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.52, h), 0.72));',
        ' float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);',
        ' col += uSunColor * (pow(sunAmt, 650.0) * 3.0 + pow(sunAmt, 28.0) * 0.42 + pow(sunAmt, 4.0) * 0.14);',
        ' col = mix(col, uHorizon * 1.06, pow(1.0 - abs(d.y), 9.0) * 0.55);',
        // drawn clouds: fbm on a projected plane, warm-lit toward the sun
        ' if (d.y > 0.015) {',
        '   vec2 cp = d.xz / (d.y + 0.18);',
        '   float cl = fbm2(cp * 1.15 + vec2(uTime * 0.006, 0.0));',
        '   float cl2 = fbm2(cp * 2.9 - vec2(uTime * 0.009, 3.7));',
        '   float cover = smoothstep(0.64, 0.92, cl * 0.72 + cl2 * 0.38);',
        '   float band = smoothstep(0.015, 0.14, d.y) * smoothstep(0.85, 0.34, d.y);',
        '   vec3 cloudCol = mix(uCloud * 0.72, uCloud * 1.12 + uSunColor * 0.35, pow(sunAmt, 2.0));',
        '   col = mix(col, cloudCol, cover * band * 0.40);',
        ' }',
        ' gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    })
  );
  sky.renderOrder = -10;
  scene.add(sky);

  /* ---------------- terrain (step 1 + 2) ---------------- */
  var terrainMat = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 });
  terrainMat.onBeforeCompile = function (shader) {
    injectWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
      '#include <map_fragment>',
      ' vec3 P = vWPos;',
      ' float slope = 1.0 - clamp(vWNormal.y, 0.0, 1.0);',
      ' float nLarge = fbm2(P.xz * 0.022);',
      ' float nMid = fbm2(P.xz * 0.16 + 13.1);',
      ' float nFine = fbm2(P.xz * 1.35 + 47.7);',
      ' float nMicro = vnoise(P.xz * 6.0);',
      // grass / moss / dry meadow
      ' vec3 grass = mix(srgb3(vec3(0.15,0.28,0.12)), srgb3(vec3(0.33,0.45,0.19)), nLarge);',
      ' grass = mix(grass, srgb3(vec3(0.52,0.50,0.27)), smoothstep(0.55,0.85,nMid) * 0.55);',
      ' grass *= 0.78 + nFine * 0.5;',
      ' vec3 moss = srgb3(vec3(0.10,0.20,0.11)) * (0.7 + nMid * 0.6);',
      ' grass = mix(moss, grass, smoothstep(0.4, 3.2, P.y + (nLarge - 0.5) * 3.0));',
      // rock with strata
      ' float strata = 0.85 + 0.3 * sin(P.y * 1.15 + nMid * 6.0);',
      ' vec3 rock = mix(srgb3(vec3(0.30,0.28,0.26)), srgb3(vec3(0.52,0.48,0.42)), nMid) * strata;',
      ' rock *= 0.62 + nFine * 0.75;',
      ' rock = mix(rock, srgb3(vec3(0.36,0.33,0.30)), smoothstep(0.6,0.9,nMicro) * 0.4);',
      ' float rockW = smoothstep(0.30, 0.58, slope + (nLarge - 0.5) * 0.18);',
      ' rockW = max(rockW, smoothstep(26.0, 52.0, P.y + (nMid - 0.5) * 16.0) * 0.75);',
      ' vec3 ground = mix(grass, rock, rockW);',
      // snow: high and flat only
      ' float snowW = smoothstep(40.0, 60.0, P.y + (nLarge - 0.5) * 20.0) * smoothstep(0.62, 0.30, slope);',
      ' vec3 snow = srgb3(vec3(0.93,0.95,0.98)) * (0.88 + nFine * 0.18);',
      ' ground = mix(ground, snow, snowW);',
      // wet dark stone at the waterline, dark bed below
      ' float wetW = smoothstep(1.7, 0.1, P.y);',
      ' ground = mix(ground, srgb3(vec3(0.16,0.15,0.13)) * (0.7 + nFine * 0.6), wetW * 0.85);',
      ' ground = mix(ground, srgb3(vec3(0.10,0.13,0.10)), smoothstep(0.1, -2.2, P.y));',
      ' diffuseColor.rgb = ground;'
    ].join('\n'));
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.97, 0.45, smoothstep(1.4, 0.0, vWPos.y));');
  };
  terrainMat.customProgramCacheKey = function () { return 'terrain'; };

  (function buildTerrain() {
    var SIZE = 470, SEG = isSoftware ? 200 : 300;
    var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var k = 1.35, sinhK = Math.sinh(k);
    for (var i = 0; i < pos.count; i++) {
      // warp the grid so vertices are denser near the valley centre
      var ux = pos.getX(i) / (SIZE / 2), uz = pos.getZ(i) / (SIZE / 2);
      var x = (SIZE / 2) * Math.sinh(k * ux) / sinhK;
      var z = (SIZE / 2) * Math.sinh(k * uz) / sinhK - 14;
      pos.setXYZ(i, x, heightAt(x, z), z);
    }
    geo.computeVertexNormals();
    var terrain = new THREE.Mesh(geo, terrainMat);
    terrain.castShadow = true;
    terrain.receiveShadow = true;
    scene.add(terrain);
  })();

  /* ---------------- cliff + waterfall ---------------- */
  var FALLS = { x: 24, topY: 27, baseZ: -34.5 };
  (function buildCliff() {
    var W = 68, H = 34, SX = 84, SY = 48, cx = 24, baseZ = -42;
    var geo = new THREE.PlaneGeometry(W, H, SX, SY);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var lx = pos.getX(i), ly = pos.getY(i);
      var tx = lx / W + 0.5, ty = ly / H + 0.5;
      var profile = Math.pow(Math.sin(Math.PI * clamp(tx, 0.02, 0.98)), 0.32);
      var y = ty * H * (0.30 + 0.70 * profile) - 2.5 + (fbm(lx * 0.07 + 9, 3.3, 3) - 0.5) * 7 * ty;
      var x = cx + lx;
      var z = baseZ - ty * 11
        + (fbm(x * 0.14, y * 0.14, 4) - 0.5) * 7.5
        + (ridged(x * 0.05, y * 0.03, 3) - 0.5) * 6.0
        + Math.sin(tx * Math.PI) * 2.2;
      // notch where the waterfall pours over
      var notch = Math.exp(-Math.pow((x - FALLS.x) / 2.6, 2)) * sstep(0.55, 1.0, ty);
      y -= notch * 4.5; z += notch * 1.6;
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0 });
    mat.onBeforeCompile = function (shader) {
      injectWorldPos(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
        '#include <map_fragment>',
        ' vec3 P = vWPos;',
        ' float nMid = fbm2(P.xy * 0.22 + P.z * 0.1);',
        ' float nFine = fbm2(P.xy * 1.5 + 31.0);',
        ' float strata = 0.9 + 0.2 * sin(P.y * 1.5 + nMid * 7.0);',
        ' vec3 rock = mix(srgb3(vec3(0.38,0.35,0.32)), srgb3(vec3(0.66,0.60,0.53)), nMid) * strata;',
        ' rock *= 0.66 + nFine * 0.8;',
        ' rock *= 0.82 + 0.36 * fbm2(vec2(P.x * 0.85, P.y * 0.045));',
        ' float mossW = smoothstep(0.58, 0.8, fbm2(P.xy * 0.09 + 71.0)) * smoothstep(16.0, 5.0, P.y);',
        ' rock = mix(rock, srgb3(vec3(0.16,0.28,0.13)), mossW * 0.8);',
        ' rock = mix(rock, srgb3(vec3(0.13,0.13,0.12)), smoothstep(3.2, 0.0, P.y) * 0.8);', // wet base
        ' diffuseColor.rgb = rock;'
      ].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'cliff'; };
    var cliff = new THREE.Mesh(geo, mat);
    cliff.castShadow = true; cliff.receiveShadow = true;
    scene.add(cliff);
  })();

  var fallsUniforms = { uTime: timeU };
  (function buildWaterfall() {
    var geo = new THREE.PlaneGeometry(3.4, FALLS.topY, 6, 44);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var lx = pos.getX(i), ly = pos.getY(i);
      var t = ly / FALLS.topY + 0.5; // 0 bottom, 1 top
      var width = lerp(1.25, 0.72, t);
      var z = FALLS.baseZ - Math.pow(t, 1.6) * 4.6 + Math.abs(lx) * 0.22;
      pos.setXYZ(i, FALLS.x + lx * width, t * FALLS.topY - 0.4, z);
    }
    var mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: fallsUniforms,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec2 vUv; varying vec3 vW; uniform float uTime;',
        NOISE_GLSL,
        'void main(){',
        ' float streak = fbm3(vec2(vUv.x * 14.0, vUv.y * 3.2 + uTime * 1.55));',
        ' float streak2 = fbm3(vec2(vUv.x * 34.0 + 9.0, vUv.y * 6.0 + uTime * 2.6));',
        ' float body = smoothstep(0.28, 0.72, streak * 0.65 + streak2 * 0.5);',
        ' float edge = smoothstep(0.0, 0.30, vUv.x) * smoothstep(1.0, 0.70, vUv.x);',
        ' float head = smoothstep(1.0, 0.93, vUv.y);',
        ' float foot = smoothstep(0.0, 0.10, vUv.y);',
        ' vec3 col = mix(vec3(0.55,0.68,0.74), vec3(1.25,1.28,1.26), body);',
        ' float a = (0.35 + body * 0.65) * edge * head * (0.55 + foot * 0.45);',
        ' gl_FragColor = vec4(col, a * 0.92);',
        '}'
      ].join('\n')
    });
    var falls = new THREE.Mesh(geo, mat);
    falls.renderOrder = 4;
    scene.add(falls);
    // foam churn at the plunge pool
    var foam = new THREE.Mesh(
      new THREE.CircleGeometry(4.6, 36),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: fallsUniforms,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: [
          'varying vec2 vUv; uniform float uTime;',
          NOISE_GLSL,
          'void main(){',
          ' vec2 c = vUv - 0.5; float r = length(c) * 2.0;',
          ' float churn = fbm3(vUv * 9.0 + vec2(uTime * 0.55, -uTime * 0.8));',
          ' float rings = 0.5 + 0.5 * sin(r * 26.0 - uTime * 4.2 + churn * 5.0);',
          ' float a = smoothstep(1.0, 0.25, r) * (0.25 + churn * 0.55 + rings * 0.22 * smoothstep(0.15, 0.7, r));',
          ' gl_FragColor = vec4(vec3(1.05,1.08,1.06), a * 0.85);',
          '}'
        ].join('\n')
      })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(FALLS.x, 0.09, FALLS.baseZ + 1.2);
    foam.renderOrder = 3;
    scene.add(foam);
  })();

  /* ---------------- lake: planar reflection + animated normals (steps 7+8) ---------------- */
  var reflRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType });
  var waterUniforms = {
    uTime: timeU,
    uSunDir: sunDirU,
    uReflect: { value: reflRT.texture },
    uTexMatrix: { value: new THREE.Matrix4() },
    uDeep: { value: new THREE.Color(0x14333a) },
    uShallow: { value: new THREE.Color(0x2c5a5c) },
    uSunColor: { value: new THREE.Color(0xffc98a) },
    uFogColor: { value: new THREE.Color(0xc7b49a) },
    uFogNear: { value: 95 }, uFogFar: { value: 420 },
    uFalls: { value: new THREE.Vector2(FALLS.x, FALLS.baseZ + 1.2) }
  };
  var water = new THREE.Mesh(
    (function () { var g = new THREE.CircleGeometry(1, 72); g.rotateX(-Math.PI / 2); return g; })(),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: waterUniforms,
      vertexShader: [
        'uniform mat4 uTexMatrix;',
        'varying vec4 vProj; varying vec3 vW;',
        'void main(){',
        ' vec4 wp = modelMatrix * vec4(position, 1.0);',
        ' vW = wp.xyz;',
        ' vProj = uTexMatrix * vec4(position, 1.0);',
        ' gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uReflect;',
        'uniform float uTime, uFogNear, uFogFar;',
        'uniform vec3 uSunDir, uDeep, uShallow, uSunColor, uFogColor;',
        'uniform vec2 uFalls;',
        'varying vec4 vProj; varying vec3 vW;',
        NOISE_GLSL,
        'void main(){',
        // 3 layers of moving noise -> ripple normal
        ' vec2 p = vW.xz;',
        ' float n1 = fbm2(p * 0.42 + vec2(uTime * 0.10, uTime * 0.07));',
        ' float n2 = fbm2(p * 1.55 - vec2(uTime * 0.16, uTime * 0.05));',
        ' float n3 = vnoise(p * 4.6 + vec2(uTime * 0.28, -uTime * 0.2));',
        ' float hC = n1 * 0.55 + n2 * 0.32 + n3 * 0.13;',
        // stronger ripples radiating from the waterfall
        ' float fd = length(p - uFalls);',
        ' float ripple = sin(fd * 2.6 - uTime * 3.4) * exp(-fd * 0.10) * 0.5;',
        ' vec3 N = normalize(vec3((n1 - 0.5) * 0.34 + (n3 - 0.5) * 0.16 + ripple * 0.30, 1.0,',
        '                         (n2 - 0.5) * 0.34 + (n1 - n3) * 0.12 + ripple * 0.26));',
        ' vec3 V = normalize(cameraPosition - vW);',
        ' float fres = 0.028 + 0.972 * pow(1.0 - max(dot(V, N), 0.0), 5.0);',
        ' vec2 ruv = vProj.xy / max(vProj.w, 0.0001);',
        ' ruv += N.xz * 0.055;',
        ' vec3 refl = texture2D(uReflect, clamp(ruv, 0.001, 0.999)).rgb;',
        ' float depthMix = smoothstep(0.0, 26.0, length((p - vec2(2.0,-6.0)) / vec2(48.0,35.0)) * 30.0);',
        ' vec3 body = mix(uDeep, uShallow, (1.0 - depthMix) * 0.35 + hC * 0.18);',
        ' vec3 col = mix(body, refl * 1.02, clamp(fres * 1.5, 0.10, 0.88));',
        ' col = mix(col, uFogColor * 0.52 + uShallow * 0.45, fres * 0.38);',
        // sun glitter
        ' vec3 H = normalize(V + normalize(uSunDir));',
        ' float spec = pow(max(dot(N, H), 0.0), 240.0) * 2.6 + pow(max(dot(N, H), 0.0), 36.0) * 0.22;',
        ' col += uSunColor * spec;',
        ' float fogF = smoothstep(uFogNear, uFogFar, length(cameraPosition - vW));',
        ' col = mix(col, uFogColor, fogF * 0.85);',
        ' gl_FragColor = vec4(col, 0.97);',
        '}'
      ].join('\n')
    })
  );
  water.position.set(LAKE.x, 0.02, LAKE.z);
  water.scale.set(LAKE.rx + 3, 1, LAKE.rz + 3);
  water.renderOrder = 2;
  scene.add(water);

  /* ---------------- pine forest (steps 3+4) ---------------- */
  var reflHide = [water];
  (function buildForest() {
    var trees = [];
    var tries = 0;
    while (trees.length < (isSoftware ? 240 : 440) && tries < 30000) {
      tries++;
      var x = (rand() * 2 - 1) * 138;
      var z = -102 + rand() * 158;
      var h = heightAt(x, z);
      if (h < 0.7 || h > 36) continue;
      if (lakeDist(x, z) < 1.05) continue;
      if (x > -6 && x < 54 && z < -30 && z > -58) continue;           // cliff face
      if (Math.hypot(x - CABIN.x, z - CABIN.z) < 13) continue;                 // cabin clearing
      if (z > 20 && Math.abs(x) < 62) continue;                       // keep the meadow + camera clear
      var sl = slopeAt(x, z);
      if (sl > 0.95) continue;
      var density = 0.35 + 0.65 * sstep(1.0, 1.45, lakeDist(x, z));  // thicker away from shore
      if (rand() > density) continue;
      var scale = lerp(1.25, 0.62, sstep(2, 34, h)) * (0.8 + rand() * 0.5);
      trees.push({ x: x, y: h - 0.25, z: z, s: scale, rot: rand() * Math.PI * 2, tint: 0.82 + rand() * 0.4 });
    }

    var trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 4.6, 7);
    trunkGeo.translate(0, 2.3, 0);
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x4c3826, roughness: 1 });
    var trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);

    // branch card, edges drooping
    var cardGeo = new THREE.PlaneGeometry(1, 1, 6, 1);
    (function () {
      var p = cardGeo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var px = p.getX(i);
        p.setY(i, p.getY(i) - Math.pow(Math.abs(px) * 2, 2) * 0.14);
      }
      cardGeo.computeVertexNormals();
    })();
    var cardMat = new THREE.MeshStandardMaterial({
      map: branchTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, metalness: 0
    });
    cardMat.onBeforeCompile = function (shader) { injectWorldPos(shader); injectSSS(shader, 0.55); injectSway(shader, 0.012); };
    cardMat.customProgramCacheKey = function () { return 'branch'; };

    var RINGS = isSoftware ? 10 : 14, PER = 3;
    var cards = new THREE.InstancedMesh(cardGeo, cardMat, trees.length * RINGS * PER);
    cards.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: branchTex, alphaTest: 0.42 });

    var m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
        v = new THREE.Vector3(), sv = new THREE.Vector3(), col = new THREE.Color();
    var ci = 0;
    trees.forEach(function (t, ti) {
      var H = 12.5 * t.s;
      e.set(0, t.rot, 0); q.setFromEuler(e);
      m.compose(v.set(t.x, t.y, t.z), q, sv.set(t.s, t.s * (H / 12.5) * 1.15, t.s));
      trunks.setMatrixAt(ti, m);
      for (var r = 0; r < RINGS; r++) {
        var rt = r / (RINGS - 1);
        var cy = t.y + (2.1 + rt * (H - 2.6));
        var w = (5.4 * Math.pow(1 - rt, 0.82) + 0.8) * t.s;
        var ch = (2.9 - rt * 1.1) * t.s;
        for (var k = 0; k < PER; k++) {
          e.set(0.10 + rt * 0.12, t.rot + r * 0.72 + k * Math.PI / 3, 0);
          q.setFromEuler(e);
          m.compose(v.set(t.x, cy, t.z), q, sv.set(w, ch, 1));
          cards.setMatrixAt(ci, m);
          col.setRGB(t.tint * (0.9 + rt * 0.22), t.tint * (0.96 + rt * 0.2), t.tint * 0.9);
          cards.setColorAt(ci, col);
          ci++;
        }
      }
    });
    trunks.castShadow = true; trunks.receiveShadow = true;
    cards.castShadow = true; cards.receiveShadow = true;
    scene.add(trunks); scene.add(cards);
  })();

  /* ---------------- grass, flowers, stones (step 4) ---------------- */
  function crossedPlanes(n) {
    var parts = [];
    for (var i = 0; i < n; i++) {
      var p = new THREE.PlaneGeometry(1, 1);
      p.translate(0, 0.5, 0);
      p.rotateY((i / n) * Math.PI);
      parts.push(p);
    }
    return THREE.BufferGeometryUtils.mergeGeometries(parts);
  }
  function scatter(count, accept) {
    var out = [], tries = 0;
    while (out.length < count && tries < count * 40) {
      tries++;
      var p = accept();
      if (p) out.push(p);
    }
    return out;
  }
  var dummy = new THREE.Object3D(), tmpCol = new THREE.Color();

  var grassMesh = (function () {
    var spots = scatter(isSoftware ? 2000 : 12000, function () {
      var x, z;
      if (rand() < 0.62) { x = (rand() * 2 - 1) * 58; z = 22 + rand() * 62; }        // foreground meadow
      else { var a = rand() * Math.PI * 2, d = 1.0 + rand() * 0.3;                  // shore ring
             x = LAKE.x + Math.cos(a) * LAKE.rx * d; z = LAKE.z + Math.sin(a) * LAKE.rz * d; }
      var h = heightAt(x, z);
      if (h < 0.25 || h > 16) return null;
      if (Math.hypot(x - CABIN.x, z - CABIN.z) < 8) return null;
      return { x: x, y: h - 0.05, z: z };
    });
    var mat = new THREE.MeshStandardMaterial({ map: grassTex, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 1 });
    mat.onBeforeCompile = function (shader) { injectWorldPos(shader); injectSSS(shader, 0.9); injectSway(shader, 0.07); };
    mat.customProgramCacheKey = function () { return 'grass'; };
    var mesh = new THREE.InstancedMesh(crossedPlanes(3), mat, spots.length);
    spots.forEach(function (p, i) {
      var s = 0.6 + rand() * 0.75;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(s * 1.2, s, s * 1.2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      tmpCol.setHSL(0.24 + rand() * 0.04, 0.38, 0.30 + rand() * 0.2);
      mesh.setColorAt(i, tmpCol);
    });
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  })();
  reflHide.push(grassMesh);

  // A field of flowers: dense instanced cards across the meadow, shore ring
  // and cabin clearing, species chosen by patch noise so colours drift in
  // drifts like a real wildflower field instead of confetti.
  var flowerMeshes = (function () {
    var perSpecies = flowerTexes.map(function () { return []; });
    var total = isSoftware ? 4200 : 14000;
    var placed = 0, tries = 0;
    while (placed < total && tries < total * 30) {
      tries++;
      var x, z, r = rand();
      if (r < 0.66) {            // foreground meadow, biased toward the camera
        x = (rand() * 2 - 1) * 60;
        z = 19 + Math.pow(rand(), 0.82) * 66;
      } else if (r < 0.87) {     // shore ring where the grass grows
        var a = rand() * Math.PI * 2, d = 1.015 + rand() * 0.27;
        x = LAKE.x + Math.cos(a) * LAKE.rx * d;
        z = LAKE.z + Math.sin(a) * LAKE.rz * d;
      } else {                   // cabin clearing fringe + forest-edge clearings
        var ca = rand() * Math.PI * 2, cd = 8 + rand() * 15;
        x = CABIN.x + Math.cos(ca) * cd; z = CABIN.z + Math.sin(ca) * cd;
        if (rand() < 0.45) { x = (rand() * 2 - 1) * 76; z = -34 + rand() * 78; }
      }
      var h = heightAt(x, z);
      if (h < 0.35 || h > 14) continue;
      if (lakeDist(x, z) < 1.01) continue;                       // not in the lake
      if (Math.hypot(x - CABIN.x, z - CABIN.z) < 7.5) continue;  // not in the cabin
      if (slopeAt(x, z) > 0.6) continue;                         // not on cliff walls
      // patchiness: dense carpet inside drifts, sparse gaps between them
      var drift = fbm(x * 0.035 + 3, z * 0.035, 3);
      if (drift < 0.30 && rand() < 0.62) continue;
      // species by a second patch field, jittered so drift edges mix
      var patch = fbm(x * 0.045 + 11, z * 0.045 - 7, 3) + (rand() - 0.5) * 0.22;
      var si = Math.max(0, Math.min(flowerTexes.length - 1,
        Math.floor(patch * flowerTexes.length)));
      perSpecies[si].push({ x: x, y: h - 0.04, z: z });
      placed++;
    }
    var geo = crossedPlanes(2);
    return perSpecies.map(function (spots, si) {
      var mat = new THREE.MeshStandardMaterial({
        map: flowerTexes[si], alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9
      });
      mat.onBeforeCompile = function (shader) {
        injectWorldPos(shader); injectSSS(shader, 0.85); injectSway(shader, 0.05);
      };
      mat.customProgramCacheKey = function () { return 'flower' + si; };
      var mesh = new THREE.InstancedMesh(geo, mat, Math.max(spots.length, 1));
      spots.forEach(function (p, i) {
        var s = 0.34 + Math.pow(rand(), 1.35) * 0.5;   // varied heights, below firefly glow
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI, (rand() - 0.5) * 0.14);
        dummy.scale.set(s * 1.7, s, s * 1.7);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        tmpCol.setHSL(0, 0, 0.8 + rand() * 0.2);          // brightness variation only
        mesh.setColorAt(i, tmpCol);
      });
      mesh.count = spots.length;
      mesh.receiveShadow = true;
      scene.add(mesh);
      reflHide.push(mesh);
      return mesh;
    });
  })();

  (function buildStones() {
    var spots = scatter(320, function () {
      var x, z;
      if (rand() < 0.6) { var a = rand() * Math.PI * 2, d = 0.97 + rand() * 0.16;
        x = LAKE.x + Math.cos(a) * LAKE.rx * d; z = LAKE.z + Math.sin(a) * LAKE.rz * d; }
      else { x = (rand() * 2 - 1) * 70; z = -30 + rand() * 82; }
      var h = heightAt(x, z);
      if (h < -0.6 || h > 22) return null;
      return { x: x, y: h, z: z };
    });
    var mat = new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.95, flatShading: true });
    var mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.6, 0), mat, spots.length);
    spots.forEach(function (p, i) {
      var s = 0.35 + Math.pow(rand(), 2) * 1.9;
      dummy.position.set(p.x, p.y + s * 0.12, p.z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(s, s * (0.55 + rand() * 0.4), s * (0.7 + rand() * 0.5));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      var v = 0.72 + rand() * 0.45;
      mesh.setColorAt(i, tmpCol.setRGB(v, v * 0.97, v * 0.92));
    });
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  })();

  /* ---------------- log cabin + dock (step 10 emissives) ---------------- */
  var lampMats = [], lampLights = [];
  (function buildCabin() {
    var cabin = new THREE.Group();
    var baseY = heightAt(CABIN.x, CABIN.z);
    cabin.position.set(CABIN.x, baseY, CABIN.z);
    cabin.rotation.y = 1.02; // front (+z local) faces the lake and camera

    var logMat = new THREE.MeshStandardMaterial({ map: logTex, roughness: 0.92 });
    logTex.repeat.set(1.6, 1);
    var darkWood = new THREE.MeshStandardMaterial({ color: 0x4e3a26, roughness: 0.95 });
    var stoneMat = new THREE.MeshStandardMaterial({ color: 0x6f6a61, roughness: 1, flatShading: true });

    function box(w, h, d, mat, x, y, z, parent) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      (parent || cabin).add(mesh);
      return mesh;
    }
    box(9.6, 0.9, 7.6, stoneMat, 0, 0.45, 0);                 // stone foundation
    box(9, 4.4, 7, logMat, 0, 3.1, 0);                        // log walls
    // gable ends
    var gableShape = new THREE.Shape();
    gableShape.moveTo(-4.5, 0); gableShape.lineTo(4.5, 0); gableShape.lineTo(0, 2.9); gableShape.closePath();
    [-3.48, 3.48].forEach(function (z) {
      var gable = new THREE.Mesh(new THREE.ExtrudeGeometry(gableShape, { depth: 0.14, bevelEnabled: false }), logMat);
      gable.position.set(0, 5.3, z - 0.07);
      gable.castShadow = true; gable.receiveShadow = true;
      cabin.add(gable);
    });
    // roof slabs
    var roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.9 });
    roofTex.repeat.set(3, 1.6);
    var roofAngle = Math.atan2(2.9, 4.5);
    [-1, 1].forEach(function (side) {
      var slab = box(5.9, 0.18, 8.4, roofMat, side * 2.42, 6.72, 0);
      slab.rotation.z = -side * roofAngle;
    });
    box(0.5, 0.24, 8.5, darkWood, 0, 8.28, 0);                // ridge beam
    // chimney
    box(1.1, 3.4, 1.1, stoneMat, -2.6, 7.6, -1.6);
    box(1.4, 0.3, 1.4, stoneMat, -2.6, 9.35, -1.6);

    // glowing windows with frames + mullions
    var winMat = new THREE.MeshStandardMaterial({
      color: 0x2a1c0e, emissive: 0xffa64d, emissiveIntensity: 2.4, roughness: 0.4
    });
    lampMats.push(winMat);
    function window_(x, y, z, rotY) {
      var grp = new THREE.Group();
      grp.position.set(x, y, z); grp.rotation.y = rotY;
      var frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.7, 0.14), darkWood);
      frame.castShadow = true;
      var glass = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.44), winMat);
      glass.position.z = 0.085;
      var mullV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.44, 0.05), darkWood);
      mullV.position.z = 0.1;
      var mullH = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.07, 0.05), darkWood);
      mullH.position.z = 0.1;
      grp.add(frame, glass, mullV, mullH);
      cabin.add(grp);
    }
    window_(-2.7, 3.3, 3.53, 0);
    window_(2.9, 3.3, 3.53, 0);
    window_(4.53, 3.3, -1.4, Math.PI / 2);
    window_(0, 6.4, 3.58, 0); // gable window
    // door + porch
    box(1.25, 2.6, 0.16, darkWood, 0.4, 2.2, 3.55);
    box(6.4, 0.28, 2.4, darkWood, 0, 1.02, 4.6);              // porch deck
    [-2.9, 2.9].forEach(function (x) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 3.1, 8), darkWood);
      post.position.set(x, 2.7, 5.6); post.castShadow = true;
      cabin.add(post);
    });
    var porchRoof = box(6.8, 0.14, 2.9, roofMat, 0, 4.42, 4.75);
    porchRoof.rotation.x = 0.24;
    // firewood stack
    for (var i = 0; i < 14; i++) {
      var log = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.5, 7), darkWood);
      log.rotation.z = Math.PI / 2;
      log.position.set(5.15, 1.15 + Math.floor(i / 5) * 0.34, -2.6 + (i % 5) * 0.37);
      log.castShadow = true;
      cabin.add(log);
    }
    scene.add(cabin);

    // dock reaching into the lake (world space, from the cabin front)
    var dir = new THREE.Vector3(Math.sin(1.02), 0, Math.cos(1.02));
    var start = new THREE.Vector3(CABIN.x, 0, CABIN.z).addScaledVector(dir, 6.5);
    var dock = new THREE.Group();
    var plankMat = new THREE.MeshStandardMaterial({ color: 0x6a5138, roughness: 0.95 });
    for (var p = 0; p < 16; p++) {
      var pos = start.clone().addScaledVector(dir, p * 0.92);
      var plank = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.16, 0.8), plankMat);
      plank.position.set(pos.x, 0.78, pos.z);
      plank.rotation.y = 1.02;
      plank.castShadow = true; plank.receiveShadow = true;
      dock.add(plank);
      if (p % 4 === 0) {
        [-1.05, 1.05].forEach(function (off) {
          var side = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(off);
          var post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.6, 8), darkWood);
          post.position.set(pos.x + side.x, -0.2, pos.z + side.z);
          post.castShadow = true;
          dock.add(post);
        });
      }
    }
    scene.add(dock);

    // lamps: porch + dock end
    var lampMat = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb45c, emissiveIntensity: 3.2 });
    lampMats.push(lampMat);
    function lamp(worldPos) {
      var grp = new THREE.Group();
      grp.position.copy(worldPos);
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.5, 8), darkWood);
      post.position.y = 1.25; post.castShadow = true;
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), lampMat);
      bulb.position.y = 2.62;
      var cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 10), darkWood);
      cap.position.y = 2.92;
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softTex, color: 0xffb45c, transparent: true, opacity: 0.55,
        depthWrite: false, blending: THREE.AdditiveBlending
      }));
      glow.scale.set(2.6, 2.6, 1); glow.position.y = 2.62;
      var light = new THREE.PointLight(0xffa64d, 26, 26, 2);
      light.position.y = 2.62;
      light.visible = !isSoftware; // emissive + glow carry the lamps on CPU renderers
      grp.add(post, bulb, cap, glow, light);
      scene.add(grp);
      lampLights.push(light);
      reflHide.push(glow);
      return grp;
    }
    var dockEnd = start.clone().addScaledVector(dir, 14.6);
    lamp(new THREE.Vector3(dockEnd.x, 0.8, dockEnd.z));
    var porchLampPos = new THREE.Vector3(CABIN.x, baseY + 0.9, CABIN.z).addScaledVector(dir, 6.2);
    lamp(porchLampPos);

    // chimney smoke
    var smoke = [];
    var smokeOrigin = new THREE.Vector3(-2.6, 9.6, -1.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.02)
      .add(new THREE.Vector3(CABIN.x, baseY, CABIN.z));
    for (var s = 0; s < 16; s++) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softTex, color: 0xd8dde2, transparent: true, opacity: 0.2, depthWrite: false
      }));
      sp.userData.phase = s / 16;
      scene.add(sp);
      smoke.push(sp);
      reflHide.push(sp);
    }
    cabin.userData.smoke = smoke;
    cabin.userData.smokeOrigin = smokeOrigin;
    window.__cabin = cabin;
  })();

  /* ---------------- mist on the water (step 9) ---------------- */
  var mistUniforms = { uTime: timeU, uOpacity: { value: 0.5 }, uColor: { value: new THREE.Color(0xf3e2cc) } };
  [0.55, 1.15, 1.9].forEach(function (y, idx) {
    var mist = new THREE.Mesh(
      new THREE.PlaneGeometry(LAKE.rx * 1.9, LAKE.rz * 1.9),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: mistUniforms,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: [
          'varying vec2 vUv; uniform float uTime, uOpacity; uniform vec3 uColor;',
          NOISE_GLSL,
          'void main(){',
          ' vec2 c = (vUv - 0.5) * 2.0;',
          ' float fall = smoothstep(1.0, 0.35, length(c));',
          ' float n = fbm2(vUv * vec2(5.0, 3.2) + vec2(uTime * 0.016, uTime * 0.004) + ' + (idx * 7.3).toFixed(1) + ');',
          ' float n2 = fbm2(vUv * vec2(11.0, 7.0) - vec2(uTime * 0.022, 0.0) + ' + (idx * 3.1).toFixed(1) + ');',
          ' float a = fall * smoothstep(0.42, 0.85, n * 0.7 + n2 * 0.45) * uOpacity;',
          ' gl_FragColor = vec4(uColor, a);',
          '}'
        ].join('\n')
      })
    );
    mist.rotation.x = -Math.PI / 2;
    mist.position.set(LAKE.x, y, LAKE.z);
    mist.renderOrder = 6 + idx;
    scene.add(mist);
    reflHide.push(mist);
  });

  /* drifting pollen / golden dust in the meadow light */
  var pollen = (function () {
    var N = 320, posArr = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      var x = (rand() * 2 - 1) * 46, z = 8 + rand() * 40;
      posArr[i * 3] = x;
      posArr[i * 3 + 1] = Math.max(heightAt(x, z), 0.4) + 0.4 + rand() * 3.4;
      posArr[i * 3 + 2] = z;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    var pts = new THREE.Points(geo, new THREE.PointsMaterial({
      map: softTex, color: 0xffd9a0, size: 0.34, transparent: true, opacity: 0.5,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    }));
    scene.add(pts);
    reflHide.push(pts);
    return pts;
  })();

  /* ---------------- post: gentle bloom (step 10) ---------------- */
  var composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  var bloom = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.34, 0.65, 0.82);
  composer.addPass(bloom);
  composer.addPass(new THREE.OutputPass());

  /* ---------------- light presets ---------------- */
  function preset(o) {
    return {
      sunPos: new THREE.Vector3(o.sun[0], o.sun[1], o.sun[2]),
      sunColor: new THREE.Color(o.sunColor), sunI: o.sunI,
      hemiSky: new THREE.Color(o.hemiSky), hemiGround: new THREE.Color(o.hemiGround), hemiI: o.hemiI,
      bounceI: o.bounceI,
      fog: new THREE.Color(o.fog), fogNear: o.fogNear, fogFar: o.fogFar,
      zenith: new THREE.Color(o.zenith), horizon: new THREE.Color(o.horizon),
      skySun: new THREE.Color(o.skySun), cloud: new THREE.Color(o.cloud),
      deep: new THREE.Color(o.deep), shallow: new THREE.Color(o.shallow),
      exposure: o.exposure, bloom: o.bloom, lamp: o.lamp, sss: o.sss, mist: o.mist,
      mistColor: new THREE.Color(o.mistColor)
    };
  }
  var PRESETS = {
    golden: preset({
      sun: [-122, 36, -96], sunColor: 0xffc98a, sunI: 3.4,
      hemiSky: 0x9db8d8, hemiGround: 0x4a4438, hemiI: 0.55, bounceI: 0.32,
      fog: 0xb3b6ae, fogNear: 100, fogFar: 440,
      zenith: 0x3d72a8, horizon: 0xf6cf9a, skySun: 0xffd9a0, cloud: 0xf7e3c8,
      deep: 0x12363e, shallow: 0x2e6468,
      exposure: 1.18, bloom: 0.34, lamp: 1.0, sss: 0.85, mist: 0.17, mistColor: 0xf3e2cc
    }),
    midday: preset({
      sun: [70, 150, 55], sunColor: 0xfff2dd, sunI: 3.1,
      hemiSky: 0xbcd6f2, hemiGround: 0x5a5c48, hemiI: 0.85, bounceI: 0.18,
      fog: 0xbcccd8, fogNear: 130, fogFar: 520,
      zenith: 0x2f6fb8, horizon: 0xcfe0ea, skySun: 0xfff6e0, cloud: 0xffffff,
      deep: 0x17424e, shallow: 0x35707a,
      exposure: 1.0, bloom: 0.16, lamp: 0.12, sss: 0.3, mist: 0.07, mistColor: 0xe8eef2
    }),
    dusk: preset({
      sun: [-130, 13, -70], sunColor: 0xff8f52, sunI: 2.1,
      hemiSky: 0x5a6a9e, hemiGround: 0x33303a, hemiI: 0.42, bounceI: 0.1,
      fog: 0x8d7d8e, fogNear: 70, fogFar: 360,
      zenith: 0x27355e, horizon: 0xe88a5c, skySun: 0xffab66, cloud: 0xc99a94,
      deep: 0x0e2430, shallow: 0x1e4048,
      exposure: 1.06, bloom: 0.55, lamp: 1.65, sss: 1.0, mist: 0.3, mistColor: 0xe6c4b2
    })
  };
  var cur = preset({
    sun: [-122, 36, -96], sunColor: 0xffc98a, sunI: 3.4,
    hemiSky: 0x9db8d8, hemiGround: 0x4a4438, hemiI: 0.55, bounceI: 0.32,
    fog: 0xb3b6ae, fogNear: 100, fogFar: 440,
    zenith: 0x3d72a8, horizon: 0xf6cf9a, skySun: 0xffd9a0, cloud: 0xf7e3c8,
    deep: 0x12363e, shallow: 0x2e6468,
    exposure: 1.18, bloom: 0.34, lamp: 1.0, sss: 0.85, mist: 0.17, mistColor: 0xf3e2cc
  });
  var target = PRESETS.golden;
  var shadowDirty = true;

  function applyPreset() {
    sun.position.copy(cur.sunPos);
    sun.color.copy(cur.sunColor); sun.intensity = cur.sunI;
    sunDirU.value.copy(cur.sunPos).normalize();
    hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround); hemi.intensity = cur.hemiI;
    bounce.intensity = cur.bounceI;
    scene.fog.color.copy(cur.fog); scene.fog.near = cur.fogNear; scene.fog.far = cur.fogFar;
    skyUniforms.uZenith.value.copy(cur.zenith);
    skyUniforms.uHorizon.value.copy(cur.horizon);
    skyUniforms.uSunColor.value.copy(cur.skySun);
    skyUniforms.uCloud.value.copy(cur.cloud);
    waterUniforms.uDeep.value.copy(cur.deep);
    waterUniforms.uShallow.value.copy(cur.shallow);
    waterUniforms.uSunColor.value.copy(cur.sunColor);
    waterUniforms.uFogColor.value.copy(cur.fog);
    waterUniforms.uFogNear.value = cur.fogNear;
    waterUniforms.uFogFar.value = cur.fogFar;
    mistUniforms.uOpacity.value = cur.mist;
    mistUniforms.uColor.value.copy(cur.mistColor);
    renderer.toneMappingExposure = cur.exposure;
    bloom.strength = cur.bloom;
    sssU.value = cur.sss;
    lampMats[0].emissiveIntensity = 2.4 * cur.lamp;
    if (lampMats[1]) lampMats[1].emissiveIntensity = 3.2 * cur.lamp;
    lampLights.forEach(function (l) { l.intensity = 26 * cur.lamp; });
  }
  function lerpPreset(dt) {
    var t = 1 - Math.exp(-dt * 2.4);
    if (t < 0.0005) return;
    var moved = cur.sunPos.distanceTo(target.sunPos) > 0.05;
    cur.sunPos.lerp(target.sunPos, t);
    ['sunColor', 'hemiSky', 'hemiGround', 'fog', 'zenith', 'horizon', 'skySun', 'cloud', 'deep', 'shallow', 'mistColor']
      .forEach(function (k) { cur[k].lerp(target[k], t); });
    ['sunI', 'hemiI', 'bounceI', 'fogNear', 'fogFar', 'exposure', 'bloom', 'lamp', 'sss', 'mist']
      .forEach(function (k) { cur[k] = lerp(cur[k], target[k], t); });
    if (moved) shadowDirty = true;
    applyPreset();
  }

  /* ---------------- game: Valley Explorer ---------------- */
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var camTarget = new THREE.Vector3(-8, 6.5, -24);
  var portrait = window.innerWidth / window.innerHeight < 0.8;
  var az = portrait ? 0.07 : 0.17, el = portrait ? 0.15 : 0.055, dist = portrait ? 130 : 86;
  var isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  function frameCamera() {
    var aspect = window.innerWidth / window.innerHeight;
    camera.fov = aspect < 0.8 ? 74 : (aspect < 1.2 ? 62 : 58);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  var player = {
    x: 0, z: 48, y: 0, yaw: 0.12, pitch: -0.04,
    eyeSmooth: 0, bobPhase: 0, moving: 0
  };
  var game = {
    state: 'menu', // menu | playing | won
    elapsed: 0, found: 0, total: 20,
    best: null, toastUntil: 0, shadowTimer: 0
  };
  try {
    var savedBest = parseFloat(localStorage.getItem('valley-explorer-best'));
    if (isFinite(savedBest) && savedBest > 0) game.best = savedBest;
  } catch (e) { /* private mode */ }

  var hudEl = document.getElementById('hud');
  var countEl = document.getElementById('count');
  var countPill = document.getElementById('countPill');
  var timerEl = document.getElementById('timer');
  var bestPill = document.getElementById('bestPill');
  var bestEl = document.getElementById('best');
  var crosshairEl = document.getElementById('crosshair');
  var toastEl = document.getElementById('toast');
  var flashEl = document.getElementById('flash');
  var startScreen = document.getElementById('startScreen');
  var winScreen = document.getElementById('winScreen');
  var startBtn = document.getElementById('startBtn');
  var againBtn = document.getElementById('againBtn');
  var joystickEl = document.getElementById('joystick');
  var stickEl = document.getElementById('stick');
  var sprintBtn = document.getElementById('sprintBtn');

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }
  function refreshBestUI() {
    if (game.best !== null) {
      bestPill.hidden = false;
      bestEl.textContent = fmtTime(game.best);
      var sb = document.getElementById('startBest');
      sb.hidden = false;
      sb.textContent = 'Best time: ' + fmtTime(game.best);
    }
  }
  refreshBestUI();
  function toast(msg, now) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    game.toastUntil = now + 2.6;
  }

  /* fireflies: meadow, shores, forest, cabin, dock, waterfall base */
  var FIREFLY_SPOTS = [
    [0, 42], [-18, 52], [20, 38], [34, 55],          // meadow
    [-12, 27], [16, 25], [42, 10],                   // south + east shore
    [52, -8], [45, -23],                             // east shore / forest edge
    [24, -36], [27, -35],                            // waterfall base
    [-32, -28], [-44, -10],                          // north-west shore
    [-29.5, 21.5], [-43, 9],                         // cabin porch + side
    [-17, 28.5],                                     // dock end
    [-58, 2], [62, 16], [-52, 34], [8, 60]           // forest + far meadow
  ];
  var fireflies = [];
  (function buildFireflies() {
    var coreGeo = new THREE.SphereGeometry(0.13, 12, 10);
    FIREFLY_SPOTS.forEach(function (spot, i) {
      var x = spot[0], z = spot[1];
      var groundY = Math.max(heightAt(x, z), 0.15);
      var grp = new THREE.Group();
      var coreMat = new THREE.MeshStandardMaterial({
        color: 0x443a10, emissive: 0xffd94d, emissiveIntensity: 4.2, roughness: 0.4
      });
      var core = new THREE.Mesh(coreGeo, coreMat);
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softTex, color: 0xffcf4d, transparent: true, opacity: 0.78,
        depthWrite: false, blending: THREE.AdditiveBlending
      }));
      glow.scale.set(2.4, 2.4, 1);
      grp.add(core, glow);
      grp.position.set(x, groundY + 1.55, z);
      scene.add(grp);
      fireflies.push({
        grp: grp, glow: glow, core: core, x: x, z: z,
        baseY: groundY + 1.55, phase: i * 1.37, taken: false
      });
    });
  })();

  /* collect burst particles */
  var bursts = [];
  function spawnBurst(x, y, z) {
    var N = 42, posArr = new Float32Array(N * 3), vel = [];
    for (var i = 0; i < N; i++) {
      posArr[i * 3] = x; posArr[i * 3 + 1] = y; posArr[i * 3 + 2] = z;
      var a = rand() * Math.PI * 2, up = rand() * 2.4 + 0.6, sp = 0.8 + rand() * 2.2;
      vel.push([Math.cos(a) * sp, up, Math.sin(a) * sp]);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    var mat = new THREE.PointsMaterial({
      map: softTex, color: 0xffe27a, size: 0.42, transparent: true, opacity: 1,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    });
    var pts = new THREE.Points(geo, mat);
    scene.add(pts);
    bursts.push({ pts: pts, vel: vel, age: 0 });
  }
  function updateBursts(dt) {
    for (var b = bursts.length - 1; b >= 0; b--) {
      var burst = bursts[b];
      burst.age += dt;
      var attr = burst.pts.geometry.attributes.position;
      for (var i = 0; i < burst.vel.length; i++) {
        var v = burst.vel[i];
        v[1] -= dt * 2.6;
        attr.setXYZ(i,
          attr.getX(i) + v[0] * dt,
          attr.getY(i) + v[1] * dt,
          attr.getZ(i) + v[2] * dt);
      }
      attr.needsUpdate = true;
      burst.pts.material.opacity = Math.max(0, 1 - burst.age / 0.85);
      if (burst.age > 0.85) {
        scene.remove(burst.pts);
        burst.pts.geometry.dispose();
        burst.pts.material.dispose();
        bursts.splice(b, 1);
      }
    }
  }

  function resetGame() {
    player.x = 0; player.z = 48; player.yaw = 0.12; player.pitch = -0.04;
    player.eyeSmooth = heightAt(player.x, player.z) + 1.7;
    game.elapsed = 0; game.found = 0;
    fireflies.forEach(function (f) { f.taken = false; f.grp.visible = true; });
    countEl.textContent = '0 / ' + game.total;
    timerEl.textContent = '0:00';
    // back to golden hour
    target = PRESETS.golden;
    cur = preset({
      sun: [-122, 36, -96], sunColor: 0xffc98a, sunI: 3.4,
      hemiSky: 0x9db8d8, hemiGround: 0x4a4438, hemiI: 0.55, bounceI: 0.32,
      fog: 0xb3b6ae, fogNear: 100, fogFar: 440,
      zenith: 0x3d72a8, horizon: 0xf6cf9a, skySun: 0xffd9a0, cloud: 0xf7e3c8,
      deep: 0x12363e, shallow: 0x2e6468,
      exposure: 1.18, bloom: 0.34, lamp: 1.0, sss: 0.85, mist: 0.17, mistColor: 0xf3e2cc
    });
    applyPreset();
    shadowDirty = true;
  }
  function startGame() {
    resetGame();
    game.state = 'playing';
    startScreen.hidden = true;
    winScreen.hidden = true;
    hudEl.hidden = false;
    crosshairEl.hidden = false;
    if (isTouch) { joystickEl.hidden = false; sprintBtn.hidden = false; }
    toast('Find 20 fireflies before dark', performance.now() / 1000);
    if (!isTouch && renderer.domElement.requestPointerLock) {
      try { renderer.domElement.requestPointerLock(); } catch (e) { /* drag-look still works */ }
    }
  }
  function winGame() {
    game.state = 'won';
    var t = game.elapsed;
    var isBest = game.best === null || t < game.best;
    if (isBest) {
      game.best = t;
      try { localStorage.setItem('valley-explorer-best', String(t)); } catch (e) { /* ignore */ }
    }
    refreshBestUI();
    document.getElementById('winTime').textContent = fmtTime(t);
    document.getElementById('winBest').textContent = isBest
      ? 'New best time!'
      : 'Best time: ' + fmtTime(game.best);
    hudEl.hidden = true;
    crosshairEl.hidden = true;
    joystickEl.hidden = true;
    sprintBtn.hidden = true;
    toastEl.hidden = true;
    winScreen.hidden = false;
    if (document.exitPointerLock) document.exitPointerLock();
  }
  startBtn.addEventListener('click', startGame);
  againBtn.addEventListener('click', startGame);

  /* input: keys + pointer-lock / drag look + touch joystick */
  var keys = {};
  window.addEventListener('keydown', function (ev) {
    keys[ev.code] = true;
    if (game.state === 'playing' && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].indexOf(ev.code) >= 0) ev.preventDefault();
  });
  window.addEventListener('keyup', function (ev) { keys[ev.code] = false; });
  window.addEventListener('blur', function () { keys = {}; joy.active = false; joy.x = 0; joy.y = 0; });

  var lookPointers = new Map();
  var el2 = renderer.domElement;
  el2.addEventListener('pointerdown', function (ev) {
    if (game.state !== 'playing') return;
    lookPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { el2.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    if (!isTouch && document.pointerLockElement !== el2 && el2.requestPointerLock) {
      try { el2.requestPointerLock(); } catch (e) { /* ignore */ }
    }
  });
  el2.addEventListener('pointermove', function (ev) {
    if (game.state !== 'playing') return;
    if (document.pointerLockElement === el2) {
      player.yaw -= ev.movementX * 0.0021;
      player.pitch = clamp(player.pitch - ev.movementY * 0.0021, -1.25, 1.25);
      return;
    }
    if (!lookPointers.has(ev.pointerId)) return;
    var prev = lookPointers.get(ev.pointerId);
    lookPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    player.yaw -= (ev.clientX - prev.x) * 0.0042;
    player.pitch = clamp(player.pitch - (ev.clientY - prev.y) * 0.0042, -1.25, 1.25);
  });
  function endLook(ev) { lookPointers.delete(ev.pointerId); }
  el2.addEventListener('pointerup', endLook);
  el2.addEventListener('pointercancel', endLook);

  var joy = { active: false, id: null, x: 0, y: 0 };
  function joyMove(ev) {
    var rect = joystickEl.getBoundingClientRect();
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    var dx = ev.clientX - cx, dy = ev.clientY - cy;
    var max = rect.width / 2 - 8;
    var len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    joy.x = dx / max; joy.y = dy / max;
    stickEl.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
  }
  joystickEl.addEventListener('pointerdown', function (ev) {
    joy.active = true; joy.id = ev.pointerId;
    try { joystickEl.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    joyMove(ev);
    ev.preventDefault();
  });
  joystickEl.addEventListener('pointermove', function (ev) {
    if (joy.active && ev.pointerId === joy.id) joyMove(ev);
  });
  function joyEnd(ev) {
    if (ev.pointerId !== joy.id) return;
    joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
    stickEl.style.transform = 'translate(-50%,-50%)';
  }
  joystickEl.addEventListener('pointerup', joyEnd);
  joystickEl.addEventListener('pointercancel', joyEnd);

  var touchSprint = false;
  sprintBtn.addEventListener('pointerdown', function (ev) {
    touchSprint = !touchSprint;
    sprintBtn.setAttribute('aria-pressed', touchSprint ? 'true' : 'false');
    ev.preventDefault();
  });

  function walkable(x, z) {
    if (x < -88 || x > 88 || z < -40 || z > 88) return false;
    var h = heightAt(x, z);
    if (h < -0.55) return false;                    // deep water
    if (h > 24) return false;                       // mountains / cliff top
    if (slopeAt(x, z) > 1.75) return false;         // too steep
    if (Math.hypot(x - CABIN.x, z - CABIN.z) < 5.6) return false; // cabin walls
    return true;
  }

  var COLOR_KEYS = ['sunColor','hemiSky','hemiGround','fog','zenith','horizon','skySun','cloud','deep','shallow','mistColor'];
  var NUM_KEYS = ['sunI','hemiI','bounceI','fogNear','fogFar','exposure','bloom','lamp','sss','mist'];
  function blendToDusk(t) {
    var a = PRESETS.golden, b = PRESETS.dusk;
    cur.sunPos.lerpVectors(a.sunPos, b.sunPos, t);
    COLOR_KEYS.forEach(function (k) { cur[k].lerpColors(a[k], b[k], t); });
    NUM_KEYS.forEach(function (k) { cur[k] = lerp(a[k], b[k], t); });
    applyPreset();
  }

  function collectCheck(now) {
    for (var i = 0; i < fireflies.length; i++) {
      var f = fireflies[i];
      if (f.taken) continue;
      var dx = player.x - f.x, dz = player.z - f.z;
      if (dx * dx + dz * dz < 2.7 * 2.7) {
        f.taken = true;
        f.grp.visible = false;
        game.found++;
        countEl.textContent = game.found + ' / ' + game.total;
        countPill.classList.remove('pop');
        void countPill.offsetWidth;
        countPill.classList.add('pop');
        flashEl.classList.remove('go');
        void flashEl.offsetWidth;
        flashEl.classList.add('go');
        spawnBurst(f.x, f.grp.position.y, f.z);
        var left = game.total - game.found;
        if (left === 10) toast('Halfway — 10 to go', now);
        else if (left === 5) toast('Only 5 left — check the waterfall and forest', now);
        else if (left === 1) toast('One last firefly…', now);
        if (game.found >= game.total) winGame();
      }
    }
  }

  function updateGame(dt, now, rawDt) {
    // firefly bobbing / pulsing in every state (menu backdrop too)
    fireflies.forEach(function (f) {
      if (f.taken) return;
      f.grp.position.y = f.baseY + Math.sin(now * 1.6 + f.phase) * 0.28;
      f.grp.position.x = f.x + Math.sin(now * 0.7 + f.phase * 2.1) * 0.35;
      f.grp.position.z = f.z + Math.cos(now * 0.55 + f.phase * 1.6) * 0.35;
      var pulse = 1.85 + Math.sin(now * 3.1 + f.phase * 3.0) * 0.45;
      f.glow.scale.set(pulse, pulse, 1);
      f.glow.material.opacity = 0.62 + Math.sin(now * 3.1 + f.phase * 3.0) * 0.2;
    });
    updateBursts(dt);
    if (toastEl.hidden === false && now > game.toastUntil) toastEl.hidden = true;
    if (game.state !== 'playing') return;

    game.elapsed += rawDt;
    timerEl.textContent = fmtTime(game.elapsed);
    // golden hour -> dusk over four minutes, then holds at dusk
    blendToDusk(clamp(game.elapsed / 240, 0, 1));
    game.shadowTimer += dt;
    if (game.shadowTimer > 2.5) { game.shadowTimer = 0; shadowDirty = true; }

    var fwdIn = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
    var strafeIn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    var len = Math.hypot(fwdIn, strafeIn);
    player.moving = len > 0.08 ? Math.min(len, 1) : 0;
    if (len > 0.08) {
      fwdIn /= Math.max(len, 1); strafeIn /= Math.max(len, 1);
      var sprint = keys.ShiftLeft || keys.ShiftRight || touchSprint;
      var speed = (sprint ? 15.5 : 8.6) * Math.min(len, 1);
      var sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
      // forward = (-sin yaw, -cos yaw); right = (cos yaw, -sin yaw)
      var vx = (-sinY * fwdIn + cosY * strafeIn) * speed;
      var vz = (-cosY * fwdIn - sinY * strafeIn) * speed;
      var nx = player.x + vx * dt, nz = player.z + vz * dt;
      if (walkable(nx, nz)) { player.x = nx; player.z = nz; }
      else if (walkable(nx, player.z)) { player.x = nx; }
      else if (walkable(player.x, nz)) { player.z = nz; }
      player.bobPhase += dt * (sprint ? 11 : 8);
    }
    collectCheck(now);
  }

  function placeCamera(now) {
    if (game.state === 'playing' || game.state === 'won') {
      var groundY = Math.max(heightAt(player.x, player.z), 0.12);
      var eyeTarget = groundY + 1.7;
      player.eyeSmooth = lerp(player.eyeSmooth || eyeTarget, eyeTarget, 0.16);
      var bob = reducedMotion ? 0 : Math.sin(player.bobPhase) * 0.055 * player.moving;
      camera.position.set(player.x, player.eyeSmooth + bob, player.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(player.pitch, player.yaw, 0);
      return;
    }
    // menu backdrop: slow orbit over the meadow, like the original scene
    var a = az + (reducedMotion ? 0 : Math.sin(now * 0.045) * 0.055);
    var e2 = el + (reducedMotion ? 0 : Math.sin(now * 0.033 + 1.7) * 0.012);
    camera.position.set(
      camTarget.x + dist * Math.sin(a) * Math.cos(e2),
      camTarget.y + dist * Math.sin(e2),
      camTarget.z + dist * Math.cos(a) * Math.cos(e2)
    );
    var groundY2 = heightAt(camera.position.x, camera.position.z) + 1.7;
    if (camera.position.y < groundY2) camera.position.y = groundY2;
    camera.lookAt(camTarget);
  }

  /* test / debug hook */
  window.ValleyExplorer = {
    game: game, player: player, fireflies: fireflies,
    heightAt: heightAt, walkable: walkable,
    start: startGame,
    teleport: function (x, z) { player.x = x; player.z = z; player.eyeSmooth = Math.max(heightAt(x, z), 0.12) + 1.7; }
  };

  /* ---------------- planar reflection pass ---------------- */
  var virtualCam = new THREE.PerspectiveCamera();
  var clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.04);
  var bias = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1
  );
  var tmpV = new THREE.Vector3(), tmpUp = new THREE.Vector3();
  function renderReflection() {
    virtualCam.fov = camera.fov; virtualCam.aspect = camera.aspect;
    virtualCam.near = camera.near; virtualCam.far = camera.far;
    virtualCam.updateProjectionMatrix();
    virtualCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    camera.getWorldDirection(tmpV).add(camera.position);
    tmpV.y = -tmpV.y;
    tmpUp.setFromMatrixColumn(camera.matrixWorld, 1);
    tmpUp.y = -tmpUp.y;
    virtualCam.up.copy(tmpUp);
    virtualCam.lookAt(tmpV);
    virtualCam.updateMatrixWorld();
    waterUniforms.uTexMatrix.value
      .copy(bias)
      .multiply(virtualCam.projectionMatrix)
      .multiply(virtualCam.matrixWorldInverse)
      .multiply(water.matrixWorld);
    reflHide.forEach(function (o) { o.visible = false; });
    renderer.clippingPlanes = [clipPlane];
    renderer.setRenderTarget(reflRT);
    renderer.render(scene, virtualCam);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
    reflHide.forEach(function (o) { o.visible = true; });
  }

  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    var rw = Math.min(isSoftware ? 512 : 1024, Math.max(384, (w * 0.6) | 0));
    reflRT.setSize(rw, Math.max(384, (rw * h / w) | 0));
    frameCamera();
  }
  window.addEventListener('resize', onResize);
  onResize();
  applyPreset();

  /* ---------------- main loop ---------------- */
  var startMs = performance.now(), lastMs = startMs;
  var firstFrame = true, frameCount = 0;
  var lastRenderMs = 0;
  function tick() {
    requestAnimationFrame(tick);
    var nowMs = performance.now();
    if (isSoftware && nowMs - lastRenderMs < 90) return; // ~11 fps cap leaves CPU for the compositor
    lastRenderMs = nowMs;
    var rawDt = Math.min((nowMs - lastMs) / 1000, 0.5);
    var dt = Math.min(rawDt, 0.1);
    lastMs = nowMs;
    var now = (nowMs - startMs) / 1000;
    timeU.value = reducedMotion ? now * 0.35 : now;
    updateGame(dt, now, rawDt);
    placeCamera(now);
    // smoke puffs
    var cabin = window.__cabin;
    if (cabin) {
      var origin = cabin.userData.smokeOrigin;
      cabin.userData.smoke.forEach(function (sp) {
        var t = (now * 0.07 + sp.userData.phase) % 1;
        sp.position.set(
          origin.x + t * 4.6 + Math.sin(now * 0.5 + sp.userData.phase * 9) * 0.5,
          origin.y + t * 8.5,
          origin.z + t * 1.6
        );
        var s = 1.1 + t * 4.6;
        sp.scale.set(s, s, 1);
        sp.material.opacity = 0.24 * Math.sin(Math.PI * Math.min(t * 1.15, 1));
      });
    }
    pollen.position.y = Math.sin(now * 0.4) * 0.35;
    pollen.position.x = Math.sin(now * 0.11) * 1.6;
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    frameCount++;
    try {
      if (!isSoftware || frameCount % 10 === 1) renderReflection();
      if (isSoftware) renderer.render(scene, camera);
      else composer.render();
    } catch (err) {
      showError('The valley hit a rendering problem: ' + err.message);
      throw err;
    }
    if (firstFrame) {
      firstFrame = false;
      document.getElementById('loading').classList.add('done');
      startBtn.disabled = false;
      startBtn.textContent = 'Start exploring';
    }
  }
  tick();
}
window.addEventListener('DOMContentLoaded', function () { setTimeout(startValley, 40); });
