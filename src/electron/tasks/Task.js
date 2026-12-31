const {app} = require('electron');

class Task {
	constructor(win) {
		this.win = win;
		this.path = app.getPath('userData');
	}

	inform(text, pct) {
		if (this.win.isDestroyed()) return;
		this.win.webContents.send('loadingData', {
			"text": text,
			"pct": pct
		});
	}
}

module.exports = Task;