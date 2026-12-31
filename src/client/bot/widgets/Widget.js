import React from 'react';
import Settings from 'material-ui/svg-icons/action/settings';
import Compass from 'material-ui/svg-icons/action/explore';
import Target from 'material-ui/svg-icons/action/track-changes';
import Filter from 'material-ui/svg-icons/content/filter-list';
import Terrain from 'material-ui/svg-icons/maps/terrain';
import Chart from 'material-ui/svg-icons/action/trending-up';
import Banco from 'material-ui/svg-icons/action/account-balance';
// import Misiones from 'material-ui/svg-icons/action/assignment';
import Shop from 'material-ui/svg-icons/action/store';
import Trash from 'material-ui/svg-icons/action/delete';
import Heart from 'material-ui/svg-icons/action/favorite-border';
import Stats from 'material-ui/svg-icons/av/equalizer';
import Bell from 'material-ui/svg-icons/social/notifications-none';
import Chevron from 'material-ui/svg-icons/navigation/expand-more';

const icons = {
  // Misiones,
  'Resumen de sesión': Chart, 'Opciones generales': Settings, 'Personaje y rutas': Compass, Combate: Target,
  Recolección: Terrain, 'Filtro de monstruos': Filter, Banco, Ventas: Shop, 'Eliminar objetos': Trash,
  Descanso: Heart, Características: Stats, Notificaciones: Bell
};

export default class Widget extends React.Component {
  constructor(props) {
    super(props);
    this.state = {collapsed:!props.initiallyOpen && props.title !== 'Combate'};
  }
  render() {
    const {title, activable, enabled, children} = this.props;
    const Icon = icons[title] || Settings;
    const open = !this.state.collapsed;
    return (
      <section className={'widget'+(open?' expanded':'')+(enabled?' enabled':'')}>
        <div className="section-head">
          <button type="button" className="disclosure" aria-expanded={open}
            onClick={()=>this.setState({collapsed:open},()=>this.props.onExpand?.(!open))}>
            <Icon color="currentColor" style={{width:19,height:19}}/>
            <span>{title}</span>
            <Chevron color="currentColor" style={{width:19,height:19}}/>
          </button>
          {activable && <button type="button" className="power" role="switch" aria-checked={!!enabled}
            aria-label={title} title={(enabled?'Desactivar ':'Activar ')+title}
            onClick={()=>enabled ? this.props.onDisable() : this.props.onEnable()}><span/></button>}
        </div>
        <div className="collapsable" hidden={!open}>{children}</div>
      </section>
    );
  }
}
