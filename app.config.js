// Everything else is in app.json. Maps on Android need a Google key inside the app; iPhones use Apple's map without one.
module.exports = ({ config }) => {
  const key = process.env.GOOGLE_MAPS_ANDROID_KEY;
  return key ? { ...config, plugins: [...config.plugins, ['react-native-maps', { androidGoogleMapsApiKey: key }]], extra: { ...config.extra, androidMaps: true } } : config;
};
