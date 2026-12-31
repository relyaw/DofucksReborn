const fs = require('fs');
const {download} = require('electron-dl');
const {assetMapUrl, publicDir} = require('../constants.js');
var Task = require('./Task');

class AssetMapGetter extends Task {

	constructor(win) {
		super(win);

		this.assets = [];
		this.tries = 0;
	}
		
  checkContent(cb) {
    try {
      const data = JSON.parse(fs.readFileSync(this.path+'/assetMap.json', 'utf8'));
      if (!data?.files || typeof data.files !== 'object' || Array.isArray(data.files) ||
          Object.values(data.files).some(item=>!item || typeof item.filename !== 'string' || !item.filename || item.version == null)) {
        throw new Error('Datos incompletos');
      }
      this.assets = data.files;
    } catch {
      return this.do(cb);
    }
    cb(false);
  }

  do(cb) {
    const text = 'Descargando la lista de recursos…';
    if (this.win.isDestroyed() || ++this.tries > 3) {
			return cb(true);
		}
		this.inform(text, 15);
		download(this.win, assetMapUrl, {
			filename: 'assetMap.json',
			directory: this.path
		}).then((res) => {
			this.checkContent(cb);
		}, (err) => {
			cb(true);
		});
	}
}

module.exports = AssetMapGetter;