// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// pdf-lib (and similar) break under Metro when tslib resolves to CJS.
const ALIASES = {
  tslib: require.resolve('tslib/tslib.es6.js'),
};

config.resolver.resolveRequest = (context, moduleName, platform) =>
  context.resolveRequest(context, ALIASES[moduleName] ?? moduleName, platform);

module.exports = config;
