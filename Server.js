// Fast position relay. It only passes messages between the players of one room.
const http = require("http");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const MAX_IN_ROOM = 12;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("hide and seek server is running\n");
});

const wss = new WebSocketServer({ server, maxPayload: 2048 });
const rooms = new Map(); // room code -> Set of sockets

function leave(ws) {
  if (!ws.room) return;
  const set = rooms.get(ws.room);
  if (set) {
    set.delete(ws);
    if (set.size === 0) rooms.delete(ws.room);
  }
  ws.room = null;
}

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (!m || typeof m !== "object") return;

    if (m.t === "ping") {
      ws.send(JSON.stringify({ t: "pong", c: m.c }));
      return;
    }

    if (m.t === "join") {
      leave(ws);
      const room = String(m.room || "").slice(0, 12);
      if (!room) return;
      if (!rooms.has(room)) rooms.set(room, new Set());
      const set = rooms.get(room);
      if (set.size >= MAX_IN_ROOM) { ws.close(); return; }
      ws.room = room;
      ws.uid = String(m.uid || "").slice(0, 64);
      set.add(ws);
      return;
    }

    if (m.t === "pos" && ws.room) {
      m.u = ws.uid;            // the server decides who the sender is
      const text = JSON.stringify(m);
      const set = rooms.get(ws.room);
      if (!set) return;
      for (const other of set) {
        if (other !== ws && other.readyState === 1) other.send(text);
      }
    }
  });

  ws.on("close", () => leave(ws));
  ws.on("error", () => leave(ws));
});

// every 25 seconds: drop dead connections and keep the others awake
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => console.log("listening on " + PORT));
