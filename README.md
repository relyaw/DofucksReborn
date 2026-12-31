# Dofucks

After all these years, Dofucks returns. I'm kaycert and I've fought to revive this project. Based on [DofucksReborn](https://github.com/jomisoac/DofucksReborn), published by jomisoac. The original MIT license is preserved. Your support helps me keep working on the project. If you'd like to contribute, you can donate via [PayPal](https://paypal.me/KaycertDev). Thank you for helping keep Dofucks alive! [Español](README.es.md)

**Using this tool may get you banned from the game. I am not responsible for any account that gets banned. You should not use this tool on your main account. Please respect the game and the other players.**

This tool provides access to the official client but **no single source is hosted here**

# Summary
- [DEMO](#demo)
- [Install & run](#install--run)
- [Side note](#side-note)
- [Community](#community)
- [Architecture](#architecture)


# DEMO

![Preview](https://puu.sh/xrkrZ/481699ecab.jpg)

[Click here for a video preview](https://puu.sh/xrkpw/d11827d3c3.mp4)

# Install & run

Download and extract the repository, or clone it. Open a terminal in the folder containing `package.json`.

Use Node.js 22.12 or newer to install the locked dependencies and build the renderer.

```sh
npm ci --legacy-peer-deps
```

Build once with `npm run prod`, or start the development server with `npm run watch`.
The development server listens on `127.0.0.1:8080`.

`npm start` launches the Electron application. It uses the local production bundle
when present and otherwise expects the development server to be running.
Startup requires the game manifest and asset map from the server configured in
`src/electron/constants.js`. Compiling the renderer does not test that connection.

# Side note

Original author: I've developped this tool for a year on my free time. I spent a lot on this.
If you want to contribute, you can send a donation to this bitcoin address: **1Jrmsik9L7SCqgvfTvH5V3v2ePdmGFoCxw** or clone this repo to make it better ;)

# Community

For this repost, contact me on Discord: [kaycert](https://discord.com/users/551657353293070346).

# Architecture

```
├── Dofucks
│   ├── src
│   │   ├── assets                      # Assets used from other folders, like images
│   │   ├── browser                     # Public path for the loaded page in electron
│   │   │   ├── build                   # Builds are stored here (bundle.js)
│   │   │   ├── sounds                  # Sounds used for notifications
│   │   ├── client                      # Source of the bot, built in src/browser/build/bundle.js
│   │   │   ├── app                     # Contains tabs and windows logic
│   │   │   │   ├── Analytics.js        # Very experimental, not used at all.
│   │   │   │   ├── App.js              # Tabs logic and renderer.
│   │   │   │   ├── Game.js             # Renders iframe which leads to the game.
│   │   │   ├── bot                     # Contains the bot features
│   │   │   │   ├── db                  # Exports from DT databases Used by the bot
│   │   │   │   ├── modules             # Every Module is a part of a Widget. Written with React
│   │   │   │   ├── util                # Utils are the core of the logic. No UI in there
│   │   │   │   ├── widgets             # Widgets written with React, they are just containers that include modules.
│   │   │   │   ├── Bot.js              # This is rendered by App.js, this is the main file. It is a container for all the Widgets.
│   │   │   │   ├── Module.js           # Every Module should extend this file. #### Need more documentation in here, explaining tag, setValue and setOptionValue
│   │   │   │   ├── Notification.js     # Every notification in the UI should extend this file. Notifications do not have an "util" associated to them
│   │   │   │   ├── Options.js          # This file contains options, for example notification options.
│   │   │   ├── Dofucks.js              # Entry point of the Bot, this is the main file
│   │   │   ├── dofucks.less
│   │   │   ├── variables.less          # Experimental, but "works"
│   │   ├── electron                    # Electron logic (Auto update, ...)
├── create_asar.sh                      # Do not run on windows (unless you have git bash) - used to create asar file, for production
├── gruntfile.js                        # Create windows installer configuration
├── main.js                             # Entry point of electron
├── make_new_version.sh                 # It helps me to upload a new version only by calling this file, do not use/touch/execute
├── pack_n_sign.sh                      # Shortcut to sign the Mac app
├── package.json
├── paths.json
├── webpack.common.js                   # Used for both prod and dev
├── webpack.dev.js
├── webpack.prod.js
```
