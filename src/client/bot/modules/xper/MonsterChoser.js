import React from 'react';
import Module from '../../Module';
import {MonsterCondition,koalakHair} from '../../util/XPer/MonsterConditions';

const normalize = text => text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();


// One positive condition matches any of the four Dopeuls or their archimonsters.
const carbonPaper = {
  text:'Papel carbón · Abub, Gink, Nipul o Susej',
  value:384, ids:[384,387,391,393,2384,2493,2540,2289]
};

class Portrait extends React.Component {
  constructor(props) {
    super(props);
    this.state = {index:0};
  }

  render() {
    const {base, ids, name} = this.props;
    const id = ids[this.state.index];
    const size = {width:36,height:36,flexShrink:0,borderRadius:6};
    if (!base || id == null) {
      return <span aria-hidden="true" style={{...size,display:'grid',placeItems:'center',background:'#d9edf2',color:'#146378',fontWeight:600}}>{name.charAt(0).toUpperCase()}</span>;
    }
    return <img key={id} alt="" style={{...size,objectFit:'contain'}}
      src={base + '/gfx/monsters/' + id + '.png'}
      onError={() => this.setState(prev => ({index:prev.index + 1}))}/>;
  }
}

class MonsterChoser extends Module {
  constructor(props) {
    super(props);
    this.tag = 'xper_monster_conditions';
    this.state._[this.tag] = [];
    Object.assign(this.state, {searchText:'', monsters:[], status:''});
    this.sequence = 0;
  }

  onLoaded(data) {
    this.cancelSearch();
    this.setState({searchText:'', monsters:[], status:''});
    const conditions = (Array.isArray(data) ? data : []).filter(m => m && m.mobId != null).map(m => {
      const condition = new MonsterCondition(m.mobId, m.condition, m.count, m.ids);
      if (typeof m.name === 'string') condition.name = m.name;
      return condition;
    }).filter(m => m instanceof MonsterCondition);
    this.props.win.Dofucks.Farmer.XPer.monsterConditions.conditions = conditions;
    return conditions;
  }

  cancelSearch() {
    clearTimeout(this.timer);
    this.sequence++;
    this.request?.abort();
  }

  componentWillUnmount() { super.componentWillUnmount();
    this.cancelSearch();
  }

  search(searchText) {
    this.cancelSearch();
    const query = normalize(searchText);
    if (/^pelos?(?: (?:de )?koalaks?)?$/.test(query)) {
      this.setState({searchText, monsters:[koalakHair], status:'Busca índigo o reineta y prioriza el grupo que reúna más de los dos.'});
      return;
    }
    if (/^papel(?: (?:de )?carbon)?$/.test(query)) {
      this.setState({searchText, monsters:[carbonPaper], status:'Basta con uno de estos dopeuls en el grupo.'});
      return;
    }
    this.setState({searchText, monsters:[], status: !query ? '' : query.length < 2 ? 'Escribe al menos dos letras.' : 'Buscando…'});
    if (query.length >= 2) this.timer = setTimeout(() => this.lookup(query, this.sequence), 280);
  }

