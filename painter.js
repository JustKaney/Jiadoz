/* Jiadoz painting engine - deterministic procedural scene from a prompt seed.
   Produces 5 layers: sketch -> outline -> color -> details -> shading.
   Swap these functions with a real image API later; the UI stays the same. */
const Painter = (() => {
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const PALETTES = [
    { sky: ["#ffd9a0", "#ff9a76", "#c56cf0"], sun: "#fff3b0", mtn: ["#8e6cc9", "#6a4c93"], tree: "#2d6a4f", house: "#e07a5f", river: "#48cae4" },
    { sky: ["#a8dadc", "#457b9d", "#1d3557"], sun: "#f1fa8c", mtn: ["#6d6875", "#4a4e69"], tree: "#40916c", house: "#f4a261", river: "#74c0fc" },
    { sky: ["#ffe5ec", "#ffc2d1", "#ffb7b2"], sun: "#fff5ba", mtn: ["#b5838d", "#6d6875"], tree: "#52796f", house: "#e5989b", river: "#90e0ef" },
    { sky: ["#0f2027", "#203a43", "#2c5364"], sun: "#f8f9fa", mtn: ["#3a506b", "#1c2541"], tree: "#5bc0be", house: "#fca311", river: "#64dfdf" },
  ];

  function scene(prompt, w, h) {
    const r = rng(hash(prompt || "jiadoz"));
    const p = PALETTES[Math.floor(r() * PALETTES.length)];
    const night = p.sky[0] === "#0f2027";
    const s = { w, h, r, p, night,
      sunX: w * (0.15 + r() * 0.7), sunY: h * (0.12 + r() * 0.2), sunR: 26 + r() * 22,
      mtn1: ridge(r, w, h, 0.55), mtn2: ridge(r, w, h, 0.68),
      trees: Array.from({ length: 3 + Math.floor(r() * 3) }, () => ({ x: w * (0.08 + r() * 0.84), y: h * (0.66 + r() * 0.16), s: 0.7 + r() * 0.8 })),
      house: { x: w * (0.25 + r() * 0.45), y: h * 0.62, w: 90 + r() * 50, h: 60 + r() * 30 },
      riverY: h * (0.8 + r() * 0.06) };
    return s;
  }
  function ridge(r, w, h, base) {
    const pts = [{ x: 0, y: h * base }], n = 4 + Math.floor(r() * 3);
    for (let i = 1; i <= n; i++) pts.push({ x: w * i / n, y: h * (base - r() * 0.28) });
    pts.push({ x: w, y: h * base }); return pts;
  }
  const jitter = (r, amt) => (r() - 0.5) * amt;

  function skyGrad(ctx, s) { const g = ctx.createLinearGradient(0, 0, 0, s.h); g.addColorStop(0, s.p.sky[0]); g.addColorStop(0.6, s.p.sky[1]); g.addColorStop(1, s.p.sky[2]); return g; }

  /* --- shared shape drawers (used by every stage with different styles) --- */
  function drawSun(ctx, s) { ctx.beginPath(); ctx.arc(s.sunX, s.sunY, s.sunR, 0, 7); ctx.fill(); ctx.stroke(); }
  function drawRidge(ctx, s, pts) { ctx.beginPath(); ctx.moveTo(0, s.h); pts.forEach(pt => ctx.lineTo(pt.x, pt.y)); ctx.lineTo(s.w, s.h); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  function drawTree(ctx, s, t) {
    ctx.beginPath();
    ctx.moveTo(t.x, t.y); ctx.lineTo(t.x, t.y - 52 * t.s);
    ctx.moveTo(t.x - 16 * t.s, t.y - 8 * t.s); ctx.lineTo(t.x, t.y - 30 * t.s); ctx.lineTo(t.x + 16 * t.s, t.y - 8 * t.s);
    ctx.stroke();
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(t.x + jitter(s.r, 24 * t.s), t.y - (58 + i * 16) * t.s, (22 - i * 5) * t.s, 0, 7); ctx.fill(); ctx.stroke(); }
  }
  function drawHouse(ctx, s, hs) {
    const { x, y, w, h } = hs;
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 8, y); ctx.lineTo(x + w / 2, y - h * 0.7); ctx.lineTo(x + w + 8, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeRect(x + w * 0.4, y + h * 0.45, w * 0.2, h * 0.55);
    ctx.strokeRect(x + w * 0.12, y + h * 0.2, w * 0.18, h * 0.25);
    ctx.strokeRect(x + w * 0.7, y + h * 0.2, w * 0.18, h * 0.25);
  }
  function drawRiver(ctx, s) {
    ctx.beginPath(); ctx.moveTo(0, s.riverY);
    for (let x = 0; x <= s.w; x += 32) ctx.lineTo(x, s.riverY + Math.sin(x / 40) * 8);
    ctx.lineTo(s.w, s.h); ctx.lineTo(0, s.h); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  const stages = {
    sketch(ctx, s) {
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, s.w, s.h);
      ctx.strokeStyle = "#b8b8c8"; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]);
      ctx.fillStyle = "rgba(180,180,200,0.15)";
      drawSun(ctx, s);
      drawRidge(ctx, s, s.mtn1); drawRidge(ctx, s, s.mtn2);
      s.trees.forEach(t => drawTree(ctx, s, t));
      drawHouse(ctx, s, s.house); drawRiver(ctx, s);
      ctx.setLineDash([]);
      // construction lines
      ctx.strokeStyle = "#d0d0e0"; ctx.beginPath();
      ctx.moveTo(s.w / 2, 0); ctx.lineTo(s.w / 2, s.h); ctx.moveTo(0, s.h * 0.62); ctx.lineTo(s.w, s.h * 0.62); ctx.stroke();
    },
    outline(ctx, s) {
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, s.w, s.h);
      ctx.strokeStyle = "#2b2b3a"; ctx.lineWidth = 2.2; ctx.setLineDash([]);
      ctx.fillStyle = "rgba(0,0,0,0)"; ctx.fillStyle = "#fff";
      drawSun(ctx, s); drawRidge(ctx, s, s.mtn1); drawRidge(ctx, s, s.mtn2);
      s.trees.forEach(t => drawTree(ctx, s, t));
      drawHouse(ctx, s, s.house); drawRiver(ctx, s);
    },
    color(ctx, s) {
      ctx.fillStyle = skyGrad(ctx, s); ctx.fillRect(0, 0, s.w, s.h);
      ctx.strokeStyle = "transparent"; ctx.setLineDash([]);
      ctx.fillStyle = s.p.sun; drawSun(ctx, s);
      ctx.fillStyle = s.p.mtn[1]; drawRidge(ctx, s, s.mtn1);
      ctx.fillStyle = s.p.mtn[0]; drawRidge(ctx, s, s.mtn2);
      ctx.fillStyle = s.p.river; drawRiver(ctx, s);
      ctx.fillStyle = s.p.house; drawHouse(ctx, s, s.house);
      ctx.fillStyle = s.p.tree; s.trees.forEach(t => drawTree(ctx, s, t));
    },
    details(ctx, s) {
      // draws on top of color layer
      ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1.4;
      // sun rays / craters
      if (s.night) { ctx.fillStyle = "rgba(255,255,255,0.85)";
        for (let i = 0; i < 22; i++) ctx.fillRect(s.r() * s.w, s.r() * s.h * 0.5, 1.6, 1.6); }
      else { ctx.strokeStyle = "rgba(255,240,180,0.8)"; ctx.lineWidth = 3;
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2;
          ctx.beginPath(); ctx.moveTo(s.sunX + Math.cos(a) * (s.sunR + 6), s.sunY + Math.sin(a) * (s.sunR + 6));
          ctx.lineTo(s.sunX + Math.cos(a) * (s.sunR + 16), s.sunY + Math.sin(a) * (s.sunR + 16)); ctx.stroke(); } }
      // mountain texture
      ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.lineWidth = 1;
      s.mtn1.concat(s.mtn2).forEach(pt => { if (pt.x > 0 && pt.x < s.w) { ctx.beginPath();
        ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x + jitter(s.r, 30), pt.y + 20 + s.r() * 40); ctx.stroke(); } });
      // window glow + door
      const hs = s.house;
      ctx.fillStyle = s.night ? "#ffd166" : "#fefae0";
      ctx.fillRect(hs.x + hs.w * 0.12, hs.y + hs.h * 0.2, hs.w * 0.18, hs.h * 0.25);
      ctx.fillRect(hs.x + hs.w * 0.7, hs.y + hs.h * 0.2, hs.w * 0.18, hs.h * 0.25);
      ctx.strokeStyle = "#5a3a2a"; ctx.lineWidth = 2; ctx.strokeRect(hs.x + hs.w * 0.4, hs.y + hs.h * 0.45, hs.w * 0.2, hs.h * 0.55);
      // leaf dabs + river sparkle
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      for (let i = 0; i < 40; i++) ctx.fillRect(s.r() * s.w, s.riverY + 4 + s.r() * (s.h - s.riverY - 8), 8 + s.r() * 18, 1.4);
    },
    shading(ctx, s) {
      // soft shadows: multiply overlay from a direction
      ctx.save(); ctx.globalCompositeOperation = s.night ? "screen" : "multiply";
      const g = ctx.createLinearGradient(0, 0, s.w, s.h);
      if (s.night) { g.addColorStop(0, "rgba(120,160,255,0.10)"); g.addColorStop(1, "rgba(20,30,80,0.30)"); }
      else { g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(60,40,120,0.28)"); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, s.w, s.h); ctx.restore();
      // cast shadows
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      const hs = s.house; ctx.beginPath(); ctx.ellipse(hs.x + hs.w / 2 + 14, hs.y + hs.h, hs.w * 0.65, 10, 0, 0, 7); ctx.fill();
      s.trees.forEach(t => { ctx.beginPath(); ctx.ellipse(t.x + 10, t.y + 4, 26 * t.s, 6, 0, 0, 7); ctx.fill(); });
      // rim light
      ctx.strokeStyle = s.night ? "rgba(200,220,255,0.5)" : "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(s.sunX, s.sunY, s.sunR, -2.4, -0.6); ctx.stroke();
    }
  };
  const ORDER = ["sketch", "outline", "color", "details", "shading"];

  function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

  function paint(prompt, w, h) {
    const s = scene(prompt, w, h), out = {};
    ORDER.forEach(name => {
      const cv = mkCanvas(w, h), ctx = cv.getContext("2d");
      if (name === "details" || name === "shading") ctx.drawImage(out.color, 0, 0); // build on color layer
      stages[name](ctx, s); out[name] = cv;
    });
    // bake final: sketch+outline are process-only; final = color+details+shading
    return out;
  }
  function composite(layers) {
    const cv = mkCanvas(layers.color.width, layers.color.height), ctx = cv.getContext("2d");
    ctx.drawImage(layers.color, 0, 0); ctx.drawImage(layers.details, 0, 0); ctx.drawImage(layers.shading, 0, 0);
    return cv;
  }
  /* animated stage reveal used in the step-by-step process (progressive clip) */
  function animateStage(ctx, dataUrl, canvas, name) {
    return new Promise(res => {
      const img = new Image();
      img.onload = () => {
        const start = performance.now(), dur = 800;
        (function tick(now) {
          const t = Math.min(1, (now - start) / dur);
          if (name === "sketch" || name === "outline") ctx.clearRect(0, 0, canvas.width, canvas.height);
          else { ctx.clearRect(0, 0, canvas.width, canvas.height);
            // keep earlier layers: redraw from stored base
            if (ctx.__base) ctx.drawImage(ctx.__base, 0, 0); }
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, canvas.width * t, canvas.height); ctx.clip();
          ctx.drawImage(img, 0, 0); ctx.restore();
          if (t < 1) requestAnimationFrame(tick);
          else { if (name !== "sketch" && name !== "outline") { if (!ctx.__base) ctx.__base = document.createElement("canvas");
              ctx.__base.width = canvas.width; ctx.__base.height = canvas.height; }
            if (ctx.__base) { const b = ctx.__base.getContext("2d"); b.clearRect(0, 0, canvas.width, canvas.height); b.drawImage(canvas, 0, 0); }
            res(); }
        })(performance.now());
      };
      img.src = dataUrl;
    });
  }

  /* photo -> 4-step drawing guide */
  function guideFromPhoto(dataUrl, w, h) {
    const img = new Image(); img.src = dataUrl; // may still be decoding; do sync on load instead
    const off = mkCanvas(w, h), octx = off.getContext("2d");
    // draw cover-fit synchronously best effort
    return [poster(octx, img, w, h, 8), edges(octx, img, w, h), poster(octx, img, w, h, 24), cover(octx, img, w, h)];
  }
  function coverFit(img, w, h) { const s = Math.max(w / img.width, h / img.height);
    return { dx: (w - img.width * s) / 2, dy: (h - img.height * s) / 2, s }; }
  function cover(ctx, img, w, h) { const cv = mkCanvas(w, h), c = cv.getContext("2d");
    if (img.complete && img.width) { const f = coverFit(img, w, h); c.drawImage(img, f.dx, f.dy, img.width * f.s, img.height * f.s); }
    return cv.toDataURL(); }
  function poster(ctx, img, w, h, n) { const cv = mkCanvas(w, h), c = cv.getContext("2d");
    const sw = Math.max(2, Math.floor(n * w / h)), sh = n;
    const tmp = mkCanvas(sw, sh), tc = tmp.getContext("2d");
    if (img.complete && img.width) { const f = coverFit(img, w, h); tc.drawImage(img, 0, 0, sw, sh); }
    c.imageSmoothingEnabled = false; c.drawImage(tmp, 0, 0, sw, sh, 0, 0, w, h); return cv.toDataURL(); }
  function edges(ctx, img, w, h) {
    const base = mkCanvas(w, h), bc = base.getContext("2d");
    const f = (img.complete && img.width) ? coverFit(img, w, h) : { dx: 0, dy: 0, s: 1 };
    bc.drawImage(img, f.dx, f.dy, (img.width || w) * f.s, (img.height || h) * f.s);
    const src = bc.getImageData(0, 0, w, h), d = src.data, out = bc.createImageData(w, h), o = out.data;
    const gray = new Float32Array(w * h);
    for (let i = 0; i < d.length; i += 4) gray[i / 4] = (d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = gray[i - 1] - gray[i + 1], gy = gray[i - w] - gray[i + w];
      const v = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 2.2);
      const j = i * 4; o[j] = o[j + 1] = o[j + 2] = 255 - v; o[j + 3] = 255;
    }
    bc.putImageData(out, 0, 0); return base.toDataURL();
  }
  return { paint, composite, animateStage, guideFromPhoto, STAGES: ORDER };
})();
