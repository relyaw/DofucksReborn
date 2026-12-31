const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {Script} = require('node:vm');
const {download} = require('electron-dl');
const {host} = require('../constants.js');
const Task = require('./Task');

function validate(file, pending) {
  const stat = fs.lstatSync(pending);
  if (!stat.isFile() || !stat.size) throw new Error('Descarga incompleta');
  if (!/\.(js|css)$/i.test(file)) return;
  const text = fs.readFileSync(pending, 'utf8');
  if (!text.trim() || /^\s*</.test(text)) throw new Error('Contenido inesperado');
  if (file === 'build/script.js') new Script(text, {filename:file});
}

// Keep the previous files for recovery, including any local edits.
function install(root, batch) {
  const backup = path.join(root, 'update-backups', Date.now()+'-'+randomUUID());
  const applied = [];
  for (const entry of batch) {
    if (!fs.existsSync(entry.target)) continue;
    if (!fs.lstatSync(entry.target).isFile()) throw new Error('Destino no válido');
    entry.old = path.join(backup, path.relative(root,entry.target));
    fs.mkdirSync(path.dirname(entry.old), {recursive:true});
    fs.copyFileSync(entry.target,entry.old,fs.constants.COPYFILE_EXCL);
  }
  try {
    for (const entry of batch) {
      fs.renameSync(entry.pending,entry.target);
      applied.push(entry);
    }
  } catch (error) {
    for (const entry of applied.reverse()) {
      try {
        if (entry.old) fs.copyFileSync(entry.old,entry.target);
        else fs.unlinkSync(entry.target);
      } catch (restoreError) {
        console.error('[Actualización] Recuperación manual requerida',backup,restoreError.code);
      }
    }
    throw error;
  }
}

class DownloadAssets extends Task {
  constructor(win, files, assets, versions, manifest, assetMap) {
    super(win);
    this.versions = {...versions};
    this.jobs = [];
    for (const [names,index,build] of [[files,manifest,true],[assets,assetMap,false]]) {
      const entries = new Map(Object.values(index).map(item=>[item.filename,item]));
      for (const file of names) this.jobs.push({file,build,version:entries.get(file)?.version});
    }
  }

  async update() {
    if (!this.jobs.length) return false;
    const batch = [];
    const seen = new Set(['versions.json']);
    const next = {...this.versions};
    try {
      for (const {file,build,version} of this.jobs) {
        if (this.win.isDestroyed()) throw new Error('Ventana cerrada');
        if (!file || version == null || /[:\\?#%]/.test(file) ||
            file.split('/').some(p=>!p || /[. ]$/.test(p))) throw new Error('Índice no válido');
        const name = path.basename(file);
        const relative = build ? 'build/'+name : file;
        const key = relative.toLowerCase();
        if (seen.has(key) || key.startsWith('update-backups/')) throw new Error('Destino duplicado');
        seen.add(key);
        const target = path.join(this.path,relative);
        const directory = path.dirname(target);
        fs.mkdirSync(directory,{recursive:true});
        const inside = path.relative(fs.realpathSync(this.path),fs.realpathSync(directory));
        if (inside.startsWith('..') || path.isAbsolute(inside)) throw new Error('Destino fuera de carpeta');
        const filename = randomUUID()+'.part';
        const pending = path.join(directory,filename);
        this.inform('Descargando '+name+'…',40+Math.round(48*batch.length/this.jobs.length));
        batch.push({target,pending});
        await download(this.win,host+'/'+file,{directory,filename});
        validate(file,pending);
        next[file] = version;
      }
      if (this.win.isDestroyed()) throw new Error('Ventana cerrada');
      this.inform('Guardando respaldo e instalando la actualización…',95);
      const target = path.join(this.path,'versions.json');
      const pending = target+'.'+randomUUID()+'.part';
      batch.push({target,pending});
      fs.writeFileSync(pending,JSON.stringify(next),{flag:'wx'});
      install(this.path,batch);
      this.versions = next;
      return true;
    } finally {
      for (const {pending} of batch) {
        try { fs.unlinkSync(pending); }
        catch (err) { if (err.code !== 'ENOENT') console.warn('[Actualización]',err.code); }
      }
    }
  }

  do(cb) {
    this.update().then(changed=>cb(false,changed), error=>{
      console.error('[Actualización]',error.code || 'Descarga incompleta');
      cb(true,false);
    });
  }
}
module.exports = DownloadAssets;
