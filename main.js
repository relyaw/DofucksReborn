const { app, BrowserWindow, autoUpdater, dialog, powerSaveBlocker, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { createAuthWindow } = require('./src/electron/windows/AuthWindow');
const beautify = require('js-beautify');


if (app.isPackaged && require('./src/electron/sqrlwin')(app)) return;

app.commandLine.appendSwitch('disable-renderer-backgrounding');
powerSaveBlocker.start('prevent-app-suspension');

// ============================================================================
// REGISTRO DEL PROTOCOLO DOFUSTOUCH:// EN WINDOWS
// ============================================================================

if (process.defaultApp) {
	if (process.argv.length >= 2) {
		app.setAsDefaultProtocolClient('dofustouch', process.execPath, [path.resolve(process.argv[1])]);
	}
} else {
	app.setAsDefaultProtocolClient('dofustouch');
}

let activeAuthFinish = null;
let mainWindow = null;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
	app.quit();
	return;
}

app.on('second-instance', (_event, commandLine) => {
	let callbackUrl = null;
	for (const arg of commandLine) {
		if (typeof arg === 'string') {
			const match = arg.match(/dofustouch:\/\/[^\s"']+/);
			if (match) {
				callbackUrl = match[0];
				break;
			}
		}
	}

	if (callbackUrl) {
		console.log('[AUTH] Callback recibido en second-instance:', callbackUrl);

		if (typeof activeAuthFinish === 'function') {
			activeAuthFinish(callbackUrl);
		}

		for (const w of BrowserWindow.getAllWindows()) {
			if (w !== mainWindow && !w.isDestroyed()) {
				w.close();
			}
		}

		if (mainWindow && !mainWindow.isDestroyed()) {
			const injectCode = `
				(function() {
					const frames = document.querySelectorAll('iframe');
					for (const f of frames) {
						try {
							const win = f.contentWindow;
							if (win && typeof win.handleOpenURL === 'function') {
								win.handleOpenURL(${JSON.stringify(callbackUrl)});
							}
							if (win) {
								win.postMessage(${JSON.stringify(callbackUrl)}, '*');
							}
						} catch (e) {}
					}
				})();
			`;
			mainWindow.webContents.executeJavaScript(injectCode).catch(() => { });

			if (mainWindow.isMinimized()) mainWindow.restore();
			mainWindow.focus();
		}
	}
});

const appVersion = require('./package.json').version;
const os = require('os').platform();

var ManifestGetter = require('./src/electron/tasks/ManifestGetter');
var DownloadAssets = require('./src/electron/tasks/DownloadAssets');
var CheckAssets = require('./src/electron/tasks/CheckAssets');
var AssetMapGetter = require('./src/electron/tasks/AssetMapGetter');

if (app.isPackaged) {
	var updateFeed = os === 'darwin'
		? 'http://dofucks.com'
		: 'http://dofucks.com';

	autoUpdater.setFeedURL({ url: updateFeed + '?v=' + appVersion });
	autoUpdater.on('update-available', () => {
		console.log('update available');
	});
	autoUpdater.on('update-not-available', () => { });
	autoUpdater.on('update-downloaded', (event, releaseNotes, releaseName) => {
		const dialogOpts = {
			type: 'info',
			buttons: ['Restart', 'Later'],
			title: 'Application Update',
			message: process.platform === 'win32' ? releaseNotes : releaseName,
			detail: 'A new version has been downloaded. Restart the application to apply the update.'
		};

		dialog.showMessageBox(dialogOpts).then(({ response }) => {
			if (response === 0) autoUpdater.quitAndInstall();
		});
	});
	autoUpdater.on('error', (message) => {
		console.error('There was a problem updating the application');
		console.error(message);
	});
	autoUpdater.checkForUpdates();
}

app.on('window-all-closed', function () {
	if (process.platform != 'darwin') {
		app.quit();
	}
});

// ============================================================================
// CABECERAS Y PARCHES DE JUEGO
// ============================================================================

function cleanGameRequestHeaders(url, headers) {
	const requestHeaders = { ...headers };
	try {
		const target = new URL(url);
		const omitReferer = target.protocol === 'https:' && target.hostname === 'https://ankama.com';
		const omitted = [
			'sec-ch-ua',
			'sec-ch-ua-mobile',
			'sec-ch-ua-platform',
			'sec-fetch-site',
			'sec-fetch-mode',
			'sec-fetch-dest'
		];
		for (const key of Object.keys(requestHeaders)) {
			if (omitted.includes(key.toLowerCase()) || (omitReferer && key.toLowerCase() === 'referer')) {
				delete requestHeaders[key];
			}
		}
	} catch { }
	return requestHeaders;
}

function patchGameScriptOnDisk() {
	try {
		const scriptPath = path.join(app.getPath('userData'), 'build', 'script.js');
		if (!fs.existsSync(scriptPath)) return;

		let content = fs.readFileSync(scriptPath, 'utf8');
		let modified = false;

		if (!content.includes('window.lindoAuth.open') || !content.includes('window._["appVersion"]')) {
			console.log('[PATCH] Formateando y aplicando parches base a script.js...');
			content = beautify.js(content, { break_chained_methods: true });

			const androidClientRegex =
				/(language:\s?window\.Config\s?\?[\s\S]{1,200}client:\s?)([^,\n]*)([\s\S]{1,200}appVersion:\s?)([^,\n]*)([\s\S]{1,200}buildVersion:\s?)([^,\n]*)/g;
			content = content.replace(
				androidClientRegex,
				'$1"android"$3window._["appVersion"]$5window._["buildVersion"]'
			);

			content = content.replace(
				/return t\.m = e, t\.c = i, t\.p = "", t\(0\)/g,
				'window.singletons = t;\nreturn t.m = e, t.c = i, t.p = "", t(0)'
			);

			const electronOpener =
				/function (\w+)\((\w+)\) \{\s*var (\w+) = window\.open\(\2, "_blank"\);[\s\S]+?(\w+)\(new Error\("Error WebAuth Electron impossible to open the page"\)\)\s*\n\s*\}/g;

			content = content.replace(electronOpener, (_match, name, url, _popup, callback) => {
				return `function ${name}(${url}) {
					if (!window.lindoAuth || typeof window.lindoAuth.open !== "function") {
						return ${callback}(new Error("Desktop authentication bridge is unavailable"));
					}
					return window.lindoAuth.open(${url}).then(function(result) {
						if (result && result.code) return ${callback}(null, result.code);
						return ${callback}(new Error(result && result.error || "Authentication cancelled"));
					}, function() {
						return ${callback}(new Error("Desktop authentication failed"));
					});
				}`;
			});
			modified = true;
		}

		// Regla #1 de regex.json: rutas locales de assets
		if (content.includes('cdvfile://localhost/persistent/data/assets')) {
			content = content.replace(/cdvfile:\/\/localhost\/persistent\/data\/assets/g, '../assets');
			modified = true;
			console.log('[PATCH] Rutas cdvfile -> ../assets aplicadas.');
		}

		// Regla #14 de regex.json: evita bloqueo si falta traducción en getText
		const getTextRegex = /(getText\s?=(?:[^;}]|\n)*?var\s\w{1,2}\s?=\s?)((\w{1,2})\[\w{1,2}\])/g;
		const updatedGetText = content.replace(getTextRegex, "$1$3 ? $2 : 'CHANGE GAME LANGUAGE'");
		if (updatedGetText !== content) {
			content = updatedGetText;
			modified = true;
			console.log('[PATCH] Fallback de idioma getText aplicado.');
		}

		if (modified) {
			fs.writeFileSync(scriptPath, content, 'utf8');
			console.log('[PATCH] script.js actualizado con éxito.');
		}
	} catch (err) {
		console.error('[PATCH] Error aplicando parches a script.js:', err);
	}
}





// ============================================================================
// VALIDACIÓN Y VENTANA OAUTH DE ANKAMA
// ============================================================================

const ALLOWED_REDIRECT_URIS = [
	'dofustouch://authorized',
	'https://ankama-games.com'
];

function isWebAuthUrl(value) {
	if (typeof value !== 'string') return false;
	try {
		const url = new URL(value);
		const redirectUri = url.searchParams.get('redirect_uri') || '';
		const validRedirect =
			redirectUri === 'dofustouch://authorized' ||
			(redirectUri.startsWith('https://') &&
				new URL(redirectUri).hostname.endsWith('.ankama-games.com') &&
				new URL(redirectUri).pathname === '/authorized');

		return (
			url.hostname === 'auth.ankama.com' &&
			!url.username &&
			!url.password &&
			/^\/(?:login\/[a-z-]+|register-direct\/ankama)$/.test(url.pathname) &&
			url.searchParams.getAll('client_id').length === 1 &&
			url.searchParams.get('client_id') === '18' &&
			url.searchParams.getAll('redirect_uri').length === 1 &&
			validRedirect
		);
	} catch {
		return false;
	}
}
function readWebAuthCallback(value) {
	try {
		const url = new URL(value);
		const isCustomScheme =
			url.protocol === 'dofustouch:' &&
			url.hostname === 'authorized' &&
			(url.pathname === '' || url.pathname === '/');
		const isProxyHttps =
			url.protocol === 'https:' &&
			url.hostname.endsWith('.ankama-games.com') &&
			url.pathname === '/authorized';

		if ((!isCustomScheme && !isProxyHttps) || url.username || url.password || url.port || url.hash) {
			return { error: 'Invalid authentication callback' };
		}

		const codes = url.searchParams.getAll('code');
		const errors = url.searchParams.getAll('error');
		if (codes.length === 1 && errors.length === 0 && codes[0] && codes[0].length <= 8192) {
			return { code: codes[0], callbackUrl: value };
		}
		if (errors.length === 1 && codes.length === 0 && errors[0]) {
			return { error: errors[0].slice(0, 200) };
		}
	} catch { }
	return { error: 'Invalid authentication callback' };
}

function recordAuthNetwork(authWindow, attempt, mode) {
	const file = path.join(app.getPath('userData'), 'ankama-network-status.jsonl');
	const webRequest = authWindow.webContents.session.webRequest;
	const filter = { urls: ['https://*/*'] };
	let writeFailed = false;

	const write = (event, fields = {}) => {
		if (writeFailed) return;
		try {
			fs.appendFileSync(
				file,
				JSON.stringify({
					at: new Date().toISOString(),
					attempt,
					mode,
					event,
					...fields
				}) + '\n',
				'utf8'
			);
		} catch {
			writeFailed = true;
			console.warn('No se pudo guardar el registro de estados de Ankama.');
		}
	};

	const recordStatus = (event, { id, resourceType, statusCode }) => {
		write(event, { requestId: id, resourceType, status: statusCode });
	};

	write('window-opened');
	webRequest.onBeforeRedirect(filter, (details) => recordStatus('redirect', details));
	webRequest.onCompleted(filter, (details) => recordStatus('response', details));
	webRequest.onErrorOccurred(filter, ({ id, resourceType, error }) => {
		const reason = /^net::ERR_[A-Z0-9_]+$/.test(error) ? error : 'network-error';
		write('request-failed', { requestId: id, resourceType, reason });
	});

	authWindow.once('closed', () => {
		write('window-closed');
		webRequest.onBeforeRedirect(null);
		webRequest.onCompleted(null);
		webRequest.onErrorOccurred(null);
	});

	return write;
}

function openWebAuthWindow(parent, url) {
	if (!isWebAuthUrl(url)) {
		return Promise.resolve({ error: 'Invalid authentication URL' });
	}

	return new Promise((resolve) => {
		const attempt = randomUUID();
		const popup = createAuthWindow(parent, attempt);
		popup.webContents.setUserAgent(
			'Mozilla/5.0 (Linux; Android 11; Redmi Note 9 Pro Build/RQ3A.210805.001.A1; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/94.0.4606.85 Mobile Safari/537.36'
		);
		popup.webContents.session.webRequest.onBeforeSendHeaders((details, callback) => {
			const requestHeaders = cleanGameRequestHeaders(details.url, details.requestHeaders || {});
			callback({ requestHeaders });
		});

		const mode = /\/(?:login\/ankama-guest|register-direct\/ankama)$/.test(new URL(url).pathname)
			? 'guest'
			: 'account';
		const record = recordAuthNetwork(popup, attempt, mode);

		let settled = false;
		const finish = (result) => {
			console.log('[AUTH] Popup cerrado con resultado:', result);
			if (settled) return;
			settled = true;
			if (activeAuthFinish === finishFromReturn) {
				activeAuthFinish = null;
			}
			parent.removeListener('closed', parentClosed);
			resolve(result);
			if (!popup.isDestroyed()) {
				popup.close();
			} else if (!parent.isDestroyed()) {
				parent.focus();
			}
		};
		const finishFromReturn = (target) => {
			if (settled) return;
			record('return-requested');
			finish(readWebAuthCallback(target));
		};
		activeAuthFinish = finishFromReturn;


		const parentClosed = () => finish({ error: 'Authentication cancelled' });

		const handleNavigation = (event, targetUrl) => {
			const rawUrl = typeof targetUrl === 'string' ? targetUrl : event?.url;
			if (!rawUrl) return;
			try {
				const destination = new URL(rawUrl);

				if (destination.hostname.endsWith('.ankama-games.com') && destination.pathname === '/authorized') {
					if (typeof event?.preventDefault === 'function') event.preventDefault();
					finishFromReturn(rawUrl);
					return;
				}

				if (destination.protocol === 'https:') return;
				if (typeof event?.preventDefault === 'function') event.preventDefault();
				if (destination.protocol === 'dofustouch:') {
					finishFromReturn(rawUrl);
				}
			} catch {
				if (typeof event?.preventDefault === 'function') event.preventDefault();
			}
		};
		popup.webContents.on('will-navigate', handleNavigation);
		popup.webContents.on('will-frame-navigate', handleNavigation);
		popup.webContents.on('will-redirect', handleNavigation);
		popup.webContents.setWindowOpenHandler(({ url: target }) => {
			try {
				const destination = new URL(target);
				if (
					destination.protocol === 'dofustouch:' ||
					(destination.origin === 'ankama-games.com' &&
						destination.pathname === '/authorized')
				) {
					finishFromReturn(target);
				} else if (destination.protocol === 'https:') {
					popup.loadURL(target).catch(() => finish({ error: 'Could not load the authentication page' }));
				}
			} catch { }
			return { action: 'deny' };
		});
		popup.webContents.on('did-fail-load', (_event, code, description, failedUrl, isMainFrame) => {
			console.error('[AUTH did-fail-load]', { code, description, failedUrl, isMainFrame });
			if (isMainFrame && code !== -3) {
				finish({ error: 'Could not load the authentication page' });
			}
		});

		popup.once('closed', () => finish({ error: 'Authentication cancelled' }));
		parent.once('closed', parentClosed);

		popup.loadURL(url).catch((err) => {
			if (err && (err.code === 'ERR_ABORTED' || err.errno === -3)) return;
			console.error('[AUTH loadURL error]', err);
			finish({ error: 'Could not load the authentication page' });
		});

	});
}
// ============================================================================
// CICLO DE VIDA PRINCIPAL Y VENTANAS DE DOFUCKS
// ============================================================================
ipcMain.handle('open-registration', (event, profile) => {
	if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
		event.senderFrame !== mainWindow.webContents.mainFrame) {
		throw new Error('Solicitud no autorizada');
	}
	return require('./src/electron/windows/RegistrationWindow').openRegistration(mainWindow, profile);
});

