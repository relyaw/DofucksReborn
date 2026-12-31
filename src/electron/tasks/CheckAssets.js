const fs = require('node:fs');
const path = require('node:path');
const Task = require('./Task');

class CheckAssets extends Task {
  constructor(win, manifest, assetMap) {
    super(win);
    this.assets = manifest;
    this.assets2 = assetMap;
    this.toDownload = [];
    this.assetsToDownload = [];
    this.versions = {};
  }
  do(cb) {
    this.inform('Comprobando los archivos locales…', 35);
    try {
      const data = JSON.parse(fs.readFileSync(path.join(this.path,'versions.json'),'utf8'));
      if (data && typeof data === 'object' && !Array.isArray(data)) this.versions = data;
    } catch { /* First run or unreadable local index. */ }
    for (const [index,queue] of [[this.assets,this.toDownload],[this.assets2,this.assetsToDownload]]) {
      for (const {filename,version} of Object.values(index)) {
        const target = index === this.assets ? path.join(this.path,'build',path.basename(filename)) : path.join(this.path,filename);
        let ok = false;
        try {
          const stat = fs.statSync(target);
          ok = stat.isFile() && stat.size > 0 && this.versions[filename] === version;
        } catch { /* Missing files must be retrieved even when the version matches. */ }
        if (!ok) queue.push(filename);
      }
    }
    cb();
  }
}
module.exports = CheckAssets;
