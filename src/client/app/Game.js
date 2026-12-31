import React from 'react';
import ReactDOM from 'react-dom';

import {iframe} from './iframe';

class Game extends React.Component {
  componentDidMount() {
    const doc = ReactDOM.findDOMNode(this).contentWindow;
    this.props.onDocumentCreated(this.props.tabKey, doc);
  }

  render() {
    const gamePage = new URL('./game.html', window.location.href);
    gamePage.searchParams.set('appVersion', '3.14.5');
    const gameBuild = new URLSearchParams(window.location.search).get('gameBuild');
    if (gameBuild) {
      gamePage.searchParams.set('gameBuild', gameBuild);
    }
    return <iframe src={gamePage.href} style={iframe}/>;
  }
}

export default Game;
