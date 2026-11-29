import { TestIds } from 'react-native-google-mobile-ads';

/**
 * AdMob ad unit IDs (AdMob → Apps → NotiCatch → Ad units).
 * The App ID itself lives in app.config.ts (`react-native-google-mobile-ads` plugin) because it is
 * baked into AndroidManifest at build time.
 *
 * Debug builds always use Google's test units: clicking real ads from dev builds can get the
 * AdMob account suspended.
 */
const PRODUCTION_UNITS = {
  banner: 'ca-app-pub-9776379170977897/2612300903', // "NotiCatch Home Banner"
  interstitial: 'ca-app-pub-9776379170977897/1393366818', // "NotiCatch Detail Interstitial"
  rewarded: 'ca-app-pub-9776379170977897/3223509148', // "NotiCatch Ad-free Reward"
};

const isPlaceholder = (id: string) => id.includes('XXXX');

export const AD_UNITS = {
  banner: __DEV__ || isPlaceholder(PRODUCTION_UNITS.banner) ? TestIds.ADAPTIVE_BANNER : PRODUCTION_UNITS.banner,
  interstitial:
    __DEV__ || isPlaceholder(PRODUCTION_UNITS.interstitial) ? TestIds.INTERSTITIAL : PRODUCTION_UNITS.interstitial,
  rewarded: __DEV__ || isPlaceholder(PRODUCTION_UNITS.rewarded) ? TestIds.REWARDED : PRODUCTION_UNITS.rewarded,
};

/**
 * The "watch an ad → ad-free" offer is hidden in release builds until a real rewarded unit exists,
 * so production users are never shown Google's test ads.
 */
export const REWARDED_ENABLED = __DEV__ || !isPlaceholder(PRODUCTION_UNITS.rewarded);

/** How long one rewarded view keeps banners and interstitials away. */
export const AD_FREE_HOURS = 6;
export const AD_FREE_DURATION_MS = AD_FREE_HOURS * 60 * 60_000;

/** Interstitial pacing — deliberately conservative to protect retention and ratings. */
export const INTERSTITIAL_RULES = {
  /** No full-screen ad in the first N ms after launch (let the user get value first). */
  graceAfterLaunchMs: 60_000,
  /** Minimum gap between two interstitials. */
  minIntervalMs: 3 * 60_000,
  /** Only every Nth qualifying navigation is eligible. */
  everyNthAction: 4,
  /** Hard cap per app session. */
  maxPerSession: 4,
};
