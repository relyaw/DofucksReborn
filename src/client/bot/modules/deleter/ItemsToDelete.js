import React from 'react';
import Module from '../../Module';
import itemIcons from '../../db/ItemIcons.json';

const fold = s => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const line = {display:'flex', alignItems:'center', gap:10, padding:'6px 0', borderBottom:'1px solid #314254'};
const button = {padding:'7px 9px', border:0, borderRadius:4, background:'#e6f5f7', color:'#005f70', cursor:'pointer'};

class ItemPhoto extends React.Component {
  constructor(props) {
    super(props);
    this.state = {failed:false};
  }
  render() {
    const size = {width:36,height:36,flexShrink:0};
    if (!this.props.src || this.state.failed) {
      return <span aria-hidden="true" style={{...size,display:'grid',placeItems:'center',fontSize:21}}>📦</span>;
    }
    return <img alt="" src={this.props.src} style={{...size,objectFit:'contain'}} onError={()=>this.setState({failed:true})}/>;
  }
}

class ItemsToDelete extends Module {
  constructor(props) {
    super(props);
    this.tag = 'deleter_items_to_delete';
    this.state._[this.tag] = [];
    Object.assign(this.state,{query:'',results:[],status:''});
    this.sequence = 0;
  }

  onLoad(profile) {
    this.search('');
    const saved = profile?.[this.tag];
    const rows = Array.isArray(saved) ? saved.filter(m=>m && Number.isInteger(Number(m.value)) && m.value != null) : [];
    this.syncList(rows);
    this.setState(this.getSavableObject(rows));
  }

  syncList(rows) {
    const deleter = this.props.win?.Dofucks?.Deleter;
    if (deleter) deleter.wantToDelete = rows.map(item=>item.value);
  }

  saveList(rows) {
    const services = this.props.win?.Dofucks;
    if (this.disposed || (services && 'profileId' in services && services.profileId !== String(this.characterId)) || this.characterId == null || !this.characterName || !this.props.win?.Dofucks?.Deleter) {
      this.setState({status:'Entra con tu personaje para editar la lista.'});
      return;
    }
    this.syncList(rows);
    this.setValue(rows);
  }

  cancelSearch() {
    clearTimeout(this.timer);
    this.sequence++;
    this.request?.abort();
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.cancelSearch();
  }

  search(query) {
    this.cancelSearch();
    const match = fold(query);
    this.setState({query, results:[], status:!match ? '' : match.length < 2 ? 'Escribe al menos dos letras.' : 'Buscando…'});
    if (match.length >= 2) this.timer = setTimeout(()=>this.lookup(match,this.sequence),280);
  }

  async lookup(match,seq) {
    const win = this.props.win;
    const base = win?.Config?.dataUrl;
    if (!base) {
      this.setState({status:'El catálogo aún no está listo. Vuelve a buscar al entrar al juego.'});
      return;
    }
    const request = this.request = new AbortController();
    const timeout = setTimeout(()=>request.abort(),9000);
    try {
      const url = new URL(base.replace(/\/+$/,'')+'/data/map',win.location.href);
      url.searchParams.set('lang',win.Config.language || 'es');
      if (win.buildVersion != null) url.searchParams.set('v',win.buildVersion);
      const response = await win.fetch(url.href,{method:'POST',credentials:'omit',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({class:'Items',match}),signal:request.signal});
      if (!response.ok) throw new Error('HTTP '+response.status);
      const data = await response.json();
      if (seq !== this.sequence) return;
      if (!data || typeof data !== 'object' || data.error) throw new Error('Catálogo no disponible');
      const types = win.gui?.databases?.ItemTypes;
      if (!types || !Object.keys(types).length) {
        this.setState({status:'El catálogo de recursos todavía está cargando. Vuelve a buscar en unos segundos.'});
        return;
      }
      const unique = new Map();
      for (const m of Object.values(data)) {
        const text = m?.nameId ?? m?.name;
        const value = Number(m?.id);
        if (typeof text !== 'string' || !Number.isSafeInteger(value) || value <= 0 || !fold(text).includes(match)) continue;
        // Use the inventory's Resources tab. Before category initialization only accept the resource supertype.
        const type = types[m.typeId];
        if (!type) continue;
        const resource = type.category == null ? Number(type.superTypeId) === 9 : Number(type.category) === 2;
        if (!resource) continue;
        unique.set(value,{value,text,iconId:m.iconId ?? itemIcons[value]});
      }
      const results = [...unique.values()].sort((a,b)=>Number(fold(b.text).startsWith(match))-Number(fold(a.text).startsWith(match)) || a.text.localeCompare(b.text,'es'));
      this.setState({results,status:results.length ? '' : 'No se encontraron recursos.'});
    } catch (err) {
      if (seq === this.sequence) this.setState({status:'No se pudo consultar el catálogo de recursos. Vuelve a intentarlo.'});
    } finally {clearTimeout(timeout);}
  }

  renderRow(item,selected) {
    const list = this.state._[this.tag];
    const present = list.some(m=>Number(m.value)===Number(item.value));
    const assets = this.props.win?.Config?.assetsUrl;
    const base = typeof assets === 'string' ? assets.replace(/^http:/i,'https:').replace(/\/+$/,'') : '';
    const icon = item.iconId ?? itemIcons[item.value];
    const src = base && icon != null && /^\d+$/.test(String(icon)) ? base+'/gfx/items/'+icon+'.png' : '';
    return <div key={item.value} style={line}>
      <ItemPhoto key={src} src={src}/>
      <div style={{flex:1,minWidth:0,overflowWrap:'anywhere'}}>
        <div style={{fontSize:14}}>{item.text || 'Objeto'}</div>
        <small style={{color:'#acbed3'}}>ID {item.value}</small>
      </div>
      {selected ? <button type="button" style={button} onClick={()=>this.saveList(list.filter(m=>Number(m.value)!==Number(item.value)))}>Quitar</button>
        : <button type="button" disabled={present} style={{...button,opacity:present?0.65:1}}
            onClick={()=>{if (!present) this.saveList([...list,item]);}}>{present?'En lista':'Añadir'}</button>}
    </div>;
  }

  render() {
    const list = this.state._[this.tag];
    return <div style={{padding:'10px 14px'}}>
      <input type="search" aria-label="Buscar recurso para eliminar" placeholder="Buscar recurso" value={this.state.query}
        style={{width:'100%',fontSize:16,padding:'10px 4px',border:0,borderBottom:'1px solid #9caeb5'}}
        onChange={e=>this.search(e.target.value)} onKeyDown={e=>{if(e.key==='Escape') this.search('');}}/>
      <div role="status">{this.state.status}</div>
      <div style={{maxHeight:240,overflowY:'auto'}}>{this.state.results.map(item=>this.renderRow(item,false))}</div>
      <div style={{marginTop:14,fontWeight:600}}>Lista de eliminación ({list.length})</div>
      <div style={{color:'#f8c48c',lineHeight:'17px',margin:'6px 0'}}>Si activas Recolección o el Filtro de monstruos, se pueden borrar todas las unidades al terminar un combate o alcanzar el límite de peso.</div>
      <div style={{maxHeight:260,overflowY:'auto'}}>{list.map(item=>this.renderRow(item,true))}</div>
    </div>;
  }
}
export default ItemsToDelete;
