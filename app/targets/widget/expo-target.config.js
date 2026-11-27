/** Home-screen widget + Live Activity extension, generated into the Xcode project by @bacons/apple-targets. */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'ParcelWidget',
  deploymentTarget: '16.2',
  entitlements: {
    'com.apple.security.application-groups': ['group.com.example.parcelpal']
  }
});
