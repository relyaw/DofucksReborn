const {app, Menu, dialog} = require('electron')
const appVersion = require('../../package.json').version;

const template = [
  {
    label: 'Edit',
    submenu: [
      {role: 'undo'},
      {role: 'redo'},
      {type: 'separator'},
      {role: 'cut'},
      {role: 'copy'},
      {role: 'paste'},
      {role: 'pasteandmatchstyle'},
      {role: 'delete'},
      {role: 'selectall'}
    ]
  },
  {
    label: 'View',
    submenu: [
      {role: 'reload'},
      {role: 'forcereload'},
      {role: 'toggledevtools'},
      {type: 'separator'},
      {role: 'resetzoom'},
      {role: 'zoomin'},
      {role: 'zoomout'},
      {type: 'separator'},
      {role: 'togglefullscreen'}
    ]
  },
  {
    role: 'window',
    submenu: [
      {role: 'minimize'},
      {role: 'close'}
    ]
  },
  {
    role: 'help',
    submenu: [
      {label: 'Dofucks v'+appVersion, enabled: false},
      {
        label: 'dofucks.com',
        click () { require('electron').shell.openExternal('http://dofucks.com') }
      }
    ]
  }
]

if (process.platform === 'darwin') {
  template.unshift({
    label: app.getName(),
    submenu: [
      {label: 'Dofucks v'+appVersion, enabled: false},
      {type: 'separator'},
      {role: 'services', submenu: []},
      {type: 'separator'},
      {role: 'hide'},
      {role: 'hideothers'},
      {role: 'unhide'},
      {type: 'separator'},
      {role: 'quit'}
    ]
  })

  // Edit menu
  template[1].submenu.push(
    {type: 'separator'},
    {
      label: 'Speech',
      submenu: [
        {role: 'startspeaking'},
        {role: 'stopspeaking'}
      ]
    }
  )

  // Window menu
  template[3].submenu = [
    {role: 'close'},
    {role: 'minimize'},
    {role: 'zoom'},
    {type: 'separator'},
    {role: 'front'}
  ]
}

let restarting = false;
async function restart() {
  if (restarting) return;
  restarting = true;
  try {
    const {response} = await dialog.showMessageBox({
      type:'question', title:'Reiniciar Dofucks',
      message:'¿Cerrar las pestañas y volver a comprobar los archivos?',
      detail:'Se perderán los cambios sin guardar. Se abrirá Dofucks de nuevo. Si el juego pide otra versión del cliente, actualiza la aplicación oficial desde la tienda del móvil.',
      buttons:['Reiniciar','Cancelar'], defaultId:1, cancelId:1
    });
    if (response !== 0) { restarting = false; return; }
    // Do not forward startup URLs or other single-use arguments.
    app.relaunch({args:app.isPackaged ? [] : [app.getAppPath()]});
    app.quit();
  } catch {
    restarting = false;
    dialog.showErrorBox('Dofucks','No se pudo reiniciar. Cierra la aplicación y vuelve a abrirla.');
  }
}

template.splice(process.platform === 'darwin' ? 1 : 0,0,{
  label:'Dofucks',
  submenu:[{label:'Comprobar archivos y reiniciar…',accelerator:'CmdOrCtrl+Shift+F5',click:restart}]
});
const menu = Menu.buildFromTemplate(template)
Menu.setApplicationMenu(menu)
