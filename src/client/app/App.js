import React from 'react';
import Chip from 'material-ui/Chip';
import AccountCreator from './AccountCreator';
import Game from './Game';
import Bot from '../bot/Bot';

require('./tabbar.less');

let nextKey = 1;

class App extends React.Component {
  constructor(props) {
    super(props);
    this.tabWatchers = new Map();
    this.state = {
      creatorOpen: false,
      selectedTab: 0,
      tabs: {
        0: { key: 0, name: 'N/A', lvl: "", win: null }
      },
      cwin: null
    };
  }

  componentDidMount() {
    if (window.dofucksAuth && window.dofucksAuth.onCallback) {
      this.unsubscribeAuth = window.dofucksAuth.onCallback(({ code }) => {
        const activeWin = this.state.cwin;
        if (!activeWin || !code) return;

        const callbackUrl = `dofustouch://authorized?code=${encodeURIComponent(code)}`;

        if (typeof activeWin.handleOpenURL === 'function') {
          activeWin.handleOpenURL(callbackUrl);
        }

        activeWin.postMessage(callbackUrl, '*');
      });
    }
  }

  componentWillUnmount() {
    for (const stop of this.tabWatchers.values()) stop();
    this.tabWatchers.clear();
    if (this.unsubscribeAuth) {
      this.unsubscribeAuth();
    }
  }

  updateTab(key, changes) {
    this.setState(({ tabs }) => {
      if (!tabs[key]) return null;
      return { tabs: { ...tabs, [key]: { ...tabs[key], ...changes } } };
    });
  }

  handleAddTab() {
    const key = nextKey++;
    const tab = { key, name: "N/A", lvl: "", win: null };
    this.setState(({ tabs }) => ({ tabs: { ...tabs, [key]: tab } }));
  }

  handleDeleteTab(key) {
    const tab = this.state.tabs[key];
    if (!tab || Object.keys(this.state.tabs).length <= 1) return;
    if (!confirm('¿Cerrar esta pestaña?')) return;
    const tabs = { ...this.state.tabs };
    this.tabWatchers.get(String(key))?.();
    this.tabWatchers.delete(String(key));
    delete tabs[key];
    const active = tabs[this.state.selectedTab] || tabs[Object.keys(tabs)[0]];
    this.setState({ tabs, selectedTab: active.key, cwin: active.win });
  }

  handleCreateDocument(key, doc) {
    const tab = this.state.tabs[key];
    if (!tab || !doc) return;
    doc.key = tab.key;
    this.setState(({ tabs, selectedTab }) => ({
      tabs: { ...tabs, [key]: { ...tabs[key], win: doc } },
      ...(selectedTab === tab.key ? { cwin: doc } : {})
    }));

    this.watchTab(key, doc);
  }

  watchTab(key, doc) {
    const id = String(key);
    this.tabWatchers.get(id)?.();
    let timer, events, stopped = false;
    const selected = ({infos}) => {
      if (!stopped && infos?.name) this.updateTab(key, {name: infos.name, lvl: infos.level});
    };
    const leveled = ({newLevel}) => {
      if (!stopped) this.updateTab(key, {lvl: newLevel});
    };
    const reset = () => {
      if (!stopped) this.updateTab(key, {name: 'N/A', lvl: ''});
    };
    const listeners = [
      ['CharacterSelectedSuccessMessage', selected],
      ['CharacterLevelUpMessage', leveled],
      ['CharactersListMessage', reset]
    ];
    this.tabWatchers.set(id, () => {
      stopped = true;
      clearTimeout(timer);
      for (const [name, handler] of listeners) events?.removeListener?.(name, handler);
    });
    const bind = () => {
      if (stopped) return;
      events = doc.dofus?.connectionManager;
      if (!events?.on) {
        timer = setTimeout(bind, 500);
        return;
      }
      for (const [name, handler] of listeners) events.on(name, handler);
      selected({infos: doc.gui?.playerData?.characters?.mainCharacter?.informations});
    };
    timer = setTimeout(bind, 0);
  }

  renderChip(k) {
    const active = !this.state.creatorOpen && k == this.state.selectedTab;
    let color = active ? '#244941' : '#1c2939';
    return (
      <Chip
        className={active ? "chip active" : "chip"}
        backgroundColor={color}
        key={k}
        onTouchTap={() => {
          const t = this.state.tabs[k];
          if (t) {
            this.setState({
              creatorOpen: false,
              selectedTab: t.key,
              cwin: t.win
            });
          }
        }}
        onRequestDelete={() => {
          if (Object.keys(this.state.tabs).length == 1) {
            alert("Debes mantener una pestaña abierta.");
            return;
          }
          this.handleDeleteTab(k);
        }}
      >
        {this.state.tabs[k].name === 'N/A' ? 'Personaje' : this.state.tabs[k].name}
      </Chip>
    );
  }

  render() {
    let button = null;
    if (Object.keys(this.state.tabs).length < 8) {
      button = (
        <Chip
          key="+"
          className="chip add"
          onTouchTap={this.handleAddTab.bind(this)}
        >
          +
        </Chip>
      );
    }
    return (
      <div>
        <div className="tabwrapper"><span className="brand">DOFUCKS</span>
          {Object.keys(this.state.tabs).map(this.renderChip.bind(this), this)}
          {button}
          <button type="button" className="creator-tab" aria-pressed={this.state.creatorOpen}
            onClick={() => this.setState(({creatorOpen}) => ({creatorOpen: !creatorOpen}))}>
            Account Creator
          </button>
        </div>
        <AccountCreator visible={this.state.creatorOpen} />
        <div className="game" style={{display: this.state.creatorOpen ? 'none' : 'block'}}>
          {Object.keys(this.state.tabs).map((k) => (
            <div
              key={"div_" + k}
              style={{ display: k == this.state.selectedTab ? "block" : "none" }}
            >
              <Game
                key={"Game_" + k}
                tabKey={k}
                onDocumentCreated={this.handleCreateDocument.bind(this)}
              />
              <Bot
                key={"Bot_" + k}
                tabKey={k}
                active={!this.state.creatorOpen && k == this.state.selectedTab}
                win={this.state.tabs[k].win}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }
}

export default App;
