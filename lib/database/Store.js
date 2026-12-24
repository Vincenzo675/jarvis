const fs = require("fs");
const path = require("path");
const { parsePhoneNumberFromString } = require("libphonenumber-js");
const {
  proto,
  jidNormalizedUser,
  getContentType,
  extractMessageContent,
} = require("../bailys");
const { isLid, isJidGroup } = require("../misc");

const DEFAULT_STORE_PATH = path.join(process.cwd(), "store.json");
const AUTO_SAVE_INTERVAL_MS = 30 * 1000;
const MAX_STORE_BYTES = 100 * 1024 * 1024;
const MAX_TRIM_ROUNDS = 8;
const GROUP_METADATA_TTL_MS = 5 * 60 * 1000;

let autoSaveStarted = false;
let savingStore = false;
let lastSavedSignature = "";

function createChat(initial = []) {
  return {
    array: initial,
    get(id) {
      return this.array.find((item) => item?.key?.id === id) || false;
    },
    clear() {
      this.array = [];
    },
    remove(id) {
      this.array = this.array.filter((item) => item?.key?.id !== id);
    },
    upsert(msg) {
      const idx = this.array.findIndex((item) => item?.key?.id === msg?.key?.id);
      if (idx !== -1) {
        this.array[idx] = msg;
      } else {
        this.array.push(msg);
      }
    },
  };
}

function storeReplacer(_, value) {
  if (value && value.type === "Buffer" && Array.isArray(value.data)) {
    return { type: "Buffer", data: Buffer.from(value.data).toString("base64") };
  }
  if (value instanceof Uint8Array) {
    return { type: "Buffer", data: Buffer.from(value).toString("base64") };
  }
  if (
    value &&
    typeof value === "object" &&
    typeof value.low === "number" &&
    typeof value.high === "number" &&
    typeof value.unsigned === "boolean"
  ) {
    return value.high * 0x100000000 + (value.low >>> 0);
  }
  return value;
}

function storeReviver(_, value) {
  if (value && value.type === "Buffer" && typeof value.data === "string") {
    return Buffer.from(value.data, "base64");
  }
  return value;
}

function serializeStoreObject(store) {
  const messages = {};
  for (const jid of Object.keys(store.messages)) {
    messages[jid] = store.messages[jid].array;
  }
  return {
    messages,
    votes: store.votes,
    contacts: store.contacts,
    groupMetadata: store.groupMetadata,
    expiration: store.expiration,
    album: [...store.album],
    edits: [...store.edits],
    editSecrets: [...store.editSecrets],
  };
}

function getStoreSignature(store) {
  let msgCount = 0;
  for (const jid in store.messages) {
    msgCount += store.messages[jid].array.length;
  }
  return [
    msgCount,
    Object.keys(store.messages).length,
    Object.keys(store.contacts).length,
    Object.keys(store.groupMetadata).length,
    Object.keys(store.votes.poll).length,
    Object.keys(store.votes.reaction).length,
    store.album.size,
    store.edits.size,
    store.editSecrets.size,
  ].join("|");
}

function trimStore(store) {
  for (const jid of Object.keys(store.messages)) {
    const arr = store.messages[jid].array;
    arr.splice(0, Math.floor(arr.length / 2));
    if (!arr.length) {
      delete store.messages[jid];
    }
  }
  for (const map of [store.album, store.edits, store.editSecrets]) {
    const half = Math.floor(map.size / 2);
    let i = 0;
    for (const k of map.keys()) {
      if (i++ >= half) break;
      map.delete(k);
    }
  }
}

function stringifyBoundedStore(store) {
  let json = JSON.stringify(serializeStoreObject(store), storeReplacer);
  let rounds = 0;
  while (Buffer.byteLength(json) > MAX_STORE_BYTES && rounds < MAX_TRIM_ROUNDS) {
    trimStore(store);
    json = JSON.stringify(serializeStoreObject(store), storeReplacer);
    rounds++;
  }
  return json;
}

