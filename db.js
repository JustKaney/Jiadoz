// Tiny JSON-file database. No native dependencies -> deploys anywhere Node runs.
const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "..", "data");

function ensure() {
  if (!fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive: true });
  for (const f of ["users.json", "sessions.json", "audit.json"])
    if (!fs.existsSync(path.join(DATA, f))) fs.writeFileSync(path.join(DATA, f), "[]");
}
function read(f) {
  ensure();
  try { return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")); }
  catch (e) { return []; }
}
function write(f, d) { fs.writeFileSync(path.join(DATA, f), JSON.stringify(d, null, 2)); }
module.exports = { read, write, DATA, ensure };
