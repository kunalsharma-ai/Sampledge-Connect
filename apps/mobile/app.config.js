// Build-time additions on top of app.json (app.json stays the main config, and `eas init`
// still writes the EAS project id there). See docs/mobile-builds.md.
const fs = require('node:fs');
const path = require('node:path');

/** Firebase config for Android push: an EAS file variable, or a local google-services.json. */
function googleServicesFile() {
  if (process.env.GOOGLE_SERVICES_JSON) return process.env.GOOGLE_SERVICES_JSON;
  const local = path.join(__dirname, 'google-services.json');
  return fs.existsSync(local) ? './google-services.json' : undefined;
}

module.exports = ({ config }) => {
  const googleServices = googleServicesFile();
  return {
    ...config,
    android: {
      ...config.android,
      ...(googleServices ? { googleServicesFile: googleServices } : {}),
    },
  };
};
