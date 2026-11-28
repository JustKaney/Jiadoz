const $ = s => document.querySelector(s);
let me = null, chats = [], currentId = null, view = "chats";
let incognito = false, imageMode = false, gallery = [];
const STAGE_INFO = {
  sketch:  "Stage 1 - SKETCH: I map the composition with light pencil strokes, blocking major shapes.",
  outline: "Stage 2 - OUTLINE: I ink clean contour lines over the sketch, defining every shape.",
  color:   "Stage 3 - FLAT COLOR: I lay down base colors, keeping values simple.",
  details: "Stage 4 - DETAILS: I add texture - leaves, windows, reflections, small strokes.",
  shading: "Stage 5 - SHADING: I paint light and shadow to give the scene depth."
};

/* ---------- boot ---------- */
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  if (r.status === 401) { location.href = "/login.html"; throw new Error("auth"); }
  return r.json();
}
(async () => {
  applyTheme(localStorage.getItem("jiadoz-theme") || "system");
  const { user } = await api("/api/me");
  me = user; $("#user-pill").textContent = "👤 " + user.name;
  chats = await api("/api/chats");
  gallery = JSON.parse(localStorage.getItem("jiadoz-gallery") || "[]");
  if (chats.length) openChat(chats[0].id); else newChat(false);
})();

