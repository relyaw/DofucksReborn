'use strict';

// Download an unmodified reference snapshot. No login, execution or changes to the active game.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const origin = 'https://dt-proxy-production-login.ankama-games.com';
const names = ['build/script.js','build/styles-native.css'];
const hash = data => crypto.createHash('sha256').update(data).digest('hex');

async function get(file, limit) {
  const res = await fetch(origin + '/' + file, {
    credentials: 'omit', redirect:'error', signal:AbortSignal.timeout(45000), cache:'no-store'
  });
  if (!res.ok || !res.body) throw new Error(file + ' HTTP ' + res.status);
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > limit) throw new Error(file + ' supera el tamaño permitido.');
    chunks.push(chunk);
  }
  if (!size) throw new Error('Archivo vacío ' + file);
  const data = Buffer.concat(chunks);
  if (/^\s*<(?:!doctype|html)/i.test(data.subarray(0,512).toString())) throw new Error('Respuesta HTML inesperada en ' + file);
  return data;
}

async function index(file) {
  const data = await get(file, 8*1024*1024);
  const files = JSON.parse(data.toString('utf8').replace(/^\uFEFF/,'')).files;
  if (!files || typeof files !== 'object' || Array.isArray(files)) throw new Error('Índice incorrecto en ' + file);
  return {data, files:Object.values(files)};
}

async function directory(parent, name) {
  const dest = path.join(parent,name);
  try { await fs.mkdir(dest); } catch (err) { if (err.code !== 'EEXIST') throw err; }
  const stat = await fs.lstat(dest);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('Directorio no válido ' + name);
  return dest;
}

async function main() {
  const manifest = await index('manifest.json');
  const assets = await index('assetMap.json');
  const entries = [...manifest.files,...assets.files];
  if (entries.length !== names.length || names.some(name=>entries.filter(e=>e?.filename === name && e.version != null).length !== 1)) {
    throw new Error('El catálogo de archivos cambió. Revisa los índices antes de continuar.');
  }
  const data = new Map([['manifest.json',manifest.data],['assetMap.json',assets.data]]);
  for (const name of names) data.set(name,await get(name,64*1024*1024));
  const checked = await index('manifest.json');
  const checkedAssets = await index('assetMap.json');
  if (!manifest.data.equals(checked.data) || !assets.data.equals(checkedAssets.data)) {
    throw new Error('Los índices cambiaron durante la descarga. Repite la comprobación.');
  }
  const fingerprints = Object.fromEntries([...data].map(([name,bytes])=>[name,hash(bytes)]));
  const key = hash(JSON.stringify(fingerprints)).slice(0,20);
  const source = await directory(__dirname,'src');
  const browser = await directory(source,'browser');
  const snapshots = await directory(browser,'upstream');
  const target = path.join(snapshots,key);
  let exists = false;
  try {
    const stat = await fs.lstat(target);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Destino no válido.');
    exists = true;
  } catch(err) { if (err.code !== 'ENOENT') throw err; }
  if (!exists) {
    const tmp = await fs.mkdtemp(path.join(snapshots,'.descarga-'));
    try {
      await fs.mkdir(path.join(tmp,'build'));
      for (const [name,bytes] of data) await fs.writeFile(path.join(tmp,name),bytes,{flag:'wx'});
      await fs.writeFile(path.join(tmp,'snapshot.json'),JSON.stringify({
        origin, downloadedAt:new Date().toISOString(), sha256:fingerprints
      },null,2),{flag:'wx'});
      await fs.rename(tmp,target);
    } catch (error) {
      // Only discard files created during this attempt.
      for (const name of [...data.keys(),'snapshot.json']) await fs.unlink(path.join(tmp,name)).catch(()=>{});
      await fs.rmdir(path.join(tmp,'build')).catch(()=>{});
      await fs.rmdir(tmp).catch(()=>{});
      throw error;
    }
  }
  for (const [name, bytes] of data) {
    if (!(await fs.readFile(path.join(target,name))).equals(bytes)) throw new Error('No coincide la copia de '+name);
  }
  console.log(exists ? 'Copia existente verificada' : 'Copia sin modificar guardada y verificada',target);
  for (const name of names) {
    let local = 'sin copia local para comparar';
    if (process.env.APPDATA) {
      try {
        const current = await fs.readFile(path.join(process.env.APPDATA,'Dofucks',name));
        local = current.equals(data.get(name)) ? 'idéntico al local' : 'contenido distinto del local';
      } catch (err) { if(err.code !== 'ENOENT') local='comparación no disponible'; }
    }
    console.log(name,entries.find(e=>e.filename===name).version, data.get(name).length,'bytes,',local);
  }
  console.log('La copia no está activa. No se modificaron la carga de Dofucks, la autenticación ni los perfiles.');
}

main().catch(err=>{
  console.error('No se pudo verificar la descarga.',err.cause?.code || err.message);
  process.exitCode=1;
});
