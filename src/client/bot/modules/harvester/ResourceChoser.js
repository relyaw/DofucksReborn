import React from 'react';
import Module from '../../Module';

import Jobs from '../../db/Jobs';
import Skills from '../../db/Skills';
import Interactives from '../../db/Interactives';
import itemIcons from '../../db/ItemIcons.json';

import RaisedButton from 'material-ui/RaisedButton';
import Dialog from 'material-ui/Dialog';
import {List, ListItem} from 'material-ui/List';

const jobSymbols = {2:'🪓',24:'⛏️',26:'⚗️',28:'🌾',36:'🎣'};
const itemSymbols = {2:'🌳',24:'💎',26:'🌿',28:'🌾',36:'🐟'};

class HarvestIcon extends React.Component {
  constructor(props) {
    super(props);
    this.state = {failed: null};
  }

  render() {
    const {style, base, folder, id, symbol} = this.props;
    const root = (typeof base === 'string' ? base : '').replace(/^http:/i, 'https:').replace(/\/+$/, '');
    const url = root && id != null && id >= 0 ? root + '/gfx/' + folder + '/' + id + '.png' : '';
    return (
      <span aria-hidden="true" style={{...style, display:'grid', placeItems:'center', width:24, height:24, fontSize:20, lineHeight:1}}>
        {url && this.state.failed !== url
          ? <img key={url} src={url} alt="" width="24" height="24" style={{objectFit:'contain'}}
              onError={() => this.setState({failed:url})} />
          : symbol}
      </span>
    );
  }
}


const jobNames = { 2: "Leñador", 24: "Minero", 26: "Alquimista", 28: "Campesino", 36: "Pescador" };
const resourceNames = {
  "1": "Fresno",
  "8": "Roble",
  "17": "Hierro",
  "24": "Plata",
  "25": "Oro",
  "26": "Bauxita",
  "28": "Tejo",
  "29": "Ébano",
  "30": "Olmo",
  "31": "Arce",
  "32": "Carpe",
  "33": "Castaño",
  "34": "Nogal",
  "35": "Cerezo silvestre",
  "37": "Kobalto",
  "38": "Trigo",
  "39": "Lúpulo",
  "42": "Lino",
  "43": "Cebada",
  "44": "Centeno",
  "45": "Avena",
  "46": "Cáñamo",
  "47": "Malta",
  "52": "Estaño",
  "53": "Cobre",
  "54": "Manganeso",
  "55": "Bronce",
  "61": "Edelweiss",
  "66": "Menta silvestre",
  "67": "Trébol de cinco hojas",
  "68": "Orquídea freyesca",
  "71": "Peces pequeños de mar",
  "74": "Peces de río",
  "75": "Peces pequeños de río",
  "76": "Peces grandes de río",
  "77": "Peces de mar",
  "78": "Peces grandes de mar",
  "79": "Peces gigantes de río",
  "81": "Peces gigantes de mar",
  "98": "Bombú",
  "100": "Pischis",
  "101": "Olivioleta",
  "108": "Bambú",
  "109": "Bambú oscuro",
  "110": "Bambú sagrado",
  "111": "Arroz",
  "112": "Pandulina",
  "113": "Dolomita",
  "114": "Silicato",
  "121": "Kalipto",
  "131": "Campanilla de las nieves",
  "132": "Peces de Frigost",
  "133": "Álamo temblón",
  "134": "Frostiz",
  "135": "Obsidiana"
};

function ResourceRow({style,children}) {
  return <label style={style}>{children}</label>;
}

class ResourceChoser extends Module {
  constructor(props) {
    super(props);
    this.harvestJobs = [2, 24, 26, 28, 36];
    this.tag = "harvester_items";
    this.state._[this.tag] = [];
    this.state.open = false;
    this.state.levels = {};
    this.state.loaded = false;
    this.allowed = new Set();
    this.refreshJobs = this.refreshJobs.bind(this);
  }

  refreshJobs() {
    clearTimeout(this.retryJobs);
    const player = this.props.win?.gui?.playerData;
    const active = this.characterId != null && String(player?.id) === String(this.characterId);
    const jobs = active ? player.jobs : null;
    if (jobs !== this.jobs) {
      for (const event of ['jobListUpdated', 'jobExperienceUpdate', 'jobLevelUp']) {
        this.jobs?.removeListener?.(event, this.refreshJobs);
        jobs?.on?.(event, this.refreshJobs);
      }
      this.jobs = jobs;
    }
    const levels = {};
    const allowed = new Set();
    for (const id of this.harvestJobs) {
      const job = jobs?.list?.[id];
      const level = Number(job?.experience?.jobLevel);
      if (!(level > 0) || !Array.isArray(job?.description?.skills)) continue;
      levels[id] = level;
      for (const entry of job.description.skills) {
        const skill = Skills[entry.skillId];
        if (skill?.parentJobId === id && skill.gatheredRessourceItem > 0 &&
            level >= (entry.info?.levelMin ?? skill.levelMin)) allowed.add(Number(skill.id));
      }
    }
    this.allowed = allowed;
    // Preserve saved preferences while the client receives jobs and levels separately.
    const selected = this.preferences.filter(id => allowed.has(id));
    this.props.win.Dofucks.Farmer.Harvester.useSkills = selected;
    const loaded = Array.isArray(jobs?.jobOriginalOrder) || Object.keys(levels).length > 0;
    this.setState({levels, loaded, ...this.getSavableObject(selected)});
    if (this.characterId != null && !jobs) this.retryJobs = setTimeout(this.refreshJobs, 500);
  }

