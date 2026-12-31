var exports = module.exports = {};

const host = 'https://dt-proxy-production-login.ankama-games.com';

exports.host = host;
exports.manifestUrl = host+'/manifest.json';
exports.assetMapUrl = host+'/assetMap.json';
exports.rootDir = __dirname+'/../..';
