let mod = global.Baileys || null;
let waVersionPromise = null;
let socketFactoryWrapper = null;

async function load() {
  if (mod) return mod;
  mod = await import("@whiskeysockets/baileys");
  global.Baileys = mod;
  return mod;
}

function getModule() {
  if (!mod) {
    mod = global.Baileys || null;
  }

  if (!mod) {
    throw new Error(
      "Baileys has not been loaded yet. Start the application through index.js first."
    );
  }

  return mod;
}

if (!mod) {
  try {
    mod = require("@whiskeysockets/baileys");
    global.Baileys = mod;
  } catch (_) {
    load().catch((err) => console.error("Failed to load Baileys:", err));
  }
}

function setSocketWrapper(wrapper) {
  socketFactoryWrapper = typeof wrapper === "function" ? wrapper : null;
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function fetchLatestBaileysVersion() {
  if (!waVersionPromise) {
    waVersionPromise = (async () => {
      if (process.env.WA_VERSION) {
        const parts = process.env.WA_VERSION.split(/[.,]/).map(Number);
        if (parts.length === 3 && parts.every(Number.isFinite)) {
          return { version: parts, isLatest: false };
        }
      }

      await load();

      try {
        const m = getModule();
        const latest = await withTimeout(m.fetchLatestBaileysVersion(), 5000);
        if (Array.isArray(latest?.version) && latest.isLatest) {
          return { version: latest.version, isLatest: true };
        }
        if (typeof m.fetchLatestWaWebVersion === "function") {
          const waWeb = await withTimeout(m.fetchLatestWaWebVersion(), 5000).catch(() => null);
          if (Array.isArray(waWeb?.version) && waWeb.isLatest) {
            return { version: waWeb.version, isLatest: true };
          }
        }
        if (Array.isArray(latest?.version)) {
          return { version: latest.version, isLatest: Boolean(latest.isLatest) };
        }
      } catch (_) {}

      waVersionPromise = null;
      return { version: undefined, isLatest: false };
    })();
  }
  return waVersionPromise;
}

function getWrappedSocketFactory(orig) {
  if (typeof orig !== "function" || !socketFactoryWrapper) return orig;
  return socketFactoryWrapper(orig);
}

module.exports = new Proxy({}, {
  get(_, prop) {
    if (prop === "load") return load;
    if (prop === "fetchLatestBaileysVersion") return fetchLatestBaileysVersion;
    if (prop === "setSocketWrapper") return setSocketWrapper;
    if (prop === "default") return getWrappedSocketFactory(getModule().default);
    if (prop === "makeWASocket") return getWrappedSocketFactory(getModule().makeWASocket || getModule().default);
    return getModule()[prop];
  },

  has(_, prop) {
    if (prop === "load" || prop === "fetchLatestBaileysVersion" || prop === "setSocketWrapper") return true;
    return prop in getModule();
  },

  ownKeys() {
    const keys = new Set(Reflect.ownKeys(getModule()));
    keys.add("fetchLatestBaileysVersion");
    keys.add("setSocketWrapper");
    return [...keys];
  },

  getOwnPropertyDescriptor(_, prop) {
    const value =
      prop === "fetchLatestBaileysVersion"
        ? fetchLatestBaileysVersion
        : prop === "setSocketWrapper"
          ? setSocketWrapper
          : getModule()[prop];
    if (value === undefined) return undefined;

    return {
      enumerable: true,
      configurable: true,
      value,
    };
  },
});
