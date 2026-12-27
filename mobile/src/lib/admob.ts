import mobileAds from 'react-native-google-mobile-ads';

let initialization: Promise<unknown> | null = null;

/** Share one SDK initialization promise across the app and every ad screen. */
export function initializeAds(): Promise<unknown> {
  if (!initialization) {
    initialization = mobileAds().initialize().catch((error) => {
      initialization = null;
      throw error;
    });
  }
  return initialization;
}