ipcMain.handle('open-web-auth', (event, url) => {
	if (!mainWindow || mainWindow.isDestroyed() || event.sender.id !== mainWindow.webContents.id) {
		return { error: 'Solicitud no permitida' };
	}
	return openWebAuthWindow(mainWindow, url);
});

app.on('ready', function () {
	require('./src/electron/Menu');
	let win = new BrowserWindow({
		width: 800,
		height: 350,
		useContentSize: true,
		title: 'Dofucks',
		icon: __dirname + '/src/assets/dofucks.png',
		webPreferences: {
			preload: path.join(__dirname, 'src/electron/preload.js'),
			contextIsolation: true,
			nodeIntegration: false
		}
	});
	function ready() {
		patchGameScriptOnDisk();
		inform(win, "Archivos comprobados. Abriendo Dofucks…", 100);
		setTimeout(() => {
			if (win.isDestroyed()) return;
			mainWindow = new BrowserWindow({
				width: 1800,
				height: 1000,
				title: 'Dofucks',
				icon: __dirname + '/src/assets/dofucks.png',
				webPreferences: {
					preload: path.join(__dirname, 'src/electron/preload.js'),
					backgroundThrottling: false,
					contextIsolation: true,
					nodeIntegration: false,
					sandbox: false,
					allowRunningInsecureContent: true,
					webSecurity: false
				}
			});
			mainWindow.webContents.setUserAgent(
				'Mozilla/5.0 (Linux; Android 11; Redmi Note 9 Pro Build/RQ3A.210805.001.A1; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/94.0.4606.85 Mobile Safari/537.36 DofusTouch Client 3.14.5'
			);
			mainWindow.webContents.session.webRequest.onBeforeSendHeaders((details, callback) => {
				const requestHeaders = cleanGameRequestHeaders(details.url, details.requestHeaders || {});
				callback({ requestHeaders });
			});
						mainWindow.webContents.session.webRequest.onBeforeRequest((details, callback) => {
				try {
					const reqUrl = new URL(details.url);
					if (reqUrl.hostname.endsWith('ankama.com') && reqUrl.searchParams.get('certificate_hash') === '') {
						reqUrl.searchParams.delete('certificate_id');
						reqUrl.searchParams.delete('certificate_hash');
						return callback({ redirectURL: reqUrl.toString() });
					}
					// Redirige las peticiones relativas ../assets/... hacia %appdata%/Dofucks/assets/...
					if (reqUrl.protocol === 'file:' && reqUrl.pathname.includes('/src/assets/')) {
						const relAsset = decodeURIComponent(reqUrl.pathname.split('/src/assets/')[1]);
						const realAssetPath = pathToFileURL(path.join(app.getPath('userData'), 'assets', relAsset)).href;
						return callback({ redirectURL: realAssetPath });
					}
				} catch { }
				callback({});
			});

			// Intercepta el iframe de login de Ankama (evita ERR_BLOCKED_BY_RESPONSE)


			mainWindow.webContents.on('did-fail-load', (
				event,
				errorCode,
				errorDescription,
				validatedURL,
				isMainFrame
			) => {
				console.error('[ERROR DE NAVEGACIÓN]', {
					errorCode,
					errorDescription,
					origin: new URL(validatedURL).origin,
					isMainFrame
				});
			});
			const browserDirectory = path.join(__dirname, 'src/browser');
			const entryPage =
				fs.existsSync(path.join(browserDirectory, 'build/bundle.js')) &&
					fs.existsSync(path.join(browserDirectory, 'index_prod.html'))
					? 'index_prod.html'
					: 'index.html';
			const gameBuild = pathToFileURL(path.join(app.getPath('userData'), 'build') + path.sep).href;
			mainWindow.loadFile(path.join(browserDirectory, entryPage), { query: { gameBuild } }).catch((error) => {
				console.error(error);
				if (!mainWindow.isDestroyed()) {
					dialog.showErrorBox('Dofucks', 'No se pudo abrir la interfaz local.');
				}
			});
			win.close();
		}, 1000);
	}
	function checkAssets() {
		let configurationPending = true;
		const configurationTimeout = setTimeout(() => {
			finishConfiguration('El servidor de configuración de DOFUS Touch no respondió en 12 segundos.');
		}, 12000);
		win.once('closed', () => {
			configurationPending = false;
			clearTimeout(configurationTimeout);
		});
		function finishConfiguration(errorMessage) {
			configurationPending = false;
			clearTimeout(configurationTimeout);
			if (errorMessage) {
				inform_err(win, errorMessage);
			}
		}
		var manifestGetter = new ManifestGetter(win);
		manifestGetter.do((err) => {
			if (!configurationPending) return;
			if (err) {
				return finishConfiguration('No se pudo descargar la configuración de DOFUS Touch desde el servidor del proyecto.');
			}
			var assetMapGetter = new AssetMapGetter(win);
			assetMapGetter.do((err) => {
				if (!configurationPending) return;
				if (err) {
					return finishConfiguration('No se pudo descargar el índice de archivos de DOFUS Touch desde el servidor del proyecto.');
				}
				finishConfiguration();
				var assetsChecker = new CheckAssets(win, manifestGetter.assets, assetMapGetter.assets);
				assetsChecker.do(() => {
					var assetDownloader = new DownloadAssets(
						win,
						assetsChecker.toDownload,
						assetsChecker.assetsToDownload,
						assetsChecker.versions,
						manifestGetter.assets,
						assetMapGetter.assets
					);
					assetDownloader.do((err) => {
						if (win.isDestroyed()) return;
						const buildDirectory = path.join(app.getPath('userData'), 'build');
						const gameFiles = ['script.js', 'styles-native.css'];
						if (err || gameFiles.some((file) => !fs.existsSync(path.join(buildDirectory, file)))) {
							inform_err(win, 'No se completó la actualización. Comprueba la conexión y el espacio libre.');
							return;
						}
						ready();
					});
				});
			});
		});
	}
	function inform(win, text, pct) {
		win.webContents.send('loadingData', {
			text: text,
			pct: pct
		});
	}
	function inform_err(win, text) {
		if (!win.isDestroyed()) win.webContents.send('error', text);
	}
	win.loadFile(path.join(__dirname, 'src/browser/load.html'))
		.then(() => {
			checkAssets();
		})
		.catch((error) => {
			console.error(error);
			if (!win.isDestroyed()) {
				dialog.showErrorBox('Dofucks', 'No se pudo iniciar la aplicación.');
			}
		});
	if (app.isPackaged) {
		setInterval(() => autoUpdater.checkForUpdates(), 1000 * 60 * 10);
	}
});
