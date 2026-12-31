import React from 'react';

import Module from '../Module';
import Path from '../util/Path';
import FlatButton from 'material-ui/FlatButton';
import DropDownMenu from 'material-ui/DropDownMenu';
import MenuItem from 'material-ui/MenuItem';

const uploadInputStyle = {
  cursor: 'pointer', position: 'absolute', top: 0, bottom: 0,
  right: 0, left: 0, width: '100%', height: '100%', opacity: 0
};

class PathChooser extends Module {
  constructor(props) {
    super(props);
    this.tag = 'path_chooser';
    this.state._[this.tag] = {value: null, paths: []};
    this.state.message = '';
    this.state.running = false;
  }

  ready() {
    this.farmer = this.props.win.Dofucks.Farmer;
    this.farmer.onRouteState = (running,message) => this.setState({running,message});
    this.refreshZone = () => {
      if (!this.disposed && this.props.win.Dofucks.Path?.world) this.forceUpdate();
    };
    this.farmer.onZoneProgress = this.refreshZone;
    this.props.win.isoEngine?.on?.('mapLoaded',this.refreshZone);
  }

  startRoute() {
    this.setState({confirmReset:false});
    const message = this.farmer?.startRoute();
    if (message) this.setState({message});
  }

  worldProgress() {
    const path=this.props.win.Dofucks.Path;
    if (path.action!=='archis') return '';
    path.startWorld();
    return path.world.progress();
  }

  resetWorld() {
    const world=this.props.win.Dofucks.Path.world;
    if (!world || this.farmer?.routeRunning || !this.state.confirmReset) return;
    this.setState({confirmReset:false,message:world.resetProgress() ?
      world.progress() : 'No se pudo reiniciar el conteo del personaje.'});
  }

  stopReading() {
    const reader = this.reader;
    this.reader = null;
    if (reader?.readyState === 1) reader.abort();
  }

  componentWillUnmount() {
    this.stopReading();
    if (this.farmer) {
      this.farmer.onZoneProgress = null;
      const engine=this.props.win.isoEngine;
      if (engine?.removeListener) engine.removeListener('mapLoaded',this.refreshZone);
      else engine?.off?.('mapLoaded',this.refreshZone);
      this.farmer.onRouteState = null;
      if (this.farmer.routeRunning) this.farmer.stopRoute();
    }
    super.componentWillUnmount();
  }

  onLoad(profile) {
    this.stopReading();
    const saved = profile?.[this.tag];
    const paths = [];
    let value = null;
    const savedPaths = Array.isArray(saved?.paths) ? saved.paths : [];
    for (const [index, entry] of savedPaths.entries()) {
      const path = Path.normalize(entry?.path);
      if (!path || typeof entry?.name !== 'string' || !entry.name.trim()) continue;
      if (saved.value != null && Number(saved.value) === index) value = paths.length;
      paths.push({name:entry.name, path});
    }
    // Never carry a route from the previous character or start movement during profile load.
    if (this.farmer?.routeRunning) this.farmer.stopRoute();
    this.props.win.Dofucks.Path.setPath(paths[value]?.path || []);
    const message = savedPaths.length !== paths.length
      ? 'Se omitieron rutas guardadas con coordenadas inválidas o saltos entre mapas.' : '';
    const progress=this.worldProgress();
    this.setState({...this.getSavableObject({paths,value}),message:message || progress,running:false,confirmReset:false});
  }

  choose(paths, value) {
    const services = this.props.win?.Dofucks;
    if ((value !== null && !paths[value]) || !services?.Path || !this.characterName || this.characterId == null) {
      this.setState({message:'Selecciona un personaje y una ruta válida.'});
      return;
    }
    this.stopReading();
    services.Farmer.stopRoute();
    services.Path.setPath(paths[value]?.path || []);
    this.setValue({paths,value});
    this.setState({message:this.worldProgress(),confirmReset:false});

  }

  onPathChosen(e, k, v) {
    this.choose(this.state._[this.tag].paths, v === 'none' ? null : Number(v));
  }

