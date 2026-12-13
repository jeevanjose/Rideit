module.exports = ({ config }) => {
  const androidGoogleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const iosGoogleMapsApiKey = process.env.GOOGLE_MAPS_IOS_API_KEY;

  if (!androidGoogleMapsApiKey && !iosGoogleMapsApiKey) return config;

  return {
    ...config,
    android: { ...config.android, package: config.android?.package ?? 'com.ridemateai.app' },
    ios: { ...config.ios, bundleIdentifier: config.ios?.bundleIdentifier ?? 'com.ridemateai.app' },
    extra: { ...config.extra, googleMapsOnIos: Boolean(iosGoogleMapsApiKey) },
    plugins: [
      ...(config.plugins ?? []),
      ['react-native-maps', { androidGoogleMapsApiKey, iosGoogleMapsApiKey }],
    ],
  };
};
