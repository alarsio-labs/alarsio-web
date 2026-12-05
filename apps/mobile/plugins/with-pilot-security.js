const { withAndroidManifest, withMainActivity } = require('expo/config-plugins');

const flag = 'window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)';

function secureActivity(source) {
  if (source.includes(flag)) return source;
  const anchor = /^([ \t]+)super\.onCreate\((null|savedInstanceState)\)[ \t]*$/m;
  if (!anchor.test(source)) throw new Error('Could not set the secure Android window before React starts.');
  return source.replace(anchor, (line, indent) => `${indent}${flag}\n${line}`);
}

module.exports = function withPilotSecurity(config) {
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (!application) throw new Error('Could not set Android release cleartext policy.');
    application.$['android:usesCleartextTraffic'] = 'false';
    return mod;
  });
  return withMainActivity(config, (mod) => {
    mod.modResults.contents = secureActivity(mod.modResults.contents);
    return mod;
  });
};

module.exports.secureActivity = secureActivity;
