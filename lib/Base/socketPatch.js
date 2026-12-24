const NodeCacheMod = require("@cacheable/node-cache");
const NodeCache = NodeCacheMod.default || NodeCacheMod;
const { CustomAuthState } = require("../database/Session");

const GROUP_CACHE_TTL_MS = 5 * 60 * 1000;
const DECRYPT_RESET_COOLDOWN_MS = 30 * 1000;
const RETRY_CACHE_TTL_SECONDS = 60 * 60;

const SESSION_RESET_RE = /Bad MAC|No matching sessions found|No session found|Invalid PreKey|InvalidMessageException|No SenderKeyRecord/i;
const USER_JID_RE = /@(s\.whatsapp\.net|lid)$/i;

function createLoggerWithRecovery(baseLogger, onDecryptError) {
  const wrapChild = (logger) => {
    if (!logger || typeof logger !== "object") return logger;
    return new Proxy(logger, {
      get(target, prop, receiver) {
        if (prop === "error") {
          return (...args) => {
            try {
              onDecryptError(args);
            } catch (_) {}
            return typeof target.error === "function"
              ? target.error.apply(target, args)
              : undefined;
          };
        }
        if (prop === "child") {
          return (...args) => {
            const child = typeof target.child === "function"
              ? target.child.apply(target, args)
              : target;
            return wrapChild(child);
          };
        }
        const val = Reflect.get(target, prop, receiver);
        return typeof val === "function" ? val.bind(target) : val;
      },
    });
  };
  return wrapChild(baseLogger);
}