  componentWillUnmount() {
    clearTimeout(this.retryJobs);
    for (const event of ['jobListUpdated', 'jobExperienceUpdate', 'jobLevelUp']) {
      this.jobs?.removeListener?.(event, this.refreshJobs);
    }
    super.componentWillUnmount();
  }

  handleOpen() {
    if (this.preferences) this.refreshJobs();
    this.setState({open: true});
  }

  handleClose() {
    const h = this.props.win?.Dofucks?.Farmer?.Harvester;
    if (this.changed && h?.enabled && !h.currentElem) h.resume(100);
    this.changed = false;
    this.setState({open: false});
  }

  renderJobs() {
    var jobs = [];
    for (var i in Jobs) {
      var job = Jobs[i];
      if (this.state.levels[job.id]) {
        var items = this.renderItems(job.id);
        if (!items.length) continue;
        jobs.push(
          <ListItem primaryText={jobNames[job.id] + ' · Nv. ' + this.state.levels[job.id]}
            leftIcon={<HarvestIcon base={this.props.win?.Config?.assetsUrl} folder="jobs" id={job.iconId} symbol={jobSymbols[job.id]} />}
            nestedItems={items}
            initiallyOpen={true}
            key={"job-"+job.id}
          />
        )
      }
    }
    return jobs.length ? jobs : <p>{this.state.loaded
      ? 'Sin recursos disponibles para tus oficios actuales.'
      : 'Consultando los oficios del personaje…'}</p>;
  }

  renderItems(jobId) {
    var items = [];
    for (const skill of Object.values(Skills)) {
      if (skill.parentJobId === jobId && this.allowed.has(Number(skill.id))) {
        const id = Number(skill.id);
        const selected = this.state._[this.tag].includes(id);
        items.push(
          <ResourceRow key={'skill-'+id} style={{display:'flex',alignItems:'center',gap:12,
            padding:'10px 18px 10px 32px',cursor:'pointer',borderRadius:6,
            background:selected?'rgba(87,223,192,0.14)':'transparent'}}>
            <HarvestIcon base={this.props.win?.Config?.assetsUrl} folder="items"
              id={itemIcons[skill.gatheredRessourceItem]} symbol={itemSymbols[jobId]} />
            <span style={{flex:1}}>{resourceNames[skill.interactiveId] || Interactives[skill.interactiveId].nameId}</span>
            <input type="checkbox" data-id={id} checked={selected}
              style={{width:20,height:20,cursor:'pointer',accentColor:'#57dfc0'}}
              onChange={event=>this.onItemCheck(id,event.target.checked)} />
          </ResourceRow>
        )
      }
    }
    return items;
  }

  onLoad(profile) {
    this.changed = false;
    this.setState({open:false});
    const saved = profile?.[this.tag];
    const items = Array.isArray(saved) ? [...new Set(saved.map(Number).filter(id=>
      Number.isInteger(id) && this.harvestJobs.includes(Skills[id]?.parentJobId) &&
      Skills[id].gatheredRessourceItem !== -1))] : [];
    this.preferences = items;
    this.refreshJobs();
  }

  onItemCheck(id, checked) {
    if (!this.allowed.has(Number(id))) return;
    const items = new Set(this.preferences.filter(value => this.allowed.has(value)));
    if (checked) items.add(Number(id));
    else items.delete(Number(id));
    this.changed = true;
    const next = [...items];
    this.preferences = next;
    this.props.win.Dofucks.Farmer.Harvester.useSkills = next;
    this.setValue(next);
  }

  render() {
    const actions = [<button type="button" style={{background:"#57dfc0",color:"#122131",border:0,borderRadius:6,padding:"9px 20px",cursor:"pointer"}} onClick={()=>this.handleClose()}>Listo</button>];
    return (
      <div>
        <RaisedButton label={"Elegir recursos (" + this.state._[this.tag].length + ")"} primary={true} fullWidth={true} onClick={this.handleOpen.bind(this)}/>
        <Dialog
            title={"Recursos por oficio (" + this.state._[this.tag].length + ")"}
            actions={actions}
            modal={false}
            open={this.state.open}
            onRequestClose={this.handleClose.bind(this)}
            autoScrollBodyContent={true}
            bodyStyle={{height: "90vh"}}
          >
            <List>
              {this.state.open && this.renderJobs()}
            </List>
        </Dialog>
      </div>
    );
  }
}

export default ResourceChoser;

