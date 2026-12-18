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
  const { exec, spawn } = require('child_process');
  exportedModules.bot.restart = async function () {
    if (process.env.pm_id !== undefined) {
      return new Promise((resolve) => {
        exec(`pm2 restart ${process.env.pm_id}`, (err) => {
          if (err) process.exit(0);
          resolve();
        });
      });
    }
    const args = JSON.stringify(process.argv.slice(1));
    const cwd = JSON.stringify(process.cwd());
    const script = `setTimeout(() => { const { spawn } = require('child_process'); spawn(process.execPath, ${args}, { cwd: ${cwd}, detached: true, stdio: 'ignore' }).unref(); }, 1500);`;
    spawn(process.execPath, ['-e', script], { cwd: process.cwd(), detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => process.exit(0), 300);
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