async function saveStore(store, filePath = DEFAULT_STORE_PATH) {
  if (savingStore) return false;
  savingStore = true;
  try {
    const sig = getStoreSignature(store);
    if (sig === lastSavedSignature) return false;
    const json = stringifyBoundedStore(store);
    const tmpPath = `${filePath}.tmp`;
    await fs.promises.writeFile(tmpPath, json);
    await fs.promises.rename(tmpPath, filePath);
    lastSavedSignature = getStoreSignature(store);
    return true;
  } catch (e) {
    console.error("store save error:", e.message);
    return false;
  } finally {
    savingStore = false;
  }
}

function saveStoreSync(store, filePath = DEFAULT_STORE_PATH) {
  try {
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, stringifyBoundedStore(store));
    fs.renameSync(tmpPath, filePath);
  } catch (e) {
    console.error("store save error:", e.message);
  }
}

function loadStore(store, filePath = DEFAULT_STORE_PATH) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"), storeReviver);
    for (const jid of Object.keys(data.messages || {})) {
      store.messages[jid] = createChat(data.messages[jid]);
    }
    Object.assign(store.votes.poll, data.votes?.poll);
    Object.assign(store.votes.reaction, data.votes?.reaction);
    Object.assign(store.contacts, data.contacts);
    Object.assign(store.expiration, data.expiration);
    // Keep groupMetadata unloaded/untrusted on boot so fresh participants & addressingMode are fetched
    store.groupMetadata = {};
    store._groupMetadataAt?.clear?.();
    for (const [k, v] of data.album || []) store.album.set(k, v);
    for (const [k, v] of data.edits || []) store.edits.set(k, v);
    for (const [k, v] of data.editSecrets || []) store.editSecrets.set(k, v);
    lastSavedSignature = getStoreSignature(store);
    return true;
  } catch (e) {
    console.error("store load error (starting fresh):", e.message);
    return false;
  }
}

