const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const QRCode = require("qrcode");

const ROOT_DIR = path.resolve(__dirname, "..");
process.chdir(ROOT_DIR);

const PORT = Number(process.env.SESSION_GEN_PORT || 3456);
const HOST = process.env.SESSION_GEN_HOST || "127.0.0.1";
const PUBLIC_HTML = path.join(__dirname, "public", "index.html");
const CONFIG_ENV_PATH = path.join(ROOT_DIR, "config.env");

const silentLogger = {
  level: "silent",
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
  child() {
    return this;
  },
};

const clients = new Map();

function randomSessionId() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let suffix = "";
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `Jarvis;${suffix}`;
}

function readEnvSessionId() {
  try {
    if (!fs.existsSync(CONFIG_ENV_PATH)) return null;
    const raw = fs.readFileSync(CONFIG_ENV_PATH, "utf8");
    const match = raw.match(/^\s*SESSION_ID\s*=\s*(.+?)\s*$/m);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function updateEnvSessionId(sessionId) {
  if (!fs.existsSync(CONFIG_ENV_PATH)) {
    fs.writeFileSync(CONFIG_ENV_PATH, `SESSION_ID=${sessionId}\n`, "utf8");
    return true;
  }
  const raw = fs.readFileSync(CONFIG_ENV_PATH, "utf8");
  const lineRegex = /^\s*SESSION_ID\s*=.*$/m;
  const updated = lineRegex.test(raw)
    ? raw.replace(lineRegex, `SESSION_ID=${sessionId}`)
    : `SESSION_ID=${sessionId}\n${raw}`;
  fs.writeFileSync(CONFIG_ENV_PATH, updated, "utf8");
  return true;
}

function sendSSE(clientId, event, data) {
  const entry = clients.get(clientId);
  if (!entry || !entry.res || entry.res.writableEnded) return;
  entry.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function cleanupSocket(entry) {
  if (!entry) return;
  entry.cancelled = true;
  if (entry.pairingTimer) {
    clearTimeout(entry.pairingTimer);
    entry.pairingTimer = null;
  }
  if (entry.sock) {
    try {
      entry.sock.ev.removeAllListeners();
      entry.sock.end(undefined);
    } catch {}
    entry.sock = null;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function listStoredSessions(config) {
  try {
    const { WhatsappSession } = config.DATABASE.models;
    if (!WhatsappSession) return [];
    const rows = await WhatsappSession.findAll({
      attributes: ["sessionId", "storageVersion", "updatedAt"],
      order: [["updatedAt", "DESC"]],
    });
    return rows.map((r) => ({
      sessionId: r.sessionId,
      storageVersion: r.storageVersion,
      updatedAt: r.updatedAt,
    }));
  } catch {
    return [];
  }
}

async function getSessionCreds(config, sessionId) {
  const { WhatsappSession } = config.DATABASE.models;
  if (!WhatsappSession) return null;
  const row = await WhatsappSession.findByPk(sessionId);
  if (!row || !row.sessionData) return null;
  const parsed = typeof row.sessionData === "string" ? JSON.parse(row.sessionData) : row.sessionData;
  return parsed?.creds || parsed;
}

async function startServer() {
  global.Baileys = await import("@whiskeysockets/baileys");
  const Baileys = global.Baileys;
  global.initAuthCreds = Baileys.initAuthCreds;

  const config = require(path.join(ROOT_DIR, "config.js"));
  const { CustomAuthState, initializeDatabase } = require(path.join(
    ROOT_DIR,
    "lib",
    "database",
    "Session.js"
  ));

  await initializeDatabase();

  const makeWASocket = Baileys.default || Baileys.makeWASocket;
  const {
    DisconnectReason,
    Browsers,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
  } = Baileys;

  async function launchWhatsAppPairing(clientId, options) {
    const { mode, phoneNumber, sessionId, saveToEnv } = options;
    let entry = clients.get(clientId);
    if (!entry) {
      entry = { res: null, sock: null, auth: null, cancelled: false };
      clients.set(clientId, entry);
    }
    cleanupSocket(entry);
    entry.cancelled = false;
    entry.sessionId = sessionId;
    entry.saveToEnv = Boolean(saveToEnv);
    entry.pairingRequested = false;

    sendSSE(clientId, "status", {
      state: "initializing",
      message: `Preparing session "${sessionId}"...`,
    });

    const auth = new CustomAuthState(sessionId);
    await auth.startFresh();
    entry.auth = auth;

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      if (Array.isArray(latest?.version)) {
        version = latest.version;
      }
    } catch {}

    const connectSocket = async (isRestart = false) => {
      if (entry.cancelled) return;

      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: {
          creds: auth.creds,
          keys: makeCacheableSignalKeyStore(auth.getBaileysKeysInterface(), silentLogger),
        },
        browser: Browsers.ubuntu("Chrome"),
        printQRInTerminal: false,
        logger: silentLogger,
        syncFullHistory: false,
        markOnlineOnConnect: false,
      });

      entry.sock = sock;

      sock.ev.on("creds.update", async () => {
        try {
          await auth.saveCredentials();
          await auth.saveSession();
        } catch (err) {
          sendSSE(clientId, "log", { message: `Save creds warning: ${err.message}` });
        }
      });

      if (mode === "pairing" && !isRestart && !entry.pairingRequested) {
        const cleanPhone = String(phoneNumber || "").replace(/[^0-9]/g, "");
        if (cleanPhone.length < 7) {
          sendSSE(clientId, "error", { message: "Please enter a valid phone number with country code." });
          cleanupSocket(entry);
          return;
        }
        entry.pairingTimer = setTimeout(async () => {
          if (entry.cancelled || entry.pairingRequested || sock.authState.creds.registered) return;
          entry.pairingRequested = true;
          try {
            sendSSE(clientId, "status", {
              state: "requesting_code",
              message: `Requesting pairing code for +${cleanPhone}...`,
            });
            const code = await sock.requestPairingCode(cleanPhone);
            const formatted = code?.match(/.{1,4}/g)?.join("-") || code;
            sendSSE(clientId, "pairing_code", { code, formatted, phoneNumber: cleanPhone });
            sendSSE(clientId, "status", {
              state: "waiting_pair",
              message: "Enter the pairing code in WhatsApp -> Linked Devices -> Link with phone number.",
            });
          } catch (err) {
            sendSSE(clientId, "error", {
              message: `Failed to request pairing code: ${err?.message || err}`,
            });
          }
        }, 2000);
      }

      let initialSyncSettled = false;
      const finishSessionAndCleanup = async () => {
        if (entry.cancelled || initialSyncSettled) return;
        initialSyncSettled = true;
        try {
          await auth.saveCredentials();
          await auth.saveSession();
          await CustomAuthState.saveAllSessions();
        } catch (_) {}
        cleanupSocket(entry);
      };

      sock.ev.on("messaging-history.set", async () => {
        try {
          await auth.saveCredentials();
          await auth.saveSession();
        } catch (_) {}
        setTimeout(() => {
          finishSessionAndCleanup();
        }, 1000);
      });

      sock.ev.on("connection.update", async (update) => {
        if (entry.cancelled) return;
        const { connection, lastDisconnect, qr } = update;

        if (qr && mode === "qr") {
          try {
            const dataUrl = await QRCode.toDataURL(qr, {
              width: 280,
              margin: 2,
              color: { dark: "#0f172a", light: "#ffffff" },
            });
            sendSSE(clientId, "qr", { dataUrl, raw: qr });
            sendSSE(clientId, "status", {
              state: "waiting_qr",
              message: "Scan this QR code in WhatsApp -> Linked Devices -> Link a device.",
            });
          } catch (err) {
            sendSSE(clientId, "error", { message: `QR render error: ${err.message}` });
          }
        }

        if (connection === "open") {
          try {
            await auth.saveCredentials();
            await auth.saveSession();
            await CustomAuthState.saveAllSessions();

            let envUpdated = false;
            if (entry.saveToEnv) {
              envUpdated = updateEnvSessionId(sessionId);
            }

            const user = sock.user || null;
            sendSSE(clientId, "connected", {
              sessionId,
              user,
              savedToEnv: envUpdated,
            });
            sendSSE(clientId, "status", {
              state: "connected",
              message: "Session linked and saved to database.db!",
            });

            // Allow time for INITIAL_BOOTSTRAP / APP_STATE_SYNC_KEY_SHARE / LID mappings before disconnecting
            setTimeout(() => {
              finishSessionAndCleanup();
            }, 6000);
          } catch (err) {
            sendSSE(clientId, "error", { message: `Failed saving session: ${err.message}` });
          }
        } else if (connection === "close") {
          const statusCode =
            lastDisconnect?.error?.output?.statusCode ||
            lastDisconnect?.error?.statusCode ||
            0;

          if (statusCode === DisconnectReason.restartRequired) {
            sendSSE(clientId, "status", {
              state: "restarting",
              message: "Completing WhatsApp handshake...",
            });
            try {
              sock.ev.removeAllListeners();
              sock.end(undefined);
            } catch {}
            await connectSocket(true);
          } else if (statusCode === DisconnectReason.loggedOut) {
            sendSSE(clientId, "error", { message: "WhatsApp logged out during pairing. Please try again." });
            cleanupSocket(entry);
          } else if (!entry.cancelled) {
            const msg = lastDisconnect?.error?.message || `Connection closed (${statusCode || "unknown"})`;
            sendSSE(clientId, "error", { message: msg });
            cleanupSocket(entry);
          }
        }
      });
    };

    await connectSocket(false);
  }

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = parsedUrl.pathname;

    if (req.method === "GET" && pathname === "/") {
      const html = fs.readFileSync(PUBLIC_HTML, "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (req.method === "GET" && pathname === "/api/config") {
      const envSessionId = readEnvSessionId();
      const sessions = await listStoredSessions(config);
      sendJson(res, 200, {
        currentSessionId: envSessionId || config.SESSION_ID,
        suggestedSessionId: randomSessionId(),
        sessions,
      });
      return;
    }

    if (req.method === "GET" && pathname === "/api/sessions") {
      const sessions = await listStoredSessions(config);
      sendJson(res, 200, { sessions });
      return;
    }

    if (req.method === "GET" && pathname === "/api/events") {
      const clientId = parsedUrl.searchParams.get("clientId");
      if (!clientId) {
        sendJson(res, 400, { error: "Missing clientId" });
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");

      const existing = clients.get(clientId) || {};
      existing.res = res;
      clients.set(clientId, existing);

      const keepAlive = setInterval(() => {
        if (!res.writableEnded) res.write(": ping\n\n");
      }, 15000);

      req.on("close", () => {
        clearInterval(keepAlive);
        const cur = clients.get(clientId);
        if (cur && cur.res === res) {
          cur.res = null;
        }
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/start") {
      try {
        const body = await readJsonBody(req);
        const clientId = String(body.clientId || "").trim();
        const mode = body.mode === "pairing" ? "pairing" : "qr";
        const sessionId = String(body.sessionId || "").trim() || randomSessionId();
        const phoneNumber = String(body.phoneNumber || "").trim();
        const saveToEnv = body.saveToEnv !== false;

        if (!clientId) {
          sendJson(res, 400, { error: "Missing clientId" });
          return;
        }

        sendJson(res, 200, { ok: true, sessionId, mode });
        launchWhatsAppPairing(clientId, { mode, phoneNumber, sessionId, saveToEnv }).catch((err) => {
          sendSSE(clientId, "error", { message: err?.message || String(err) });
        });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/stop") {
      try {
        const body = await readJsonBody(req);
        const clientId = String(body.clientId || "").trim();
        const entry = clients.get(clientId);
        cleanupSocket(entry);
        sendSSE(clientId, "status", { state: "idle", message: "Stopped." });
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/use-session") {
      try {
        const body = await readJsonBody(req);
        const sessionId = String(body.sessionId || "").trim();
        if (!sessionId) {
          sendJson(res, 400, { error: "Missing sessionId" });
          return;
        }
        updateEnvSessionId(sessionId);
        sendJson(res, 200, { ok: true, sessionId });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/delete-session") {
      try {
        const body = await readJsonBody(req);
        const sessionId = String(body.sessionId || "").trim();
        if (!sessionId) {
          sendJson(res, 400, { error: "Missing sessionId" });
          return;
        }
        await CustomAuthState.deleteSessionById(sessionId);
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, 500, { error: err.message });
      }
      return;
    }

    if (req.method === "GET" && pathname === "/api/download") {
      const sessionId = parsedUrl.searchParams.get("sessionId");
      if (!sessionId) {
        sendJson(res, 400, { error: "Missing sessionId" });
        return;
      }
      const creds = await getSessionCreds(config, sessionId);
      if (!creds) {
        sendJson(res, 404, { error: "Session not found" });
        return;
      }
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="creds.json"`,
      });
      res.end(JSON.stringify(creds, null, 2));
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  });

  server.listen(PORT, HOST, () => {
    console.log(`Jarvis Session Generator running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("[Session Generator Fatal]", err);
  process.exit(1);
});