  render() {
    const {paths,value} = this.state._[this.tag];
    const {running} = this.state;
    const selected = value != null && !!paths[value];
    const zone = selected && paths[value].path.action==='archis' && this.props.win.Dofucks?.Path?.world?.zoneProgress();
    return (
      <div>
        <div style={{display:'flex',alignItems:'center'}}>
          <div style={{flex:'7 1 0',minWidth:0}} title={selected ? paths[value].name : 'Sin ruta'}>
            <DropDownMenu value={selected ? String(value) : 'none'} onChange={this.onPathChosen.bind(this)}
              selectionRenderer={()=>selected ? paths[value].name : 'Sin ruta'}
              autoWidth={false} style={{width:'100%'}} disabled={!paths.length}>
              <MenuItem value="none" primaryText="Sin ruta" />
              {paths.map((elem,i) => <MenuItem key={i} value={String(i)} primaryText={elem.name} />)}
            </DropDownMenu>
          </div>
          <div style={{flex:'5 1 0',minWidth:0}}>
            <FlatButton label="Abrir rutas" containerElement="label" style={{height:48,lineHeight:'48px'}}>
              <input type="file" accept=".json,application/json" style={uploadInputStyle} onChange={this.onFileLoaded.bind(this)}/>
            </FlatButton>
          </div>
        </div>
        <div className="route-controls">
          <button type="button" className="route-play" aria-label="Iniciar ruta" title="Iniciar ruta"
            disabled={!selected || running} onClick={()=>this.startRoute()}>
            <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24"><path d="M7 4 L20 12 L7 20 Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" fill="currentColor"/></svg>
          </button>
          <button type="button" className="route-stop" aria-label="Detener ruta" title="Detener ruta"
            disabled={!running} onClick={()=>this.farmer.stopRoute()}>
            <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24"><g fill="currentColor"><rect x="5" y="3" width="5" height="18" rx="1.5"/><rect x="14" y="3" width="5" height="18" rx="1.5"/></g></svg>
          </button>
          <span role="status" className={running?'is-running':''}>{running?'Ruta en curso':selected?'Ruta detenida':'Selecciona una ruta'}</span>
        </div>
        {zone && <div className="zone-progress" title="Mapas exteriores del catálogo, incluidos los que puedan tener accesos bloqueados">
          <strong>{zone.name}</strong>
          <div className="zone-track" role="progressbar" aria-label={'Mapas revisados en '+zone.name}
            aria-valuemin={0} aria-valuemax={zone.total} aria-valuenow={zone.checked}>
            <div style={{width:(100*zone.checked/zone.total)+'%'}}/>
          </div>
          <div className="zone-counts">
            <span>{zone.checked} de {zone.total} revisados</span>
            <b>{!zone.left ? 'Zona completa' : zone.left===1 ? '1 mapa por recorrer' : zone.left+' mapas por recorrer'}</b>
          </div>
        </div>}
        {this.state.message && <div role="status" style={{padding:'0 10px 8px',overflowWrap:'anywhere'}}>{this.state.message}</div>}
        {selected && paths[value].path.action==='archis' && !running &&
          (this.state.confirmReset ? <div style={{padding:'0 10px 8px'}}>
            ¿Borrar los mapas y zonas revisados por este personaje?
            <div>
              <FlatButton label="Cancelar" onClick={()=>this.setState({confirmReset:false})}/>
              <FlatButton label="Borrar conteo" secondary onClick={()=>this.resetWorld()}/>
            </div>
          </div> : <FlatButton label="Reiniciar conteo" onClick={()=>this.setState({confirmReset:true})}/>)}
      </div>
    );
  }

  rejectFile(reason) {
    this.setState({message:reason + ' La selección de rutas no cambió.'});
  }

  onFileLoaded(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    this.stopReading();
    const reader = this.reader = new FileReader();
    reader.onerror = () => {
      if (reader !== this.reader) return;
      this.reader = null;
      this.rejectFile('No se pudo leer el archivo.');
    };
    reader.onload = () => {
      if (reader !== this.reader) return;
      this.reader = null;
      let parsed;
      try {
        parsed = JSON.parse(reader.result.replace(/^\uFEFF/, ''));
      } catch {
        this.rejectFile('El archivo JSON no es válido.');
        return;
      }
      this.validateJsonPaths(parsed);
    };
    reader.readAsText(file);
  }

  validateJsonPaths(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Object.keys(obj).length) {
      this.rejectFile('Se esperaba un archivo con rutas y sus nombres.');
      return;
    }
    const paths = [];
    for (const [name, points] of Object.entries(obj)) {
      const path = Path.normalize(points);
      if (!name.trim() || !path) {
        if (points && typeof points === 'object' && !Array.isArray(points)) {
          this.rejectFile('Acción especial no válida en «' + name + '». Comprueba el archivo y la versión de Dofucks.');
          return;
        }
        this.rejectFile('Revisa «' + (name.trim() || 'Sin nombre') + '». Usa dos o más mapas contiguos en formato «x,y».');
        return;
      }
      paths.push({name:name.trim(),path});
    }
    // Keep unrelated saved routes when importing a special action.
    if (paths.some(entry=>entry.path.action || entry.path.access)) {
      const previous = this.state._[this.tag].paths.filter(old=>
        !paths.some(item=>item.name===old.name || (item.path.action && item.path.action===old.path?.action)));
      this.choose([...previous,...paths],previous.length);
    } else this.choose(paths,0);
  }
}

export default PathChooser;
