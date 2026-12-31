import React from 'react';

import FlatButton from 'material-ui/FlatButton';
import ActionDelete from 'material-ui/svg-icons/action/delete';

class DeleteNow extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      isDeleting: false
    };
  }

  componentWillUnmount() {
    this.disposed = true;
  }

  deleteNow() {
    if (this.state.isDeleting || !this.props.win?.Dofucks?.Deleter) return;
    this.setState({isDeleting: true});
    this.props.win.Dofucks.Deleter.deleteThen(null, () => {
      if (!this.disposed) this.setState({isDeleting: false});
    })
  }

  render() {
    return (
      <FlatButton
        label="Eliminar ahora"
        primary={true}
        icon={<ActionDelete />}
        onClick={this.deleteNow.bind(this)}
        disabled={this.state.isDeleting}
        fullWidth={true}
      />
    );
  }
}

export default DeleteNow;
