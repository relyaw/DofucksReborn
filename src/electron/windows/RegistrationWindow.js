const { randomBytes, createHash, randomUUID } = require('node:crypto');
const { createAuthWindow } = require('./AuthWindow');

// Run in an isolated world only on the Spanish registration form.
function fillProfile(profile) {
    if (location.origin !== 'https://auth.ankama.com' || location.pathname !== '/register/ankama/form') return false;
    const [year, month, day] = profile.birthday.split('-');
    const fields = { firstname: profile.firstname, lastname: profile.lastname,
        'birthday-year': year, 'birthday-month': month, 'birthday-day': day };
    let filled = 0;
    for (const [name, value] of Object.entries(fields)) {
        const input = document.getElementById('ankama-registration-' + name);
        if (!value || !input || input.value || input.name !== name) continue;
        if (input instanceof HTMLSelectElement && !Array.from(input.options).some(o => o.value === value)) continue;
        input.value = value;
        if (input.value === value) filled++;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return filled > 0;
}

function openRegistration(parent, profile) {
    const popup = createAuthWindow(parent, randomUUID());
    const page = popup.webContents;
    const url = new URL('https://auth.ankama.com/register-direct/ankama');
    if (profile && ['firstname','lastname','birthday'].every(key =>
        typeof profile[key] === 'string' && profile[key].length <= 100)) {
        const {firstname, lastname, birthday} = profile;
        const data = JSON.stringify({firstname, lastname, birthday});
        const fill = async () => {
            if (page.getURL().split('?')[0] !== url.origin + '/register/ankama/form') return;
            try {
                const filled = await page.executeJavaScriptInIsolatedWorld(1001, [{code: '(' + fillProfile.toString() + ')(' + data + ')'}]);
                // An intermediate response can finish loading before the actual form.
                if (filled) page.removeListener('did-finish-load', fill);
            } catch {
                // Manual entry remains available if the page changes during navigation.
            }
        };
        page.on('did-finish-load', fill);
    }
    // Registration only. The game starts its own login after signup.
    const verifier = randomBytes(32).toString('base64url');
    url.search = new URLSearchParams({
        client_id: '18', redirect_uri: 'dofustouch://authorized', lang: 'es',
        response_type: 'code', state: randomUUID(), code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url')
    }).toString();

    return new Promise(resolve => {
        let result = 'closed';
        const failure = message => ({ error: message });
        function networkFailure(code) {
            if (code === -3 || code === 'ERR_ABORTED') return;
            const detail = Number.isInteger(code) || /^ERR_[A-Z_]+$/.test(code) ? ' (' + code + ')' : '';
            finish(failure('Se interrumpió la conexión con Ankama' + detail + '. Si ya enviaste tus datos, revisa tu correo antes de volver a intentarlo.'));
        }
        popup.once('closed', () => resolve(result));
        function finish(status) {
            if (popup.isDestroyed()) return;
            result = status;
            popup.destroy();
        }
        function navigate(event, target) {
            try {
                const next = new URL(typeof target === 'string' ? target : event.url);
                if (next.origin === url.origin) return;
                event.preventDefault();
                if (next.protocol === 'dofustouch:' && next.hostname === 'authorized') {
                    if (next.searchParams.has('error')) {
                        const reason = next.searchParams.get('error');
                        const detail = ['access_denied', 'invalid_request', 'server_error', 'temporarily_unavailable'].includes(reason)
                            ? ' (' + reason + ')' : '';
                        finish(failure('Ankama devolvió un error al terminar el registro' + detail + '. No se pudo confirmar la creación de la cuenta.'));
                    } else {
                        finish('closed');
                    }
                }
            } catch {
                event.preventDefault();
            }
        }
        page.on('will-navigate', navigate);
        page.on('will-redirect', (event, target, inPlace, mainFrame) => {
            if (mainFrame !== false) navigate(event, target);
        });
        page.setWindowOpenHandler(() => ({ action: 'deny' }));
        page.on('did-navigate', (_, target, status) => {
            // Keep the official response visible, including validation errors after POST.
            result = status >= 400
                ? failure('Ankama respondió con HTTP ' + status + '. No se pudo confirmar el registro. Revisa tu correo antes de repetir el envío.')
                : 'closed';
        });
        page.on('did-fail-load', (_, code, description, target, mainFrame) => {
            if (mainFrame) networkFailure(code);
        });
        popup.loadURL(url.href).catch(error => {
            networkFailure(error.code ?? error.errno);
        });
    });
}

module.exports = { openRegistration };
