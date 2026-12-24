const { withAndroidManifest } = require("@expo/config-plugins");

const ADMOB_APP_ID = "ca-app-pub-4638140789015333~4495211256";
const TOOLS_NS = "http://schemas.android.com/tools";

module.exports = function withManualAdMobAppId(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const application = manifest.application?.[0];
    if (!application) {
      throw new Error("Android application entry was not found in AndroidManifest.xml");
    }

    manifest.$["xmlns:tools"] = manifest.$["xmlns:tools"] || TOOLS_NS;
    application["meta-data"] = application["meta-data"] || [];
    const key = "com.google.android.gms.ads.APPLICATION_ID";
    const existing = application["meta-data"].find((item) => item.$?.["android:name"] === key);

    if (existing) {
      existing.$["android:value"] = ADMOB_APP_ID;
      existing.$["tools:replace"] = "android:value";
    } else {
      application["meta-data"].push({
        $: {
          "android:name": key,
          "android:value": ADMOB_APP_ID,
          "tools:replace": "android:value"
        }
      });
    }

    return config;
  });
};
