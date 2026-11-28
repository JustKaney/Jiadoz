// Jiadoz server - auth, sessions, audit log, chat history, optional OpenAI proxy
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("./lib/db");
db.ensure();

const app = express();
const PORT = process.env.PORT || 3000;
app.use(express.json({ limit: "20mb" }));
app.use(express.static(path.join(__dirname, "public")));

/* ---------- helpers ---------- */
function audit(userId, email, action, req) {
  const a = db.read("audit.json");
  a.push({ userId, email, action, time: new Date().toISOString(),
           ip: (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0] });
  db.write("audit.json", a);
}
function getToken(req) {
  const m = (req.headers.cookie || "").match(/jiadoz_token=([^;]+)/);
  return m ? m[1] : null;
}
function auth(req, res, next) {
  const s = db.read("sessions.json").find(x => x.token === getToken(req) && Date.now() - x.created < 7 * 864e5);
  if (!s) return res.status(401).json({ error: "auth" });
  req.userId = s.userId; req.session = s.token; next();
}
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, created: u.created });

/* ---------- auth ---------- */
app.post("/api/signup", (req, res) => {
  const { name, email, password, age, sex, source, usage } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: "missing fields" });
  const users = db.read("users.json");
  if (users.find(u => u.email.toLowerCase() === email.toLowerCase()))
    return res.status(409).json({ error: "exists" });
  const user = { id: crypto.randomUUID(), name, email,
    hash: bcrypt.hashSync(password, 10), age, sex, source, usage,
    created: new Date().toISOString() };
  users.push(user); db.write("users.json", users);
  const token = crypto.randomUUID();
  const ss = db.read("sessions.json"); ss.push({ token, userId: user.id, created: Date.now() });
  db.write("sessions.json", ss);
  audit(user.id, email, "signup", req);
  res.json({ token, user: publicUser(user) });
});

app.post("/api/login", (req, res) => {
  const { email, password } = req.body || {};
  const user = db.read("users.json").find(u => u.email.toLowerCase() === (email || "").toLowerCase());
  if (!user || !bcrypt.compareSync(password || "", user.hash))
    return res.status(401).json({ error: "invalid credentials" });
  const token = crypto.randomUUID();
  const ss = db.read("sessions.json"); ss.push({ token, userId: user.id, created: Date.now() });
  db.write("sessions.json", ss);
  audit(user.id, user.email, "login", req);
  res.json({ token, user: publicUser(user) });
});

app.post("/api/logout", auth, (req, res) => {
  db.write("sessions.json", db.read("sessions.json").filter(s => s.token !== req.session));
  const u = db.read("users.json").find(x => x.id === req.userId);
  audit(req.userId, u ? u.email : "?", "logout", req);
  res.json({ ok: true });
});

app.get("/api/me", auth, (req, res) => {
  const u = db.read("users.json").find(x => x.id === req.userId);
  res.json({ user: u ? publicUser(u) : null });
});

/* ---------- audit log (proof of logins/logouts) ---------- */
app.get("/api/audit", auth, (req, res) => {
  res.json(db.read("audit.json").filter(x => x.userId === req.userId));
});
app.get("/api/audit-all", auth, (req, res) => {
  const u = db.read("users.json").find(x => x.id === req.userId);
  if (!u || u.email.toLowerCase() !== (process.env.ADMIN_EMAIL || "").toLowerCase())
    return res.status(403).json({ error: "admin only" });
  res.json(db.read("audit.json"));
});

/* ---------- chat history (skipped in incognito mode by the client) ---------- */
const chatFile = id => "chats_" + id + ".json";
app.get("/api/chats", auth, (req, res) => res.json(db.read(chatFile(req.userId))));
app.post("/api/chats", auth, (req, res) => {
  db.write(chatFile(req.userId), req.body.chats || []); res.json({ ok: true });
});

/* ---------- AI chat: real OpenAI if key configured, smart demo fallback ---------- */
function mockReply(msgs) {
  const last = (msgs[msgs.length - 1] || {}).content || "";
  return "I'm Jiadoz (demo brain - add OPENAI_API_KEY on the server for full AI). " +
    "You said: \"" + last.slice(0, 120) + "\". Try clicking the palette button and asking me " +
    "to draw something - then hover the image and press the step-by-step button to watch me work!";
}
app.post("/api/chat", auth, async (req, res) => {
  const key = process.env.OPENAI_API_KEY;
  if (key) {
    try {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({ model: "gpt-4o-mini", messages: req.body.messages || [] })
      });
      const j = await r.json();
      return res.json({ reply: j.choices && j.choices[0] ? j.choices[0].message.content : mockReply(req.body.messages || []) });
    } catch (e) { /* fall through to demo */ }
  }
  res.json({ reply: mockReply(req.body.messages || []) });
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log("Jiadoz running on port " + PORT));
