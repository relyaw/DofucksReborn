const path = require('node:path');
const webpack = require('webpack');

module.exports = {
  entry: './src/client/Dofucks.js',
  output: {
    path: path.resolve(__dirname, 'src/browser/build'),
    filename: 'bundle.js',
    publicPath: '/build/'
  },
  module: {
    rules: [
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: [
              ['@babel/preset-env', { targets: { electron: '45.7' } }],
              '@babel/preset-react'
            ]
          }
        }
      },
      { test: /\.css$/, use: ['style-loader', 'css-loader'] },
      { test: /\.less$/, use: ['style-loader', 'css-loader', 'less-loader'] }
    ]
  },
  plugins: [
    new webpack.IgnorePlugin({ resourceRegExp: /^(fs|ipc)$/ })
  ]
};
