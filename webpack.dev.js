const path = require('node:path');
const { merge } = require('webpack-merge');
const common = require('./webpack.common');

module.exports = merge(common, {
  mode: 'development',
  devtool: 'source-map',
  devServer: {
    host: '127.0.0.1',
    port: 8080,
    client: { webSocketURL: 'ws://127.0.0.1:8080/ws' },
    static: path.resolve(__dirname, 'src/browser')
  }
});
