const { withAndroidManifest } = require("@expo/config-plugins");

const ADMOB_APP_ID = "ca-app-pub-4638140789015333~4495211256";

module.exports = function withAdMobManifestOnly(config) {
  return withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application?.[0];
    if (!application) throw new Error("Android application entry was not found");
    application["meta-data"] = application["meta-data"] || [];
    const key = "com.google.android.gms.ads.APPLICATION_ID";
    const existing = application["meta-data"].find((item) => item.$?.["android:name"] === key);
    const entry = { $: { "android:name": key, "android:value": ADMOB_APP_ID } };
    if (existing) existing.$ = { ...existing.$, "android:value": ADMOB_APP_ID };
    else application["meta-data"].push(entry);
    return config;
  });
};