function startAutoSave(store, filePath = DEFAULT_STORE_PATH) {
  if (autoSaveStarted) return;
  autoSaveStarted = true;
  setInterval(() => saveStore(store, filePath), AUTO_SAVE_INTERVAL_MS).unref();

  let exiting = false;
  const shutdown = async () => {
    if (exiting) return;
    exiting = true;
    saveStoreSync(store, filePath);
    try {
      const { CustomAuthState } = require("./Session");
      await Promise.race([
        CustomAuthState.saveAllSessions(),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch (_) {}
    process.exit(0);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

async function makeInMemory(client, store) {
  const groupMetadataAt = new Map();
  Object.defineProperty(store, "_groupMetadataAt", {
    value: groupMetadataAt,
    enumerable: false,
    configurable: true,
  });

  store.touchGroupMetadata = (jid) => {
    if (jid) groupMetadataAt.set(jid, Date.now());
  };

  store.invalidateGroupMetadata = (jid) => {
    if (jid) {
      delete store.groupMetadata[jid];
      groupMetadataAt.delete(jid);
    } else {
      store.groupMetadata = {};
      groupMetadataAt.clear();
    }
  };

  store.isGroupMetadataFresh = (jid) => {
    if (!jid || !store.groupMetadata[jid]) return false;
    const ts = groupMetadataAt.get(jid);
    return Boolean(ts && Date.now() - ts < GROUP_METADATA_TTL_MS);
  };

  store.bind = async (ev) => {
    ev.on("groups.upsert", (groups) => {
      for (const meta of groups || []) {
        if (meta?.id) {
          store.groupMetadata[meta.id] = meta;
          groupMetadataAt.set(meta.id, Date.now());
        }
      }
    });

    ev.on("groups.update", (updates) => {
      for (const update of updates || []) {
        if (update?.id && store.groupMetadata[update.id]) {
          Object.assign(store.groupMetadata[update.id], update);
          groupMetadataAt.set(update.id, Date.now());
        }
      }
    });

    ev.on("group-participants.update", (update) => {
      if (update?.id) {
        groupMetadataAt.delete(update.id);
      }
    });

    ev.on("messages.upsert", async (upsert) => {
      if (upsert.type !== "notify" && upsert.type !== "append") return;

      for (const msg of upsert.messages || []) {
        const remoteJid = msg?.key?.remoteJid;
        if (!remoteJid) continue;
        if (remoteJid.endsWith("broadcast") || remoteJid === "status@broadcast") {
          continue;
        }

        const extracted = await extractMessageContent(msg.message);
        const chatJid =
          msg.key.remoteJidAlt ||
          msg.key.remoteJid ||
          msg.participantAlt ||
          msg.participant ||
          msg.key.participant;
        const senderJid = jidNormalizedUser(
          msg.key.fromMe
            ? client.user.jid
            : msg.key.participantAlt ||
                msg.key.participant ||
                msg.participantAlt ||
                msg.participant ||
                msg.key.remoteJidAlt ||
                msg.key.remoteJid ||
                msg.jid
        );
        const lidJid = msg.key.remoteJid?.endsWith("lid")
          ? msg.key.remoteJid
          : msg.key.remoteJidAlt?.endsWith("lid")
            ? msg.key.remoteJidAlt
            : msg.key.participant?.endsWith("lid")
              ? msg.key.participant
              : msg.key.participantAlt?.endsWith("lid")
                ? msg.key.participantAlt
                : undefined;

        const contentType = await getContentType(msg.message);
        const isGroupChat = await isJidGroup(chatJid);

        if (
          contentType === "protocolMessage" ||
          contentType === "editedMessage" ||
          contentType === "secretEncryptedMessage"
        ) {
          continue;
        }

        store.upsertMessage(msg);

        if (upsert.type !== "notify") continue;

        const unwrapped = client.unwrap(msg?.message);
        const albumParentId =
          unwrapped?.messageContextInfo?.messageAssociation?.parentMessageKey?.id;
        if (albumParentId && (unwrapped?.imageMessage || unwrapped?.videoMessage)) {
          const list = store.album.get(albumParentId) || [];
          if (!list.some((item) => item?.key?.id === msg.key.id)) {
            list.push(msg);
          }
          store.album.set(albumParentId, list);
          if (store.album.size > 200) {
            store.album.delete(store.album.keys().next().value);
          }
        }

        if (!isJidGroup(senderJid) && !msg.key.fromMe) {
          const pushName = msg.pushName?.replace(/\n/g, "") || "";
          const number = senderJid.replace(/\D/g, "");
          if (!store.contacts[senderJid]) {
            store.contacts[senderJid] = { name: pushName, number, lid: lidJid };
          } else if (!store.contacts[senderJid].lid && lidJid) {
            store.contacts[senderJid] = {
              ...store.contacts[senderJid],
              ...(pushName ? { name: pushName } : {}),
              number,
              lid: lidJid,
            };
          } else if (!store.contacts[senderJid].name && msg.pushName) {
            store.contacts[senderJid] = {
              ...store.contacts[senderJid],
              name: pushName,
              number,
              ...(lidJid ? { lid: lidJid } : {}),
            };
          }
        }

        if (isGroupChat && !store.isGroupMetadataFresh(chatJid)) {
          const meta = await client.groupMetadata(chatJid).catch(() => null);
          if (meta) {
            store.groupMetadata[chatJid] = meta;
            groupMetadataAt.set(chatJid, Date.now());
          }
        }

        if (extracted?.[contentType]?.contextInfo?.expiration) {
          store.expiration[chatJid] = extracted[contentType].contextInfo.expiration;
        } else {
          store.expiration[chatJid] = 0;
        }

        if (contentType === "reactionMessage") {
          const targetId = msg.message.reactionMessage.key.id;
          const voteRecord = store.votes.reaction[targetId];
          if (voteRecord) {
            const emoji = msg.message.reactionMessage.text;
            if (!voteRecord.allowedEmoji || !voteRecord.allowedEmoji.includes(emoji)) {
              continue;
            }
            if (!voteRecord.vote) voteRecord.vote = [];
            let personJid = senderJid;
            let personLid = lidJid;
            if (isLid(personJid)) {
              personLid = personLid || personJid;
              const resolvedPn = await store.lidToJid(personJid).catch(() => null);
              if (resolvedPn) personJid = resolvedPn;
            } else if (!personLid) {
              personLid = (await store.jidToLid(personJid).catch(() => null)) || undefined;
            }
            const existingIdx = voteRecord.vote.findIndex(
              (v) =>
                v.personJid === personJid ||
                v.personJid === senderJid ||
                (personLid && (v.personLid === personLid || v.personJid === personLid))
            );
            if (existingIdx !== -1) {
              const entry = voteRecord.vote[existingIdx];
              entry.vote = emoji;
              entry.personJid = personJid;
              if (personLid) entry.personLid = personLid;
            } else {
              voteRecord.vote.push({ personJid, personLid, vote: emoji });
            }
          }
        }

        if (chatJid !== msg.key.remoteJid) {
          if (!store.messages[chatJid]) {
            store.messages[chatJid] = createChat();
          }
          store.messages[chatJid].upsert(msg);
        }
      }
    });
  };

  store.upsertMessage = async (msg) => {
    const messageSecret = (
      msg?.message?.messageContextInfo || client.unwrap(msg?.message)?.messageContextInfo
    )?.messageSecret;
    if (messageSecret && !store.editSecrets.has(msg?.key?.id)) {
      store.editSecrets.set(msg.key.id, Buffer.from(messageSecret));
    }
    const remoteJid = msg?.key?.remoteJid;
    if (!remoteJid) return;
    if (!store.messages[remoteJid]) {
      store.messages[remoteJid] = createChat();
    }
    store.messages[remoteJid].upsert(msg);
  };

  store.loadMessage = async (jid, id) => {
    return store.messages[jid]?.get(id) || null;
  };

  store.findMessage = async (key) => {
    if (!key?.id) return null;
    const candidates = [key.remoteJidAlt, key.remoteJid].filter(Boolean);
    for (const jid of candidates) {
      const msg = await store.loadMessage(jid, key.id);
      if (msg) return msg;
    }
    for (const jid of candidates) {
      const alt = isLid(jid)
        ? await store.lidToJid(jid).catch(() => null)
        : await store.jidToLid(jid).catch(() => null);
      const msg = alt && (await store.loadMessage(alt, key.id));
      if (msg) return msg;
    }
    for (const chatId of Object.keys(store.messages)) {
      const msg = store.messages[chatId]?.get?.(key.id);
      if (msg) return msg;
    }
    return null;
  };

  store.getName = async (jid) => {
    const normalized = jidNormalizedUser(jid);
    if (normalized.endsWith("@g.us")) {
      const meta = await store.fetchGroupMetadata(normalized).catch(() => ({}));
      return meta.subject || "undefined";
    }
    if (!store.contacts[normalized]) {
      try {
        const parsed = parsePhoneNumberFromString(
          `+${normalized.replace("@s.whatsapp.net", "")}`
        );
        return parsed && parsed.isValid() ? parsed.formatInternational() : "unknown";
      } catch {
        return "unknown";
      }
    }
    return store.contacts[normalized].name || "unknown";
  };

  store.groupStatus = async (jid, mode) => {
    const arr = store.messages[jid]?.array || [];
    const counts = arr.reduce((map, { key: { participant }, pushName }) => {
      if (map.has(participant)) {
        map.get(participant).messageCount++;
      } else {
        map.set(participant, { jid: participant, pushName, messageCount: 1 });
      }
      return map;
    }, new Map());

    const active = Array.from(counts.values(), ({ jid: p, pushName, messageCount }) => ({
      jid: p,
      pushName,
      messageCount,
    })).filter(({ jid: p }) => p);

    const { participants } = await store.fetchGroupMetadata(jid).catch(() => ({}));
    const activeSet = new Set(active.map(({ jid: p }) => p));
    const inactive = (participants || [])
      .filter(({ id }) => !activeSet.has(id))
      .map(({ id, admin }) => ({
        jid: id,
        role: admin === "admin" ? "admin" : "member",
      }));

    return mode === "active" ? active : inactive;
  };

  store.fetchGroupMetadata = async (jid, { force = false } = {}) => {
    if (!(await isJidGroup(jid))) return {};
    if (force || !store.isGroupMetadataFresh(jid)) {
      const meta = await client.groupMetadata(jid).catch(() => null);
      if (meta) {
        store.groupMetadata[jid] = meta;
        groupMetadataAt.set(jid, Date.now());
      }
    }
    return store.groupMetadata[jid] || { participants: [] };
  };

  store.getEphemeralDuration = async (jid) => {
    if (jid && store.expiration[jid]) return store.expiration[jid];
    return false;
  };

  store.jidToLid = async (jid) => {
    if (!jid) return null;
    jid = jid.includes("@") ? jid : `${jid.replace(/\D/g, "")}@s.whatsapp.net`;
    if (isLid(jid)) return jid;
    const cached = store.contacts[jid]?.lid;
    if (cached) return cached;
    const mapped = await client.signalRepository.lidMapping
      .getLIDForPN(jid)
      .catch(() => null);
    if (mapped) {
      store.contacts[jid] = { ...(store.contacts[jid] || {}), lid: mapped };
      return mapped;
    }
    return null;
  };

  store.lidToJid = async (lid) => {
    if (!lid || !isLid(lid)) return null;
    const existing = Object.keys(store.contacts).find(
      (k) => store.contacts[k]?.lid === lid
    );
    if (existing) return existing;
    let mapped = await client.signalRepository.lidMapping
      .getPNForLID?.(lid)
      .catch(() => null);
    if (mapped) {
      mapped = mapped.includes("@") ? mapped : `${mapped}@s.whatsapp.net`;
      store.contacts[mapped] = { ...(store.contacts[mapped] || {}), lid };
      return mapped;
    }
    return null;
  };

  store.addEdit = async (msg) => {
    const messageSecret = (
      msg?.message?.messageContextInfo || client.unwrap(msg?.message)?.messageContextInfo
    )?.messageSecret;
    if (messageSecret && !store.editSecrets.has(msg?.key?.id)) {
      store.editSecrets.set(msg.key.id, Buffer.from(messageSecret));
    }

    const unwrapped = client.unwrap(msg.message);
    const protoMsg =
      unwrapped?.protocolMessage || unwrapped?.editedMessage?.message?.protocolMessage;
    const encType = unwrapped?.secretEncryptedMessage?.secretEncType;

    let resolved;
    if (msg.isEdit) {
      resolved = msg;
    } else if (protoMsg?.editedMessage) {
      resolved = {
        key: { ...msg.key, id: protoMsg.key?.id || msg.key.id },
        message: protoMsg.editedMessage,
      };
    } else if (
      encType === "MESSAGE_EDIT" ||
      encType === proto.Message.SecretEncryptedMessage.SecretEncType.MESSAGE_EDIT
    ) {
      resolved = await client.decryptEdit(msg);
    } else {
      return;
    }

    if (!resolved?.message) return null;
    const targetId = resolved.key.id;
    const history = store.edits.get(targetId) || [await store.findMessage(resolved.key)].filter(Boolean);
    if (
      JSON.stringify(history[history.length - 1]?.message) ===
      JSON.stringify(resolved.message)
    ) {
      return null;
    }
    const editEntry = {
      key: resolved.key,
      message: resolved.message,
      messageTimestamp: msg.messageTimestamp,
      edit: true,
    };
    store.edits.set(targetId, [...history, editEntry]);
    if (store.edits.size > 500) {
      store.edits.delete(store.edits.keys().next().value);
    }
    return editEntry;
  };

  return store;
}

module.exports = {
  makeInMemory,
  loadStore,
  saveStore,
  startAutoSave,
  createChat,
};
