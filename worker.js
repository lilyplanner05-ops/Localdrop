// LocalDrop signaling server (Cloudflare Worker + Durable Object).
// Devices on the same public IP land in the same room automatically.
// A shared room code lets devices on different networks pair up too.
// Files never pass through this server: it only relays WebRTC handshake messages.

export class Room {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const url = new URL(request.url);
    const name = (url.searchParams.get("name") || "Guest").slice(0, 40);
    const kind = (url.searchParams.get("kind") || "desktop").slice(0, 12);
    const id = crypto.randomUUID().slice(0, 8);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ id, name, kind });

    // Tell the newcomer who they are and who is already here.
    const peers = this.state
      .getWebSockets()
      .filter((ws) => ws !== server)
      .map((ws) => ws.deserializeAttachment())
      .filter(Boolean);
    server.send(JSON.stringify({ type: "hello", id, peers }));

    // Tell everyone else about the newcomer.
    this.broadcast({ type: "peer-joined", peer: { id, name, kind } }, server);

    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(msg, except) {
    const text = JSON.stringify(msg);
    for (const ws of this.state.getWebSockets()) {
      if (ws === except) continue;
      try {
        ws.send(text);
      } catch (_) {}
    }
  }

  webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment();
    if (!me) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (_) {
      return;
    }
    if (msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong" }));
      return;
    }
    if (msg.type === "signal" && msg.to) {
      for (const other of this.state.getWebSockets()) {
        const info = other.deserializeAttachment();
        if (info && info.id === msg.to) {
          other.send(JSON.stringify({ type: "signal", from: me.id, data: msg.data }));
          break;
        }
      }
    }
  }

  webSocketClose(ws) {
    const me = ws.deserializeAttachment();
    if (me) this.broadcast({ type: "peer-left", id: me.id }, ws);
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}

async function sha(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      const code = (url.searchParams.get("room") || "").trim().toLowerCase().slice(0, 32);
      const ip = request.headers.get("CF-Connecting-IP") || "local";
      // Same public IP => same room. A room code overrides that.
      const roomKey = code ? "code:" + code : "ip:" + (await sha(ip));
      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomKey));
      return stub.fetch(request);
    }

    // Everything else is the static app.
    return env.ASSETS.fetch(request);
  },
};
