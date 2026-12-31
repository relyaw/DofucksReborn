import React from 'react';
import MuiThemeProvider from "material-ui/styles/MuiThemeProvider";

import Dofucks from './widgets/Dofucks';
import Fighter from './widgets/Fighter';
import BankPanel from './widgets/Bank';
// import QuestPanel from './widgets/Quests';
import Seller from './widgets/Seller';
import MagusPanel from './widgets/MagusPanel';
import Harvester from './widgets/Harvester';
import XPer from './widgets/XPer';
import Notifications from './widgets/Notifications';
import Characteristics from './widgets/Characteristics';
import SessionStats from './widgets/SessionStats';
import GeneralOptions from './widgets/GeneralOptions';
import Sitter from './widgets/Sitter';
import Deleter from './widgets/Deleter';

import Utils from './util/Utils';
import Mover from './util/Mover';
import Path from './util/Path';
import Queue from './util/Queue';
import KeyGrabber from './util/KeyGrabber';
import DofucksFighter from './util/Fighter';
import DofucksSeller from './util/Seller';
import ItemDeleter from './util/ItemDeleter';
import Farmer from './util/Farmer';
import DofucksSitter from './util/Sitter';
import Follower from './util/Follower';
import CharacteristicsUpgrader from './util/CharacteristicsUpgrader';
import FpsManipulator from './util/FpsManipulator';



import LevelAndXpDisplayer from './modules/LevelAndXpDisplayer';
import getMuiTheme from 'material-ui/styles/getMuiTheme';
import dark from 'material-ui/styles/baseThemes/darkBaseTheme';

const theme = getMuiTheme(dark, {
  fontFamily: '"Segoe UI", sans-serif',
  palette: {
    canvasColor:'#192533', textColor:'#e3eaf2', secondaryTextColor:'#a5b6ca',
    primary1Color:'#57dfc0', primary2Color:'#39bea6', primary3Color:'#43546a',
    accent1Color:'#94b9ff', accent2Color:'#b1bfd1', accent3Color:'#425269',
    alternateTextColor:'#0c171d', borderColor:'#37465a', disabledColor:'#8698ac'
  },
  raisedButton:{primaryColor:'#20413f',secondaryColor:'#253c59',primaryTextColor:'#83efd7',secondaryTextColor:'#b6d4ff',fontSize:12},
  listItem:{leftIconColor:'#a3b9cd',rightIconColor:'#b2c5da'}
});