function patchSocketFactory(bailys) {
  if (!bailys || typeof bailys.setSocketWrapper !== "function") return;

  bailys.setSocketWrapper((makeOrigSocket) => {
    return function wrappedMakeWASocket(socketConfig = {}) {
      let sockRef = null;
      const groupFetchedAt = new Map();
      const freshGroupCache = new Map();
      const invalidatedGroups = new Set();
      const resetCooldown = new Map();

      const patchedConfig = { ...socketConfig };

      // Use standard Web browser descriptor unless Android spoofing is explicitly opted in.
      // Spoofing Android_Phone triggers experimental WA Web mismatches and E2EE/LID glitches.
      if (
        Array.isArray(patchedConfig.browser) &&
        /android/i.test(String(patchedConfig.browser[0] || "")) &&
        process.env.ANDROID_BROWSER !== "true"
      ) {
        const webBrowser = bailys.Browsers?.ubuntu?.("Chrome") || ["Ubuntu", "Chrome", "22.04.4"];
        patchedConfig.browser = webBrowser;
      }

      // Allow non-FULL history sync (INITIAL_BOOTSTRAP, PUSH_NAME, RECENT, NON_BLOCKING_DATA)
      // so Baileys ingests initial LID-PN mappings, tcTokens, and nctSalt.
      patchedConfig.shouldSyncHistoryMessage = ({ syncType } = {}) => {
        const fullType = bailys.proto?.HistorySync?.HistorySyncType?.FULL;
        return syncType !== fullType;
      };

      // Give msgRetryCounterCache a bounded 1-hour TTL (instead of unbounded infinite TTL)
      // and isolate retries cleanly per socket lifecycle.
      patchedConfig.msgRetryCounterCache = new NodeCache({
        stdTTL: RETRY_CACHE_TTL_SECONDS,
        useClones: false,
      });

      // Prevent stale group metadata (e.g. after restarts or member changes) from causing wrong phash
      // or skipping SenderKey distribution to newly added participants.
      const origCachedGroupMetadata = patchedConfig.cachedGroupMetadata;
      if (typeof origCachedGroupMetadata === "function") {
        patchedConfig.cachedGroupMetadata = async (jid) => {
          if (!jid) return undefined;
          if (invalidatedGroups.has(jid)) {
            return undefined;
          }
          const ts = groupFetchedAt.get(jid);
          if (ts && Date.now() - ts > GROUP_CACHE_TTL_MS) {
            freshGroupCache.delete(jid);
            return undefined;
          }
          const meta = freshGroupCache.get(jid) || (await origCachedGroupMetadata(jid));
          if (!meta || !Array.isArray(meta.participants) || !meta.participants.length) {
            return undefined;
          }
          if (!ts) {
            groupFetchedAt.set(jid, Date.now());
          }
          return meta;
        };
      }

      const handleDecryptLog = (args) => {
        const sock = sockRef;
        if (!sock?.signalRepository) return;

        const [first, second] = args;
        const meta = first && typeof first === "object" ? first : null;
        const msgText = typeof second === "string" ? second : typeof first === "string" ? first : "";
        const errText = String(meta?.err?.message || meta?.err || msgText || "");
        if (!meta?.err && !SESSION_RESET_RE.test(errText)) return;
        if (!SESSION_RESET_RE.test(errText) && !msgText.includes("failed to decrypt")) return;

        if (process.env.DEBUG_SESSION === "true") {
          console.warn("[session-decrypt]", msgText || errText, meta?.key || meta?.author || "");
        }

        const rawCandidates = [
          meta?.author,
          meta?.key?.participant,
          meta?.key?.participantAlt,
          meta?.key?.remoteJid,
          meta?.key?.remoteJidAlt,
        ].filter((j) => typeof j === "string" && USER_JID_RE.test(j));

        const now = Date.now();
        const targets = [];
        for (const jid of new Set(rawCandidates)) {
          const last = resetCooldown.get(jid) || 0;
          if (now - last >= DECRYPT_RESET_COOLDOWN_MS) {
            resetCooldown.set(jid, now);
            targets.push(jid);
          }
        }
        if (resetCooldown.size > 500) {
          resetCooldown.clear();
        }

        const groupJid = typeof meta?.sender === "string" && meta.sender.endsWith("@g.us")
          ? meta.sender
          : typeof meta?.key?.remoteJid === "string" && meta.key.remoteJid.endsWith("@g.us")
            ? meta.key.remoteJid
            : null;

        setImmediate(async () => {
          try {
            if (targets.length && typeof sock.signalRepository.deleteSession === "function") {
              // Baileys messages-recv wipes only senderJid (often PN), leaving migrated LID sessions corrupt.
              // deleteSession clears both PN and mapped LID sessions across scopes.
              await sock.signalRepository.deleteSession(targets);
            }
            if (groupJid && (meta?.messageType === "skmsg" || /No SenderKeyRecord|skmsg|Bad MAC/i.test(errText))) {
              const keys = sock.authState?.keys;
              if (keys?.set) {
                const memResets = {
                  [groupJid]: null,
                  ...(sock.authState?.creds?.me?.id ? { [`${groupJid}:${sock.authState.creds.me.id}`]: null } : {}),
                  ...(sock.authState?.creds?.me?.lid ? { [`${groupJid}:${sock.authState.creds.me.lid}`]: null } : {}),
                };
                const senderKeyResets = {};
                const jidToAddr = sock.signalRepository?.jidToSignalProtocolAddress?.bind(sock.signalRepository);
                const lidMapping = sock.signalRepository?.lidMapping;
                if (typeof jidToAddr === "function") {
                  const senderVariants = new Set(targets);
                  for (const jid of targets) {
                    try {
                      if (jid.endsWith("@s.whatsapp.net")) {
                        const mappedLid = await lidMapping?.getLIDForPN?.(jid);
                        if (mappedLid) senderVariants.add(mappedLid);
                      } else if (jid.endsWith("@lid")) {
                        const mappedPn = await lidMapping?.getPNForLID?.(jid);
                        if (mappedPn) senderVariants.add(mappedPn);
                      }
                    } catch (_) {}
                  }
                  for (const jid of senderVariants) {
                    try {
                      const addr = jidToAddr(jid);
                      if (addr && addr.includes(".")) {
                        senderKeyResets[`${groupJid}::${addr.replace(".", "::")}`] = null;
                      }
                    } catch (_) {}
                  }
                }
                await keys.set({
                  "sender-key-memory": memResets,
                  ...(Object.keys(senderKeyResets).length ? { "sender-key": senderKeyResets } : {}),
                });
              }
            }
            await CustomAuthState.saveAllSessions();
          } catch (_) {}
        });
      };

      if (patchedConfig.logger) {
        patchedConfig.logger = createLoggerWithRecovery(patchedConfig.logger, handleDecryptLog);
      }

      const sock = makeOrigSocket(patchedConfig);
      sockRef = sock;

      // Track live group metadata fetches and invalidate cache on group changes / reconnect.
      if (typeof sock.groupMetadata === "function") {
        const origGroupMetadata = sock.groupMetadata.bind(sock);
        sock.groupMetadata = async (jid, ...rest) => {
          const res = await origGroupMetadata(jid, ...rest);
          if (jid && res) {
            invalidatedGroups.delete(jid);
            freshGroupCache.set(jid, res);
            groupFetchedAt.set(jid, Date.now());
          }
          return res;
        };
      }

      sock.ev.on("group-participants.update", (update) => {
        if (update?.id) {
          invalidatedGroups.add(update.id);
          freshGroupCache.delete(update.id);
          groupFetchedAt.delete(update.id);
        }
      });

      sock.ev.on("groups.update", (updates) => {
        for (const u of updates || []) {
          if (u?.id) {
            invalidatedGroups.add(u.id);
            freshGroupCache.delete(u.id);
            groupFetchedAt.delete(u.id);
          }
        }
      });

      sock.ev.on("connection.update", ({ connection }) => {
        if (connection === "open") {
          groupFetchedAt.clear();
          freshGroupCache.clear();
          invalidatedGroups.clear();
        } else if (connection === "close") {
          CustomAuthState.saveAllSessions().catch(() => {});
        }
      });

      if (typeof sock.end === "function") {
        const origEnd = sock.end.bind(sock);
        sock.end = (error) => {
          CustomAuthState.saveAllSessions().catch(() => {});
          return origEnd(error);
        };
      }

      return sock;
    };
  });
}

module.exports = { patchSocketFactory };
