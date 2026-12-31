import React from 'react';
import Module from '../../Module';

const defaults = {min:1, max:4};
const validSize = value => /^[1-4]$/.test(String(value));

class LevelMinMax extends Module {
  constructor(props) {
    super(props);
    this.tag = 'xper_group_size';
    this.state._[this.tag] = defaults;
    this.state.draft = {min:String(defaults.min),max:String(defaults.max)};
  }

  onLoad(profile) {
    const saved = profile?.[this.tag];
    const max = /^[5-8]$/.test(String(saved?.max)) ? defaults.max : saved?.max;
    const range = validSize(saved?.min) && validSize(max) && Number(saved.min)<=Number(max)
      ? {min:Number(saved.min),max:Number(max)} : defaults;
    this.applyRange(range,false);
  }

  applyRange(range,save) {
    const service = this.props.win.Dofucks.Farmer.XPer;
    service.minGroupSize = range.min;
    service.maxGroupSize = range.max;
    const version = this.profileVersion;
    this.setState({
      ...this.getSavableObject(range),
      draft:{min:String(range.min),max:String(range.max)}
    },()=>{
      if (save && !this.disposed && this.profileVersion === version) this.save();
    });
    // An action already sent belongs to the previous selection. Do not queue a second one.
    if (save && !service.pending) service.filtersChanged();
  }

  render() {
    const active = this.state._[this.tag];
    const {draft} = this.state;
    const error = !validSize(draft.min) || !validSize(draft.max)
      ? 'Elige entre 1 y 4 monstruos.'
      : Number(draft.min) > Number(draft.max) ? 'El mínimo no puede superar el máximo.' : '';
    const changed = draft.min !== String(active.min) || draft.max !== String(active.max);
    const canApply = !error && changed && this.characterId != null;
    return (
      <form className="group-levels" onSubmit={event=>{
        event.preventDefault();
        if (canApply) this.applyRange({min:Number(draft.min),max:Number(draft.max)},true);
      }}>
        <strong style={{gridColumn:'1/-1'}}>Monstruos por grupo</strong>
        {['min','max'].map(key=>(
          <label key={key}>
            {key === 'min' ? 'Mínimo' : 'Máximo'}
            <input type="text" inputMode="numeric" autoComplete="off" value={draft[key]}
              aria-invalid={!!error}
              onFocus={event=>event.target.select()}
              onChange={event=>{
                const value = event.target.value;
                this.setState(prev=>({draft:{...prev.draft,[key]:value}}));
              }}
              onKeyDown={event=>{
                event.stopPropagation();
                if (event.key === 'Escape') this.setState({draft:{min:String(active.min),max:String(active.max)}});
              }}/>
          </label>
        ))}
        <div className="level-actions" style={{justifyContent:'flex-end'}}>
          <button type="submit" disabled={!canApply}>Aplicar</button>
        </div>
        {error && <div role="alert">{error}</div>}
      </form>
    );
  }
}

export default LevelMinMax;
