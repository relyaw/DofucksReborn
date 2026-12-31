import React from 'react';

import Module from '../../Module';
import Item from './ItemSearcher/Item';
import TextField from 'material-ui/TextField';
import AutoComplete from 'material-ui/AutoComplete';
import { Grid, Row, Cell } from 'react-inline-grid';

import axios from 'axios';

class ItemSearcher extends Module {
  constructor(props) {
    super(props)
    this.tag = this.props.tag;
    this.state._[this.tag] = [];
    this.state.searchText = '';
    this.state.items = [];
  }

  onLoaded(data) {
    const rows = Array.isArray(data) ? data.filter(item => item && item.value != null) : [];
    this.props.setItems(rows.map(item=>item.value));
    this.setState({searchText: '', items: []});
    return rows;
  }

  fetchItems() {
    const version = this.profileVersion;
    const query = this.state.searchText;
    if (this.state.searchText.length < 3) return;
    axios.get('http://dofucks.com:8000/search/items', {
      params: {
        q: this.state.searchText,
        l: this.props.win.Config.language
      }
    })
    .then(r => {
      if (this.disposed || version !== this.profileVersion || this.state.searchText !== query) return;
      var items = [];
      r.data.forEach((e, i) => {
        items.push({text: e.nameId, value: e.id, iconId: e.iconId});
      })
      this.setState({items: items});
    });
  }

  handleUpdateInput(searchText) {
    this.setState({
      searchText: searchText,
    }, () => {
      this.fetchItems();
    });
  }

  handleNewRequest(item) {
    if (!item || typeof item !== 'object' || item.value == null || !this.state.items.includes(item)) return;
    var oldItems = this.state._[this.tag].slice();
    var found = false;
    oldItems.forEach(e => {
      if (item.value == e.value) found = true;
    })
    if (!found) {
      oldItems.push(item);
      this.saveData(oldItems);
    }
    this.setState({
      searchText: '',
      items: []
    });
  }

  onItemClick(itemId) {
    var items = this.state._[this.tag];
    var newItems = items.filter(e => e.value != itemId);
    this.saveData(newItems);
  }

  saveData(newItems) {
    const services = this.props.win?.Dofucks;
    if (this.disposed || this.characterId == null || (services && 'profileId' in services && services.profileId !== String(this.characterId))) return;
    var items = newItems.map(e => e.value)
    this.setValue(newItems);
    this.props.setItems(items);
  }

  render() {
    return (
      <div>
        <AutoComplete
          hintText="Escribe el nombre de un objeto"
          searchText={this.state.searchText}
          onUpdateInput={this.handleUpdateInput.bind(this)}
          onNewRequest={this.handleNewRequest.bind(this)}
          dataSource={this.state.items}
          filter={(searchText, key) => (key.toLowerCase().indexOf(searchText.toLowerCase()) !== -1)}
          openOnFocus={true}
          fullWidth={true}
        />
        <Grid>
          <Row is="nospace">
            {
              this.state._[this.tag].map((e, i) => {
                return (
                  <Item key={i} id={e.value} iconId={e.iconId} onItemClick={this.onItemClick.bind(this)}/>
                )
              })
            }
          </Row>
        </Grid>
    </div>
    );
  }
}

export default ItemSearcher;
