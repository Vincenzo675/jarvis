const { AsyncLocalStorage } = require("async_hooks");
const { DataTypes, Op } = require("sequelize");
const axios = require("axios");
const config = require("../../config");
const bailys = require("../bailys");

const DATABASE = config.DATABASE;
const STORAGE_VERSION = 3;
const FALLBACK_FLUSH_INTERVAL_MS = 3000;
const BULK_BATCH_SIZE = 300;
const FULL_WRITE_BATCH_SIZE = 500;

const sessionsMap = new Map();
const flushQueues = new Map();
const flushScheduled = new Set();

let dbInitPromise = null;
let periodicTimer = null;
let periodicFlushing = false;
let exitHookRegistered = false;

class SimpleMutex {
  constructor() {
    this._tail = Promise.resolve();
  }

  async runExclusive(fn) {
    let release;
    const prev = this._tail;
    this._tail = new Promise((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

async function fetchSessionFromBackend(sessionId) {
  const baseUrl = typeof global.api !== "undefined" ? global.api : "";
  if (!baseUrl) return null;
  const response = await axios.get(`${baseUrl}bot/session?query=${sessionId}`);
  return response?.data?.result || null;
}

const WhatsappSession = DATABASE.define("WhatsappSession", {
  sessionId: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false,
  },
  sessionData: {
    type: DataTypes.TEXT,
    allowNull: true,
    get() {
      const raw = this.getDataValue("sessionData");
      try {
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        console.error(
          { session: this.getDataValue("sessionId"), err: e },
          "Error parsing sessionData from DB"
        );
        return null;
      }
    },
    set(val) {
      try {
        this.setDataValue("sessionData", val ? JSON.stringify(val) : null);
      } catch (e) {
        console.error(
          {
            session: this.getDataValue("sessionId") || (val && val.sessionIdFromPayload),
            err: e,
          },
          "Error stringifying sessionData for DB"
        );
        this.setDataValue("sessionData", null);
      }
    },
  },
  creds: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  storageVersion: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
});

const WhatsappSessionKey = DATABASE.define(
  "WhatsappSessionKey",
  {
    sessionId: {
      type: DataTypes.STRING,
      primaryKey: true,
      allowNull: false,
    },
    keyName: {
      type: DataTypes.STRING,
      primaryKey: true,
      allowNull: false,
    },
    value: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
  },
  {
    timestamps: false,
    indexes: [{ fields: ["sessionId"] }],
  }
);

async function ensureColumns(model, columns) {
  const queryInterface = DATABASE.getQueryInterface();
  const tableName = model.getTableName();
  const existing = await queryInterface.describeTable(tableName);
  for (const [colName, colDef] of Object.entries(columns)) {
    if (!existing[colName]) {
      console.info(`Adding column '${colName}' to '${tableName}'`);
      await queryInterface.addColumn(tableName, colName, colDef);
    }
  }
}

async function runInitializeDatabase() {
  try {
    await DATABASE.authenticate();
    console.info("Database connection established.");
    await WhatsappSession.sync();
    await ensureColumns(WhatsappSession, {
      creds: { type: DataTypes.TEXT, allowNull: true },
      storageVersion: { type: DataTypes.INTEGER, allowNull: true },
    });
    await WhatsappSessionKey.sync();
    console.info("WhatsappSession tables synced.");
  } catch (error) {
    console.error("DB initialization error:", error);
    throw error;
  }
}

function initializeDatabase() {
  if (!dbInitPromise) {
    dbInitPromise = runInitializeDatabase();
  }
  return dbInitPromise;
}

function bufferReplacer(_, value) {
  if (
    Buffer.isBuffer(value) ||
    value instanceof Uint8Array ||
    (value && typeof value === "object" && value.type === "Buffer" && value.data !== undefined)
  ) {
    return {
      type: "Buffer",
      data: Buffer.from(value?.data ?? value).toString("base64"),
    };
  }
  return value;
}

function bufferReviver(_, value) {
  if (value && typeof value === "object" && value.type === "Buffer") {
    if (typeof value.data === "string") {
      return Buffer.from(value.data, "base64");
    }
    if (Array.isArray(value.data)) {
      return Buffer.from(value.data);
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const keys = Object.keys(value);
    if (keys.length > 0 && keys.every((k) => /^\d+$/.test(k))) {
      const vals = Object.values(value);
      if (vals.every((v) => typeof v === "number" && v >= 0 && v <= 255)) {
        return Buffer.from(vals);
      }
    }
  }
  return value;
}

function serializeJson(obj) {
  return JSON.stringify(obj, bufferReplacer);
}

function deserializeJson(input) {
  return JSON.parse(typeof input === "string" ? input : JSON.stringify(input), bufferReviver);
}

function extractKeyDataBuffer(val) {
  const keyData = val && val.keyData;
  if (!keyData) return null;
  let buf = null;
  if (Buffer.isBuffer(keyData) || keyData instanceof Uint8Array) {
    buf = Buffer.from(keyData);
  } else if (keyData.type === "Buffer") {
    if (typeof keyData.data === "string") {
      buf = Buffer.from(keyData.data, "base64");
    } else if (Array.isArray(keyData.data)) {
      buf = Buffer.from(keyData.data);
    }
  } else if (Array.isArray(keyData)) {
    buf = Buffer.from(keyData);
  }
  return buf && buf.length ? buf : null;
}

function createEmptySessionData() {
  return {
    creds: {},
    keys: {},
    dirtyKeys: new Set(),
    deletedKeys: new Set(),
    credsDirty: false,
  };
}

function hasPendingChanges(sessionData) {
  return Boolean(
    sessionData &&
      (sessionData.credsDirty ||
        sessionData.dirtyKeys.size > 0 ||
        sessionData.deletedKeys.size > 0)
  );
}

async function flushSessionChanges(sessionId, sessionData) {
  if (!hasPendingChanges(sessionData)) return;

  const dirty = [...sessionData.dirtyKeys];
  const deleted = [...sessionData.deletedKeys];
  const credsDirty = sessionData.credsDirty;

  sessionData.dirtyKeys.clear();
  sessionData.deletedKeys.clear();
  sessionData.credsDirty = false;

  try {
    const upserts = [];
    for (const keyName of dirty) {
      const val = sessionData.keys[keyName];
      if (val === undefined || val === null) continue;
      upserts.push({
        sessionId,
        keyName,
        value: serializeJson(val),
      });
    }

    await DATABASE.transaction(async (transaction) => {
      for (let i = 0; i < upserts.length; i += BULK_BATCH_SIZE) {
        await WhatsappSessionKey.bulkCreate(upserts.slice(i, i + BULK_BATCH_SIZE), {
          updateOnDuplicate: ["value"],
          transaction,
        });
      }
      for (let i = 0; i < deleted.length; i += BULK_BATCH_SIZE) {
        await WhatsappSessionKey.destroy({
          where: {
            sessionId,
            keyName: deleted.slice(i, i + BULK_BATCH_SIZE),
          },
          transaction,
        });
      }
      if (credsDirty) {
        await WhatsappSession.upsert(
          {
            sessionId,
            creds: serializeJson(sessionData.creds),
            storageVersion: STORAGE_VERSION,
          },
          {
            fields: ["creds", "storageVersion"],
            transaction,
          }
        );
      }
    });
  } catch (error) {
    for (const keyName of dirty) {
      if (!sessionData.deletedKeys.has(keyName) && sessionData.keys[keyName] !== undefined) {
        sessionData.dirtyKeys.add(keyName);
      }
    }
    for (const keyName of deleted) {
      if (!sessionData.dirtyKeys.has(keyName)) {
        sessionData.deletedKeys.add(keyName);
      }
    }
    if (credsDirty) {
      sessionData.credsDirty = true;
    }
    throw error;
  }
}

function enqueueFlush(sessionId) {
  const sessionData = sessionsMap.get(sessionId);
  if (!sessionData || !hasPendingChanges(sessionData)) {
    return flushQueues.get(sessionId) || Promise.resolve();
  }

  const prev = flushQueues.get(sessionId) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const current = sessionsMap.get(sessionId);
      if (current && hasPendingChanges(current)) {
        await flushSessionChanges(sessionId, current);
      }
    });

  flushQueues.set(sessionId, next);
  return next;
}

function scheduleFlush(sessionId) {
  if (flushScheduled.has(sessionId)) return;
  flushScheduled.add(sessionId);
  setImmediate(() => {
    flushScheduled.delete(sessionId);
    enqueueFlush(sessionId).catch((error) => {
      console.error("Failed to flush session keys", { sessionId, err: error });
    });
  });
}

async function flushAllSessionsInternal() {
  if (periodicFlushing) return;
  periodicFlushing = true;
  try {
    const ids = [...sessionsMap.keys()];
    await Promise.all(
      ids.map((sessionId) =>
        enqueueFlush(sessionId).catch((error) => {
          console.error("Failed to flush session keys", { sessionId, err: error });
        })
      )
    );
  } finally {
    periodicFlushing = false;
  }
}

function startPeriodicSave() {
  if (!periodicTimer) {
    periodicTimer = setInterval(flushAllSessionsInternal, FALLBACK_FLUSH_INTERVAL_MS);
    periodicTimer.unref?.();
  }
  if (!exitHookRegistered) {
    exitHookRegistered = true;
    process.on("beforeExit", () => {
      flushAllSessionsInternal().catch(() => {});
    });
  }
}

startPeriodicSave();

function createTransactionalKeyStore(rawStore) {
  const txStorage = new AsyncLocalStorage();
  const txMutexes = new Map();

  function getTxMutex(key) {
    const name = String(key || "default");
    if (!txMutexes.has(name)) {
      txMutexes.set(name, new SimpleMutex());
    }
    return txMutexes.get(name);
  }

  async function prefetchInto(ctx, type, ids) {
    const existing = ctx.cache[type];
    const missing = existing ? ids.filter((id) => !(id in existing)) : ids;
    if (missing.length) {
      const fetched = await rawStore.get(type, missing);
      ctx.cache[type] = ctx.cache[type] || {};
      Object.assign(ctx.cache[type], fetched);
    }
  }

  return {
    get: async (type, ids) => {
      const ctx = txStorage.getStore();
      if (!ctx) {
        return rawStore.get(type, ids);
      }
      await prefetchInto(ctx, type, ids);
      const result = {};
      for (const id of ids) {
        const value = ctx.cache[type]?.[id];
        if (value !== undefined && value !== null) {
          result[id] = value;
        }
      }
      return result;
    },
    set: async (data) => {
      const ctx = txStorage.getStore();
      if (!ctx) {
        return rawStore.set(data);
      }
      for (const type in data) {
        ctx.cache[type] = ctx.cache[type] || {};
        ctx.mutations[type] = ctx.mutations[type] || {};
        Object.assign(ctx.cache[type], data[type]);
        Object.assign(ctx.mutations[type], data[type]);
      }
    },
    isInTransaction: () => Boolean(txStorage.getStore()),
    exitTransaction: (work) => txStorage.exit(work),
    prefetch: async (type, ids) => {
      const ctx = txStorage.getStore();
      if (!ctx) {
        throw new Error("Cannot prefetch without transaction");
      }
      await prefetchInto(ctx, type, ids);
    },
    clear: async () => {
      await rawStore.clear?.();
    },
    transaction: async (work, key = "default") => {
      const existing = txStorage.getStore();
      if (existing) {
        return work();
      }
      const mutex = getTxMutex(key);
      return mutex.runExclusive(async () => {
        const ctx = { cache: {}, mutations: {} };
        const result = await txStorage.run(ctx, work);
        if (Object.keys(ctx.mutations).length > 0) {
          await rawStore.set(ctx.mutations);
        }
        return result;
      });
    },
  };
}

class CustomAuthState {
  constructor(sessionId) {
    this.sessionId = sessionId;
    if (!sessionsMap.has(sessionId)) {
      sessionsMap.set(sessionId, createEmptySessionData());
    }
    this.sessionData = sessionsMap.get(sessionId);

    const rawStore = {
      get: async (type, ids) => {
        const out = {};
        for (const id of ids) {
          const value = this._getKey(type, id);
          if (value !== undefined && value !== null) {
            out[id] = value;
          }
        }
        return out;
      },
      set: async (data) => {
        let changed = false;
        for (const type in data) {
          for (const id in data[type]) {
            const value = data[type][id];
            if (value !== undefined && value !== null) {
              this._setKey(type, id, value);
            } else {
              this._deleteKey(type, id);
            }
            changed = true;
          }
        }
        if (changed) {
          scheduleFlush(this.sessionId);
        }
      },
      clear: async () => {
        await this.clear();
      },
    };

    this.keyStore = createTransactionalKeyStore(rawStore);
  }

  get creds() {
    return this.sessionData.creds;
  }

  get keys() {
    return this.sessionData.keys;
  }

  _getKey(type, id) {
    const keyName = `${type}-${id}`;
    let value = this.sessionData.keys[keyName];
    if (type === "app-state-sync-key" && value) {
      const keyBuf = extractKeyDataBuffer(value);
      if (!keyBuf) {
        console.warn("App state sync key has no key data", {
          session: this.sessionId,
          type,
          id,
        });
        return undefined;
      }
      try {
        const WAProto = bailys.WAProto;
        value = WAProto.Message.AppStateSyncKeyData.fromObject({
          ...value,
          keyData: keyBuf,
        });
      } catch (error) {
        console.warn("Failed to deserialize app state sync key", {
          session: this.sessionId,
          type,
          id,
          err: error,
        });
        return undefined;
      }
    }
    return value;
  }

  _setKey(type, id, value) {
    const keyName = `${type}-${id}`;
    this.sessionData.keys[keyName] = value;
    this.sessionData.deletedKeys.delete(keyName);
    this.sessionData.dirtyKeys.add(keyName);
  }

  _deleteKey(type, id) {
    this._deleteKeyByName(`${type}-${id}`);
  }

  _deleteKeyByName(keyName) {
    delete this.sessionData.keys[keyName];
    this.sessionData.dirtyKeys.delete(keyName);
    this.sessionData.deletedKeys.add(keyName);
  }

  _parseLegacyFileMap(fileMap, source) {
    try {
      this.sessionData.creds = fileMap["creds.json"] ? deserializeJson(fileMap["creds.json"]) : {};
    } catch (e) {
      console.error(`Error parsing creds.json from ${source}`, {
        session: this.sessionId,
        err: e,
        source,
      });
      this.sessionData.creds = {};
    }

    this.sessionData.keys = {};
    for (const [fileName, fileValue] of Object.entries(fileMap)) {
      if (!fileName.endsWith(".json") || fileName === "creds.json") continue;
      try {
        this.sessionData.keys[fileName.slice(0, -5)] = deserializeJson(fileValue);
      } catch (e) {
        console.warn(`Failed to parse key file '${fileName}' from ${source}`, {
          session: this.sessionId,
          file: fileName,
          err: e,
          source,
        });
      }
    }
    return Object.keys(this.sessionData.creds).length > 0;
  }

  async _loadV3() {
    const row = await WhatsappSession.findByPk(this.sessionId, {
      attributes: ["sessionId", "creds", "storageVersion"],
    });
    if (!row) {
      return { found: false };
    }
    if (!(row.storageVersion >= STORAGE_VERSION) || !row.creds) {
      return { found: true, legacy: true };
    }
    this.sessionData.creds = deserializeJson(row.creds);
    const keyRows = await WhatsappSessionKey.findAll({
      where: { sessionId: this.sessionId },
      attributes: ["keyName", "value"],
      raw: true,
    });
    const keys = {};
    for (const entry of keyRows) {
      try {
        keys[entry.keyName] = deserializeJson(entry.value);
      } catch (_) {
        console.warn("Skipping unreadable key row", {
          session: this.sessionId,
          keyName: entry.keyName,
        });
      }
    }
    this.sessionData.keys = keys;
    return { found: true, legacy: false };
  }

  async _writeFullV3() {
    const rows = Object.entries(this.sessionData.keys)
      .filter(([, val]) => val !== undefined && val !== null)
      .map(([keyName, val]) => ({
        sessionId: this.sessionId,
        keyName,
        value: serializeJson(val),
      }));

    await DATABASE.transaction(async (transaction) => {
      await WhatsappSessionKey.destroy({
        where: { sessionId: this.sessionId },
        transaction,
      });
      for (let i = 0; i < rows.length; i += FULL_WRITE_BATCH_SIZE) {
        await WhatsappSessionKey.bulkCreate(rows.slice(i, i + FULL_WRITE_BATCH_SIZE), {
          transaction,
        });
      }
      await WhatsappSession.upsert(
        {
          sessionId: this.sessionId,
          creds: serializeJson(this.sessionData.creds),
          storageVersion: STORAGE_VERSION,
        },
        {
          fields: ["creds", "storageVersion"],
          transaction,
        }
      );
    });

    this.sessionData.dirtyKeys.clear();
    this.sessionData.deletedKeys.clear();
    this.sessionData.credsDirty = false;
    return rows.length;
  }

  async _migrateToV3(source) {
    try {
      const count = await this._writeFullV3();
      console.info("Session stored in per-key layout", {
        session: this.sessionId,
        keys: count,
        source,
      });
    } catch (error) {
      console.error("Session migration failed, continuing from memory", {
        session: this.sessionId,
        err: error,
        source,
      });
    }
  }

  async loadSession({ skipBackend = false } = {}) {
    if (Object.keys(this.sessionData.creds).length > 0) {
      console.info("Session already loaded in memory", { session: this.sessionId });
      return;
    }

    try {
      const loaded = await this._loadV3();
      if (loaded.found && !loaded.legacy && Object.keys(this.sessionData.creds).length) {
        console.info("Session loaded from database", { session: this.sessionId });
        this._validateAndCleanKeys();
        return;
      }
      if (loaded.found) {
        const legacyRow = await WhatsappSession.findByPk(this.sessionId, {
          attributes: ["sessionId", "sessionData"],
        });
        if (
          legacyRow?.sessionData &&
          this._parseLegacyFileMap(legacyRow.sessionData, "database")
        ) {
          console.log(`- Migrating session ${this.sessionId} to the new storage format...`);
          this._validateAndCleanKeys();
          await this._migrateToV3("legacy-blob");
          return;
        }
        console.warn("Session row found in DB but no usable credentials", {
          session: this.sessionId,
        });
      }
    } catch (dbError) {
      console.error("Error loading from database, will try session backend", {
        session: this.sessionId,
        err: dbError,
      });
    }

    if (skipBackend) {
      console.info("No stored session, terminal login needed", { session: this.sessionId });
      this.sessionData.creds = {};
      this.sessionData.keys = {};
      return;
    }

    try {
      console.log(`- Fetching initial data for session ${this.sessionId}...`);
      const backendData = await fetchSessionFromBackend(this.sessionId);
      if (backendData && this._parseLegacyFileMap(backendData, "session-backend")) {
        this._validateAndCleanKeys();
        await this._migrateToV3("session-backend");
        return;
      }
      console.warn("Session backend returned no valid credentials", {
        session: this.sessionId,
      });
    } catch (error) {
      console.error(`Error fetching session: ${error.message}`);
      console.warn("Failed to fetch session from backend", {
        session: this.sessionId,
        err: error.message,
      });
    }

    console.info("No existing session found", { session: this.sessionId });
    this.sessionData.creds = {};
    this.sessionData.keys = {};
  }

  _validateAndCleanKeys() {
    const invalid = [];
    for (const [keyName, val] of Object.entries(this.sessionData.keys)) {
      if (val === null || val === undefined) {
        invalid.push(keyName);
        continue;
      }
      if (keyName.startsWith("app-state-sync-key-") && !extractKeyDataBuffer(val)) {
        invalid.push(keyName);
      }
    }
    for (const keyName of invalid) {
      this._deleteKeyByName(keyName);
    }
    if (invalid.length) {
      console.info("Cleaned up invalid keys", {
        session: this.sessionId,
        cleanedCount: invalid.length,
      });
      scheduleFlush(this.sessionId);
    }
  }

  isLinked() {
    return Boolean(this.sessionData.creds?.me?.id);
  }

  startFresh() {
    const initFn = bailys.initAuthCreds || global.initAuthCreds;
    if (typeof initFn !== "function") {
      throw new Error("Baileys is not loaded yet");
    }
    for (const keyName of Object.keys(this.sessionData.keys)) {
      this._deleteKeyByName(keyName);
    }
    this.sessionData.creds = initFn();
    this.sessionData.credsDirty = true;
    scheduleFlush(this.sessionId);
  }

  getAccountId() {
    return this._accountDigits() || this.sessionId;
  }

  hasAccountId() {
    return this._accountDigits() !== null;
  }

  _accountDigits() {
    const id = this.sessionData.creds?.me?.id;
    const digits = typeof id === "string" ? id.split(/[:@]/)[0] : "";
    return /^\d+$/.test(digits) ? digits : null;
  }

  async saveSession() {
    await enqueueFlush(this.sessionId);
  }

  async initAuthCreds() {
    return this.sessionData.creds;
  }

  async saveCredentials(update) {
    if (update && typeof update === "object") {
      Object.assign(this.sessionData.creds, update);
    }
    this.sessionData.credsDirty = true;
    scheduleFlush(this.sessionId);
  }

  async resetSignalKeys() {
    const resetPrefixes = [
      "session-",
      "sender-key-",
      "sender-key-memory-",
      "identity-key-",
      "device-list-",
    ];
    let removed = 0;
    for (const keyName of Object.keys(this.sessionData.keys)) {
      if (resetPrefixes.some((prefix) => keyName.startsWith(prefix))) {
        this._deleteKeyByName(keyName);
        removed++;
      }
    }
    await this.saveSession();
    return removed;
  }

  async clear() {
    this.sessionData.creds = {};
    this.sessionData.keys = {};
    this.sessionData.dirtyKeys.clear();
    this.sessionData.deletedKeys.clear();
    this.sessionData.credsDirty = false;
    await CustomAuthState.deleteSessionById(this.sessionId);
  }

  getBaileysKeysInterface() {
    return {
      get: (type, ids) => this.keyStore.get(type, ids),
      set: (data) => this.keyStore.set(data),
      transaction: (work, key) => this.keyStore.transaction(work, key),
      exitTransaction: (work) => this.keyStore.exitTransaction(work),
      clear: () => this.keyStore.clear(),
      prefetch: async (type, ids) => {
        if (this.keyStore.isInTransaction()) {
          await this.keyStore.prefetch(type, ids);
        }
      },
    };
  }

  static async deleteGarbageSessions(keepSessionIds) {
    try {
      const where = { sessionId: { [Op.notIn]: keepSessionIds } };
      const deletedCount = await WhatsappSession.destroy({ where });
      await WhatsappSessionKey.destroy({ where });
      let memoryCount = 0;
      for (const sessionId of sessionsMap.keys()) {
        if (!keepSessionIds.includes(sessionId)) {
          sessionsMap.delete(sessionId);
          flushQueues.delete(sessionId);
          flushScheduled.delete(sessionId);
          memoryCount++;
        }
      }
      if (deletedCount > 0 || memoryCount > 0) {
        console.log(
          `Cleaned up ${deletedCount} sessions from database and ${memoryCount} from memory`
        );
      }
      return deletedCount;
    } catch (error) {
      console.error("Error during garbage session cleanup", { err: error });
      throw error;
    }
  }

  static async deleteSessionById(sessionId) {
    try {
      flushScheduled.delete(sessionId);
      const pendingFlush = flushQueues.get(sessionId);
      sessionsMap.delete(sessionId);
      flushQueues.delete(sessionId);
      if (pendingFlush) {
        await pendingFlush.catch(() => {});
      }
      const deletedCount = await WhatsappSession.destroy({ where: { sessionId } });
      await WhatsappSessionKey.destroy({ where: { sessionId } });
      if (deletedCount > 0) {
        console.log(`Cleaned up session ${sessionId} from database and memory`);
      }
      return deletedCount;
    } catch (error) {
      console.error("Error deleting session by ID", { sessionId, err: error });
      throw error;
    }
  }

  static async saveAllSessions() {
    while (periodicFlushing) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await flushAllSessionsInternal();
  }

  static getStats() {
    const stats = {};
    for (const [sessionId, data] of sessionsMap.entries()) {
      stats[sessionId] = {
        keys: Object.keys(data.keys).length,
        pendingWrites: data.dirtyKeys.size + data.deletedKeys.size,
      };
    }
    return stats;
  }

  static stopPeriodicSave() {
    if (periodicTimer) {
      clearInterval(periodicTimer);
      periodicTimer = null;
    }
  }
}

module.exports = {
  CustomAuthState,
  initializeDatabase,
};
