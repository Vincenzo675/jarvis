const fs = require('fs');
const path = require('path');
const libPath = path.join(__dirname);
const files = fs.readdirSync(libPath);
const exportedModules = {};

files.forEach((file) => {
  const filePath = path.join(libPath, file);
  const stats = fs.statSync(filePath);
  if (stats.isFile() && path.extname(file) === '.js') {
    const moduleName = path.basename(file, '.js');
    const requiredModule = require(filePath);
    if (typeof requiredModule === 'object') {
      for (const functionName in requiredModule) {
        if (Object.prototype.hasOwnProperty.call(requiredModule, functionName)) {
          exportedModules[functionName] = requiredModule[functionName];
        }
      }
    } else {
      exportedModules[moduleName] = requiredModule;
    }
  }
});


Object.assign(exportedModules, require('./scraper/index'));

if (exportedModules.bot) {
  const pathMod = require('path');
  const rootDir = pathMod.resolve(__dirname, '..');

  const inProcessRestart = async () => {
    try {
      const { loadEnv } = require('jarvis-md');
      if (fs.existsSync(pathMod.join(rootDir, 'config.env'))) {
        loadEnv(pathMod.join(rootDir, 'config.env'));
      }
    } catch (_) {}

    try {
      const sys = require('./system');
      if (Array.isArray(sys.commands)) sys.commands.length = 0;
    } catch (_) {}

    const pluginsDir = pathMod.join(rootDir, 'plugins');
    const configFile = pathMod.join(rootDir, 'config.js');
    for (const key of Object.keys(require.cache)) {
      if (key === configFile || key.startsWith(pluginsDir + pathMod.sep)) {
        delete require.cache[key];
      }
    }

    const { Jarvis } = require('./Base');
    await Jarvis({ isStarted: true });
  };

  exportedModules.bot.restart = async function () {
    if (process.env.pm_id !== undefined) {
      try {
        const pm2 = require('pm2');
        return await new Promise((resolve) => {
          pm2.connect((err) => {
            if (err) {
              inProcessRestart().then(resolve, resolve);
              return;
            }
            pm2.restart(process.env.pm_id, (restartErr) => {
              pm2.disconnect();
              if (restartErr) {
                inProcessRestart().then(resolve, resolve);
              } else {
                resolve();
              }
            });
          });
        });
      } catch (_) {}
    }
    return await inProcessRestart();
  };
}

Object.keys(exportedModules).forEach((key) => {
  Object.defineProperty(exportedModules, key, {
    enumerable: false,
    configurable: false,
    writable: false,
  });
});

module.exports = exportedModules;