class Bot extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
    }
  }

  componentDidMount() {
    this.updateVisibility = () => this.frames?.setBackground(!this.props.active || document.hidden);
    document.addEventListener('visibilitychange', this.updateVisibility);
    this.checkReady();
  }

  shouldComponentUpdate(next) {
    return this.props.win !== next.win || this.props.active !== next.active;
  }

  componentDidUpdate(prev) {
    if (!prev.win && this.props.win) this.checkReady();
    this.updateVisibility();
  }

  checkReady() {
    const win = this.props.win;
    if (!win || this.frames) return;
    if (win.document.readyState !== 'complete' || !win.dofus?.connectionManager || !win.gui) {
      this.readyTimer = setTimeout(() => this.checkReady(), 100);
      return;
    }
    this.frames = new FpsManipulator(win);
    this.services = win.Dofucks = {weightLimitPercentage:0, isLocked:false, FpsManipulator:this.frames, profileId:null, profileInfo:null};
    this.updateVisibility();
    this.ready();
    this.stats.connect(win);
    const infos = win.gui?.playerData?.characters?.mainCharacter?.informations;
    if (infos?.id != null && infos.name) this.selectProfile({infos});
  }

  componentWillUnmount() {
    clearTimeout(this.readyTimer);
    document.removeEventListener('visibilitychange', this.updateVisibility);
    this.connection?.removeListener?.('CharacterSelectedSuccessMessage', this.selectProfile);
    this.connection?.removeListener?.('CharactersListMessage', this.leaveProfile);
    this.resetProfile();
    this.frames?.stop();
    const services = this.services;
    services?.Fighter?.detachHeroTurns();
    services?.Queue?.stop();
    clearInterval(services?.Utils?.AntiAfk?.intervalId);
    clearInterval(services?.Sitter?.activeInterval);
    clearTimeout(services?.Sitter?.activeTimeout);
  }

  resetProfile() {
    const s = this.services;
    if (!s) return;
    s.profileId = null;
    s.profileInfo = null;
    s.Farmer?.reset();
    s.Deleter?.cancel();
    s.Seller?.stop();
    s.Utils?.ItemUser?.cancel();
    s.Sitter?.cancel();
    s.Path?.setPath([]);
    if (s.Deleter) s.Deleter.wantToDelete = [];
    if (s.Seller) s.Seller.wantToSell = [];
    if (s.Fighter) {
      s.Fighter.enabled = false;
      s.Fighter.cancelPending();
      s.Fighter.spellsToUse = [];
      s.Fighter.setHeroProfiles({});
      s.Fighter.resetTurret();
      s.Fighter.spellsUsable = {};
    }
    if (s.Follower) {
      s.Follower.enabled = false;
      s.Follower.stopFollowing();
      s.Follower.destX = s.Follower.destY = null;
    }
    if (s.CharacteristicsUpgrader) s.CharacteristicsUpgrader.toUpgrade = null;
    s.isLocked = false;
    s.weightLimitPercentage = 0;
  }

  ready() {
    const win = this.props.win;
    // Clear the previous character's jobs before any panel reads the new profile.
    this.connection = win.dofus.connectionManager;
    this.leaveProfile = () => this.resetProfile();
    this.selectProfile = event => {
      const info = event?.infos;
      this.resetProfile();
      if (info?.id == null || !info.name) return;
      this.services.profileId = String(info.id);
      this.services.profileInfo = {id:info.id, name:info.name, level:info.level};
      this.frames.start();
    };
    this.connection.on('CharacterSelectedSuccessMessage', this.selectProfile);
    this.connection.on('CharactersListMessage', this.leaveProfile);
    new KeyGrabber(this.props.win);
    //this.props.win.Dofucks.Analytics = new Analytics(this.props.win);
    this.props.win.Dofucks.Utils = new Utils(this.props.win);
    this.props.win.Dofucks.Mover = new Mover(this.props.win);
    this.props.win.Dofucks.Path = new Path(this.props.win);
    this.props.win.Dofucks.Fighter = new DofucksFighter(this.props.win);
    this.props.win.Dofucks.Seller = new DofucksSeller(this.props.win);
    this.props.win.Dofucks.Deleter = new ItemDeleter(this.props.win);
    this.props.win.Dofucks.Queue = new Queue(this.props.win);
    this.props.win.Dofucks.Farmer = new Farmer(this.props.win);
    this.props.win.Dofucks.Sitter = new DofucksSitter(this.props.win);
    this.props.win.Dofucks.Follower = new Follower(this.props.win);
    this.props.win.Dofucks.CharacteristicsUpgrader = new CharacteristicsUpgrader(this.props.win);
  }

  render() {
    return (
      <MuiThemeProvider muiTheme={theme}>
        <div className="dofucks">
          <LevelAndXpDisplayer win={this.props.win} />
          <SessionStats ref={stats=>{this.stats=stats;}} active={this.props.active} />
          <GeneralOptions win={this.props.win} />
          <Dofucks win={this.props.win} />
          {/* <QuestPanel win={this.props.win} /> */}
          <Fighter win={this.props.win} />
          <Harvester win={this.props.win} />
          <MagusPanel win={this.props.win} />
          <XPer win={this.props.win} />
          <BankPanel win={this.props.win} />
          <Seller win={this.props.win} />
          <Deleter win={this.props.win} />
          <Sitter win={this.props.win} />
          <Characteristics win={this.props.win} />
          <Notifications win={this.props.win} />
        </div>
      </MuiThemeProvider>
    )
  }
}

export default Bot;

