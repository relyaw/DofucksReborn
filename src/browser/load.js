const loading = document.getElementById('loading');
const message = document.getElementById('text');
const error = document.getElementById('error');
const progress = document.getElementById('progress');

window.dofucksStartup.onProgress(({ text, pct }) => {
    if (loading.hidden) return;
    message.textContent = text;
    progress.style.width = pct + '%';
});

window.dofucksStartup.onError((message) => {
    loading.hidden = true;
    document.getElementById('retry').hidden = false;
    error.textContent = typeof message === 'object' ? JSON.stringify(message) : message;
});
