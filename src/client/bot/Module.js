import React from 'react';

// A single readiness check serves every panel, including tabs still loading.
const waiting = new Set();
let timer = null;

function initializePanels() {
  timer = null;
  for (const panel of waiting) {
    const win = panel.props.win;
    if (!win?.Dofucks?.Fighter || !win.dofus?.connectionManager) continue;
    waiting.delete(panel);
    try {
      panel.profileData = {};
      panel.connection = win.dofus.connectionManager;
      panel.ready();
      panel.selectedHandler = event => panel.CharacterSelectedSuccessMessage(event);
      panel.leaveHandler = () => panel.clearProfile();
      panel.connection.on('CharacterSelectedSuccessMessage', panel.selectedHandler);
      panel.connection.on('CharactersListMessage', panel.leaveHandler);
      // The game may have emitted the selection event before this component mounted.
      const infos = win.Dofucks.profileInfo;
      if (infos && panel.characterId == null) panel.selectedHandler({infos});
    } catch (error) { console.error('[Panel]', panel.tag, error); }
  }
  if (waiting.size && timer === null) timer = setTimeout(initializePanels, 100);
}

function copy(value) {
  return value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
}

class Module extends React.Component {
  constructor(props) {
    super(props);
    this.tag = '';
    this.state = {_:{}};
    this.profileVersion = 0;
  }

  ready() {}
  onLoaded(value) { return value; }

  captureDefaults() {
    if (!this.defaults) this.defaults = copy(this.state._ || {});
  }

  componentDidMount() {
    this.captureDefaults();
    waiting.add(this);
    if (timer === null) timer = setTimeout(initializePanels, 0);
  }

  componentWillUnmount() {
    this.disposed = true;
    this.profileVersion++;
    waiting.delete(this);
    if (!waiting.size) { clearTimeout(timer); timer = null; }
    if (this.selectedHandler) this.connection?.removeListener?.('CharacterSelectedSuccessMessage', this.selectedHandler);
    if (this.leaveHandler) this.connection?.removeListener?.('CharactersListMessage', this.leaveHandler);
  }

  clearProfile() {
    if (this.disposed) return;
    this.captureDefaults();
    this.profileVersion++;
    this.characterName = this.characterId = null;
    this.profileData = {};
    if (this.tag) this.onLoad({});
  }

  CharacterSelectedSuccessMessage(event) {
    const info = event?.infos;
    if (this.disposed || !this.tag || info?.id == null || !info.name) return;
    this.captureDefaults();
    this.profileVersion++;
    this.characterName = info.name;
    this.characterId = info.id;
    this.profileData = this.loadProfile(this.profileKey()) || {};
    this.onLoad(this.profileData);
  }

  profileKey() {
    return 'dfks_' + this.characterName + '_' + this.characterId;
  }

  loadProfile(key) {
    try {
      const raw = this.props.win.localStorage?.getItem(key);
      const profile = raw == null ? {} : JSON.parse(raw);
      if (profile && typeof profile === 'object' && !Array.isArray(profile)) return profile;
    } catch (error) { console.warn('[Perfil] No se pudo leer el perfil.', error); }
    // Never overwrite an unreadable profile with defaults.
    return null;
  }

  onLoad(data) {
    if (!this.tag) return;
    this.captureDefaults();
    const initial = copy(this.defaults[this.tag]);
    let value = data?.[this.tag];
    if (value == null) value = copy(initial);
    else if (typeof initial === 'boolean') value = value === true;
    else if (Array.isArray(initial) && !Array.isArray(value)) value = [];
    else if (initial && typeof initial === 'object' && !Array.isArray(initial)) {
      value = typeof value === 'object' && !Array.isArray(value) ? {...initial, ...value} : initial;
    }
    const next = this.onLoaded(value, initial);
    this.setState(this.getSavableObject(next));
  }

  save() {
    if (this.disposed || !this.tag || !this.characterName || this.characterId == null) return;
    const service = this.props.win?.Dofucks;
    if (service && 'profileId' in service && service.profileId !== String(this.characterId)) return;
    const key = this.profileKey();
    const profile = this.loadProfile(key);
    if (!profile) return;
    profile[this.tag] = this.state._[this.tag];
    try {
      this.props.win.localStorage.setItem(key, JSON.stringify(profile));
      this.profileData = profile;
    } catch (error) { console.warn('[Perfil] No se pudieron guardar los cambios.', error); }
  }

  setOptionValue(option, value) {
    const version = this.profileVersion;
    this.setState(prev => this.getSavableObject({...prev._[this.tag], [option]:value}), () => {
      if (this.profileVersion === version) this.save();
    });
  }

  setValue(value) {
    const version = this.profileVersion;
    this.setState(this.getSavableObject(value), () => {
      if (this.profileVersion === version) this.save();
    });
  }

  getSavableObject(value) {
    return {_: {[this.tag]: value}};
  }
}

export default Module;