  async lookup(query, sequence) {
    const win = this.props.win;
    const base = win?.Config?.dataUrl;
    if (!base) {
      this.setState({status:'El bestiario aún no está listo. Entra con tu personaje y vuelve a buscar.'});
      return;
    }
    const request = this.request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 9000);
    try {
      const url = new URL(base.replace(/\/+$/, '') + '/data/map', win.location.href);
      url.searchParams.set('lang', win.Config.language || 'es');
      if (win.buildVersion != null) url.searchParams.set('v', win.buildVersion);
      const response = await win.fetch(url.href, {
        method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit',
        body:JSON.stringify({class:'Monsters', match:query}), signal:request.signal
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const map = await response.json();
      if (sequence !== this.sequence) return;
      if (!map || typeof map !== 'object' || map.error) throw new Error('Formato inesperado');
      const groups = new Map();
      for (const [key, m] of Object.entries(map)) {
        const text = m?.nameId ?? m?.name;
        const value = Number(m?.id ?? key);
        if (typeof text === 'string' && Number.isInteger(value) && normalize(text).includes(query)) {
          const name = text.trim().replace(/\s+/g,' ');
          const groupKey = normalize(name);
          if (!groups.has(groupKey)) groups.set(groupKey, {text:name, ids:[]});
          const group = groups.get(groupKey);
          if (!group.ids.includes(value)) group.ids.push(value);
        }
      }
      const monsters = Array.from(groups.values(), group => {
        group.ids.sort((a,b) => a-b);
        return {...group, value:group.ids[0]};
      });
      monsters.sort((a,b) => Number(normalize(b.text).startsWith(query)) - Number(normalize(a.text).startsWith(query)) || a.text.localeCompare(b.text,'es'));
      this.setState({monsters, status:monsters.length ? '' : 'Sin coincidencias. Prueba con parte del nombre.'});
    } catch (error) {
      if (sequence === this.sequence) this.setState({status:'No se pudo consultar el bestiario. Vuelve a intentarlo.'});
    } finally {
      clearTimeout(timeout);
    }
  }

  addMonster(monster, avoid = false) {
    const current = this.state._[this.tag];
    const entry = new MonsterCondition(monster.value, avoid ? '=' : '>', 0, monster.ids);
    entry.name = monster.text;
    const matches = item => {
      if (item.name === carbonPaper.text || entry.name === carbonPaper.text) {
        if (item.name === entry.name) return true;
        if (item.condition === '=' && Number(item.count) === 0 || avoid) return false;
      }
      return item.ids.some(id=>entry.ids.includes(id)) ||
        (item.name && normalize(item.name) === normalize(entry.name));
    };
    this.setMonsterConditions([...current.filter(item => !matches(item)), entry]);
    this.search('');
  }

  setMonsterConditions(conditions) {
    this.setValue(conditions);
    this.props.win.Dofucks.Farmer.XPer.monsterConditions.conditions = conditions;
    if (!this.props.win.Dofucks.Farmer.XPer.pending) this.props.win.Dofucks.Farmer.XPer.filtersChanged();
  }

  render() {
    const {searchText, monsters, status} = this.state;
    const conditions = this.state._[this.tag];
    const assets = this.props.win?.Config?.assetsUrl;
    const base = typeof assets === 'string' ? assets.replace(/^http:/i,'https:').replace(/\/+$/, '') : '';
    const portrait = (name, ids) => <Portrait key={base + ':' + ids.join(',')} base={base} ids={ids} name={name || '?'} />;
    return (
      <div style={{padding:'4px 14px 12px'}}>
        <input type="search" aria-label="Buscar monstruo" placeholder="Buscar monstruo o Papel carbón" value={searchText}
          style={{width:'100%', padding:'10px 4px', border:0, borderBottom:'1px solid #9caeb5', fontSize:16}}
          onChange={e => this.search(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && monsters.length) {e.preventDefault(); this.addMonster(monsters[0]);}
            else if (e.key === 'Enter') this.search(searchText);
            else if (e.key === 'Escape') this.search('');
          }}/>
        <div role="status" style={{color:'#adc1d3',margin:'6px 0'}}>{status}</div>
        <div style={{maxHeight:280, overflowY:'auto'}}>
          {monsters.map(m => (
            <div className="monster-result" key={m.value}>
              <button type="button" className="monster-add" aria-label={'Buscar ' + m.text}
                onClick={()=>this.addMonster(m)}>{portrait(m.text,m.ids)}<span>{m.text}</span></button>
              <button type="button" className="monster-avoid" aria-label={'Evitar ' + m.text}
                onClick={()=>this.addMonster(m,true)}>Evitar</button>
            </div>
          ))}
        </div>
        {conditions.map((m,i) => {
          const name = m.name || 'Monstruo #' + m.mobId;
          const avoid = m.condition === '=' && Number(m.count) === 0;
          const required = m.condition === '>' && Number(m.count) === 0;
          const change = exclude => this.addMonster({text:name,value:m.mobId,ids:m.ids},exclude);
          return (
            <div key={m.mobId + ':' + i} className="monster-filter-row">
              {portrait(name,m.ids)}
              <div className="monster-filter-name">{name}
                <div>{avoid ? 'Excluir el grupo si aparece' : required ? 'Mínimo 1 en el grupo' : m.condition + ' ' + m.count}</div>
              </div>
              <button type="button" className="monster-remove" aria-label={'Quitar ' + name}
                onClick={()=>this.setMonsterConditions(conditions.filter((_,j)=>j!==i))}>Quitar</button>
              <div className="monster-modes" role="group" aria-label={'Filtro de ' + name}>
                <button type="button" aria-pressed={required} onClick={()=>change(false)}>Buscar</button>
                <button type="button" aria-pressed={avoid} onClick={()=>change(true)}>Evitar</button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }
}
export default MonsterChoser;