/* ---------- theme ---------- */
function applyTheme(t) {
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

/* ---------- chats ---------- */
function saveChats() { if (!incognito) api("/api/chats", { method: "POST", body: JSON.stringify({ chats }) }); }
function newChat(focus = true) {
  const c = { id: "c" + Date.now(), title: "New chat", pinned: false, msgs: [] };
  chats.unshift(c); currentId = c.id; view = "chats"; render();
  if (focus) $("#input").focus();
}
function openChat(id) { currentId = id; view = "chats"; render(); }
function cur() { return chats.find(c => c.id === currentId); }
function toggleIncog() {
  incognito = $("#incog").checked;
  $("#incog-pill").style.display = incognito ? "" : "none";
}
function toggleImgMode() { imageMode = !imageMode; $("#imgmode").classList.toggle("on", imageMode); }
function setView(v) { view = v; render(); }

function render() {
  $("#nav-chats").classList.toggle("active", view === "chats");
  $("#nav-gallery").classList.toggle("active", view === "gallery");
  const msgsEl = $("#messages"), title = $("#view-title");
  if (view === "gallery") { renderGallery(msgsEl, title); return; }
  title.textContent = cur() ? cur().title : "New chat";
  renderChatList();
  msgsEl.innerHTML = "";
  const c = cur();
  if (!c || !c.msgs.length) {
    msgsEl.innerHTML = `<div class="empty-state"><h2>What should we draw today?</h2>
      <p>Ask me anything - or hit 🎨 and describe an image. Hover the result and press
      <b>Step-by-step</b> to watch me build it layer by layer, and stop me mid-process to ask questions.</p></div>`;
    return;
  }
  c.msgs.forEach(m => msgsEl.appendChild(renderMsg(m, c)));
  msgsEl.scrollTop = msgsEl.scrollHeight;
}
function renderChatList() {
  const q = ($("#search").value || "").toLowerCase(), el = $("#chat-list");
  el.innerHTML = "";
  chats.filter(c => c.title.toLowerCase().includes(q)).forEach(c => {
    const d = document.createElement("div");
    d.className = "chat-item" + (c.id === currentId ? " active" : "");
    d.innerHTML = `<span>${escapeHtml(c.title).slice(0, 26)}</span>
      <span><span class="pin ${c.pinned ? "on" : ""}" title="Pin" onclick="event.stopPropagation();pinChat('${c.id}')">📌</span>
      <span class="pin" title="Delete" onclick="event.stopPropagation();delChat('${c.id}')">✕</span></span>`;
    d.onclick = () => openChat(c.id);
    el.appendChild(d);
  });
}
function pinChat(id) { const c = chats.find(x => x.id === id); c.pinned = !c.pinned;
  chats.sort((a, b) => (b.pinned - a.pinned)); saveChats(); render(); }
function delChat(id) { chats = chats.filter(x => x.id !== id); if (currentId === id) newChat(false);
  saveChats(); render(); }
function escapeHtml(s) { return (s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

/* ---------- messages ---------- */
function renderMsg(m, chat) {
  const d = document.createElement("div");
  d.className = "msg " + m.role;
  if (m.kind === "image") {
    d.innerHTML = `<div>🎨 <i>${escapeHtml(m.prompt)}</i></div>`;
    d.appendChild(buildImageCard(m, chat));
  } else if (m.kind === "guide") {
    d.innerHTML = `<div>📷 Step-by-step guide to recreate your photo:</div>`;
    d.appendChild(buildGuideCard(m));
  } else d.textContent = m.text;
  return d;
}

async function send() {
  const t = $("#input").value.trim(); if (!t) return;
  $("#input").value = ""; const c = cur();
  c.msgs.push({ role: "user", text: t });
  if (c.title === "New chat") c.title = t.slice(0, 40);
  render();
  if (imageMode || /\b(draw|image|picture|paint|generate an?\s?\w* ?(image|picture)|sketch)\b/i.test(t)) {
    imageMode = false; $("#imgmode").classList.remove("on");
    await makeImage(c, t.replace(/^(draw|make|create|generate)\s*(an?\s)?(image|picture)?\s*(of)?\s*/i, ""));
  } else {
    const { reply } = await api("/api/chat", { method: "POST",
      body: JSON.stringify({ messages: c.msgs.filter(m => !m.kind).map(m => ({ role: m.role, content: m.text })) }) });
    c.msgs.push({ role: "ai", text: reply });
  }
  saveChats(); render();
}

/* ---------- image generation ---------- */
async function makeImage(chat, prompt) {
  const m = { role: "ai", kind: "image", prompt, stages: {} };
  chat.msgs.push(m); render();
  // "instant" result first (like every other chatbot) - full painting
  const layers = Painter.paint(prompt, 640, 480);
  m.stages = Object.fromEntries(Object.entries(layers).map(([k, cv]) => [k, cv.toDataURL()]));
  m.final = Painter.composite(layers).toDataURL();
  gallery.unshift({ src: m.final, prompt, time: Date.now() });
  localStorage.setItem("jiadoz-gallery", JSON.stringify(gallery.slice(0, 60)));
  saveChats(); render();
}

function buildImageCard(m, chat) {
  const card = document.createElement("div"); card.className = "img-card";
  const img = document.createElement("img"); img.className = "gen"; img.src = m.final; card.appendChild(img);

  // the stretchy step-by-step button
  const btn = document.createElement("button"); btn.className = "sbs-btn";
  btn.innerHTML = `<span>▶</span><span class="label">Step-by-step</span>`;
  card.appendChild(btn);

  const panel = document.createElement("div"); panel.className = "proc-panel hidden"; card.appendChild(panel);
  btn.onclick = () => runProcess(panel, m, chat);
  return card;
}

/* ---------- step-by-step process (stoppable & resumable) ---------- */
let activeProc = null;
async function runProcess(panel, m, chat) {
  if (activeProc) return; // one process at a time
  panel.classList.remove("hidden");
  const stageNames = ["sketch", "outline", "color", "details", "shading"];
  let stageIdx = activeProc ? activeProc.stageIdx : 0, stopped = false;

  const canvas = document.createElement("canvas"); canvas.width = 640; canvas.height = 480;
  const ctx = canvas.getContext("2d");
  panel.innerHTML = ""; panel.appendChild(canvas);
  const label = document.createElement("div"); label.className = "stage-label"; panel.appendChild(label);
  const prog = document.createElement("div"); prog.className = "progress"; prog.innerHTML = "<div></div>"; panel.appendChild(prog);
  const actions = document.createElement("div"); actions.className = "proc-actions"; panel.appendChild(actions);
  const stopBtn = document.createElement("button"); stopBtn.textContent = "⏸ Stop & ask me anything";
  const dlMp4 = document.createElement("button"); dlMp4.textContent = "⬇ Process video";
  const dlLayers = document.createElement("button"); dlLayers.textContent = "⬇ All layers (.zip parts)";
  const dlProj = document.createElement("button"); dlProj.textContent = "⬇ Project file (.jdz)";
  actions.append(stopBtn, dlMp4, dlLayers, dlProj);

  // record the process
  const stream = canvas.captureStream(30);
  const mime = MediaRecorder.isTypeSupported("video/mp4") ? "video/mp4" : "video/webm";
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks = []; rec.ondataavailable = e => chunks.push(e.data); rec.start();

  activeProc = { stageIdx: 0 };
  for (stageIdx = 0; stageIdx < stageNames.length; stageIdx++) {
    if (stopped) break;
    activeProc.stageIdx = stageIdx;
    const name = stageNames[stageIdx];
    label.textContent = STAGE_INFO[name];
    prog.firstChild.style.width = ((stageIdx) / stageNames.length * 100) + "%";
    await Painter.animateStage(ctx, m.stages[name], canvas, name);
    await wait(350);
  }
  label.textContent = stopped ? "⏸ Paused at stage " + (stageIdx + 1) + " - ask a question below, then press Continue." :
    "✅ Done! Download the process, the layers, or the editable project file.";
  prog.firstChild.style.width = "100%";
  rec.stop();

  stopBtn.textContent = stopped ? "▶ Continue" : "⏸ Stop & ask me anything";
  stopBtn.onclick = async () => {
    if (!stopped) { stopped = true; label.textContent = "Stopping…"; }
    else { stopped = false; stopBtn.textContent = "⏸ Stop & ask me anything"; }
  };

  const ext = mime.includes("mp4") ? "mp4" : "webm";
  rec.onstop = () => {
    const url = URL.createObjectURL(new Blob(chunks, { type: mime }));
    dlMp4.onclick = () => download(url, "jiadoz-process." + ext);
  };
  if (rec.state === "inactive") { const url = URL.createObjectURL(new Blob(chunks, { type: mime }));
    dlMp4.onclick = () => download(url, "jiadoz-process." + ext); }

  dlLayers.onclick = () => Object.entries(m.stages).forEach(([k, v], i) =>
    setTimeout(() => download(v, "layer-" + (i + 1) + "-" + k + ".png"), i * 300));
  dlProj.onclick = () => download("data:application/json," + encodeURIComponent(JSON.stringify(
    { app: "Jiadoz", prompt: m.prompt, layers: m.stages, note: "Import each PNG layer into IbisPaint / Clip Studio / Procreate." }, null, 2)),
    "jiadoz-project.jdz");
  activeProc = null;
}
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
function download(href, name) { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); }

/* pause-and-ask: user sends a message while a process runs - the painter stops, chat answers */
/* (handled by Stop button + normal send; simple and demo-friendly) */

/* ---------- photo -> step-by-step drawing guide ---------- */
function uploadPhoto(input) {
  const f = input.files[0]; if (!f) return; input.value = "";
  const rd = new FileReader();
  rd.onload = () => {
    const c = cur(); const m = { role: "ai", kind: "guide", photo: rd.result };
    c.msgs.push(m); if (c.title === "New chat") c.title = "Draw my photo";
    saveChats(); render();
  };
  rd.readAsDataURL(f);
}
function buildGuideCard(m) {
  const card = document.createElement("div"); card.className = "img-card";
  const steps = Painter.guideFromPhoto(m.photo, 640, 480);
  let html = "";
  const names = ["1. Simplified shapes (big masses only)", "2. Clean line drawing",
    "3. Base colors (flat, no shading)", "4. Final reference - match values & details"];
  steps.forEach((s, i) => { html += `<p style="font-size:.85rem;margin:8px 0 4px">${names[i]}</p><img class="gen" src="${s}">`; });
  card.innerHTML = html;
  const dl = document.createElement("button"); dl.className = "dl-btn"; dl.textContent = "⬇ Download guide (all steps PNG)";
  dl.onclick = () => steps.forEach((s, i) => setTimeout(() => download(s, "guide-step-" + (i + 1) + ".png"), i * 300));
  card.appendChild(dl);
  return card;
}

/* ---------- gallery ---------- */
function viewGallery() {
  view = "gallery"; $("#view-title").textContent = "Gallery";
  const el = $("#messages"); renderGallery(el, $("#view-title"));
}
function renderGallery(el, title) {
  title.textContent = "Gallery";
  el.innerHTML = "";
  const grid = document.createElement("div"); grid.className = "gallery-grid";
  if (!gallery.length) grid.innerHTML = "<p class='muted'>No images yet - generate one in a chat!</p>";
  gallery.forEach(g => {
    const fig = document.createElement("figure");
    fig.innerHTML = `<img src="${g.src}"><figcaption>${escapeHtml(g.prompt)}<br><button class='dl-btn' style='margin-top:6px'>⬇ PNG</button></figcaption>`;
    fig.querySelector("button").onclick = () => download(g.src, "jiadoz.png");
    grid.appendChild(fig);
  });
  el.appendChild(grid);
}

/* ---------- settings ---------- */
function openModal(html) { $("#modal").innerHTML = html; $("#modal-bg").classList.remove("hidden"); }
function closeModal() { $("#modal-bg").classList.add("hidden"); }
async function openSettings() {
  openModal(`<h3>Settings</h3>
    <p class="muted">Signed in as <b>${escapeHtml(me.email)}</b></p>
    <label>Theme
      <select id="set-theme" onchange="localStorage.setItem('jiadoz-theme',this.value);applyTheme(this.value)">
        <option ${sel("system")}>System</option><option ${sel("light")}>Light</option><option ${sel("dark")}>Dark</option>
      </select></label>
    <button class="primary" onclick="showAudit()">📋 My login history</button>
    <button class="primary" style="background:var(--danger)" onclick="logout()">Log out</button>`);
  function sel(v) { return (localStorage.getItem("jiadoz-theme") || "system") === v ? "selected" : ""; }
}
async function showAudit() {
  const rows = await api("/api/audit");
  openModal(`<h3>Your login history (audit log)</h3>
    <table class="audit-table"><tr><th>Action</th><th>Time</th><th>IP</th></tr>
    ${rows.slice().reverse().map(r => `<tr><td><span class="badge ${r.action}">${r.action}</span></td>
      <td>${new Date(r.time).toLocaleString()}</td><td>${r.ip}</td></tr>`).join("")}</table>
    <button class="primary" onclick="openSettings()">Back</button>`);
}
async function logout() {
  await api("/api/logout", { method: "POST", body: "{}" });
  document.cookie = "jiadoz_token=;max-age=0;path=/";
  location.href = "/login.html";
}
