import React from 'react';
require('./accountCreator.less');

const emptyProfile = {firstname: '', lastname: '', birthday: ''};
function exampleProfile() {
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const birthday = new Date(Date.UTC(1970 + Math.floor(Math.random()*35),
    Math.floor(Math.random()*12), 1 + Math.floor(Math.random()*28)));
  return {
    firstname: pick(['Alba','Diego','Elena','Gabriel','Inés','Lucas','Sofía','Mateo','Marina','Andrés']),
    lastname: pick(['Ríos','Pérez','Moreno','Soto','Vega','Navarro','Molina','Díaz','Silva','Torres']) + ' ' +
      pick(['Gil','López','García','Santos','Ruiz','Luna','Reyes','León','Cruz','Ramos']),
    birthday: birthday.toISOString().slice(0,10)
  };
}

const initial = () => ({ ...emptyProfile, password: '', reveal: false, opening: false, error: false });

function generatePassword() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let value;
  do {
    value = Array.from(window.crypto.getRandomValues(new Uint8Array(20)),
      byte => alphabet[byte & 63]).join('');
  } while (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/\d/.test(value));
  return value;
}

export default class AccountCreator extends React.Component {
  constructor(props) {
    super(props);
    this.state = initial();
  }

  async openRegistration() {
    const restart = 'Cierra Dofucks por completo y vuelve a abrirlo para activar el registro actualizado.';
    if (!window.dofucksAuth || typeof window.dofucksAuth.openRegistration !== 'function') {
      this.setState({error: restart});
      return;
    }
    this.setState({opening: true, error: false});
    try {
      const blank = !this.state.firstname.trim() && !this.state.lastname.trim() && !this.state.birthday;
      const { firstname, lastname, birthday } = blank ? exampleProfile() : this.state;
      if (blank) this.setState({firstname, lastname, birthday});
      const result = await window.dofucksAuth.openRegistration({firstname: firstname.trim(), lastname: lastname.trim(), birthday});
      this.setState({opening: false, error: (result && result.error) || false});
    } catch (error) {
      this.setState({opening: false, error: /No handler registered/i.test(String(error))
        ? restart : 'No se pudo abrir la ventana de registro. Reinicia Dofucks e inténtalo de nuevo.'});
    }
  }

  render() {
    const {password, reveal, opening, error} = this.state;
    if (!this.props.visible) return null;
    return (
      <main className="account-creator">
        <section>
          <header><strong>ANKAMA</strong><span>DOFUS Touch</span></header>
          <h1>Crear cuenta de Ankama</h1>
          <p>Si dejas los tres campos vacíos, «Crear cuenta» generará datos aleatorios y los rellenará en Ankama. También puedes escribirlos o generarlos aquí antes de abrir el formulario.</p>
          <div className="ac-profile">
            {[['firstname','Nombre'],['lastname','Apellidos'],['birthday','Fecha de nacimiento']].map(([key,label]) =>
              <label key={key}>{label}
                <input type={key === 'birthday' ? 'date' : 'text'} autoComplete="off" maxLength={100}
                  value={this.state[key]} onChange={e => this.setState({[key]: e.target.value})}/>
              </label>)}
          </div>
          <p>Antes de enviar, comprueba que los datos sean correctos y completa el correo y la contraseña en Ankama.</p>
          <div className="ac-row">
          <button className="primary" disabled={opening} onClick={() => this.openRegistration()}>
            {opening ? 'Registro abierto…' : 'Crear cuenta'}
          </button>
          <button disabled={opening} onClick={() => this.setState(exampleProfile())}>Generar datos aleatorios</button>
          <button disabled={opening} onClick={() => this.setState(emptyProfile)}>Borrar datos</button>
          </div>
          {error && <p role="alert">{error}</p>}
          <hr/>
          <h2>Generador de contraseñas opcional</h2>
          <p>Si quieres usar una contraseña generada, cópiala y guárdala antes de abrir el registro.</p>
          <label htmlFor="ac-password">Contraseña sugerida</label>
          <div className="ac-row">
            <input id="ac-password" type={reveal ? 'text' : 'password'} autoComplete="off"
              placeholder="Escribe o genera una contraseña" value={password}
              onChange={e => this.setState({password: e.target.value})}/>
            <button disabled={!password} onClick={() => this.setState({reveal: !reveal})}>{reveal ? 'Ocultar' : 'Mostrar'}</button>
            <button onClick={() => this.setState({password: generatePassword(), reveal: false})}>Generar</button>
          </div>
          <button disabled={!password} onClick={() => this.setState({password: "", reveal: false})}>Limpiar contraseña</button>
        </section>
      </main>
    );
  }
}
