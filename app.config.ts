import type { ExpoConfig } from 'expo/config';

// AdMob App ID for com.mehedi.noticatch.app ("NotiCatch: Deleted Messages").
const ADMOB_ANDROID_APP_ID = 'ca-app-pub-9776379170977897~2368758329';

const config: ExpoConfig = {
  name: 'NotiCatch',
  slug: 'noticatch',
  owner: 'teamriskmades-team',
  scheme: 'noticatch',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  // Android only: iOS has no API for reading other apps' notifications.
  platforms: ['android'],
  android: {
    package: 'com.mehedi.noticatch.app',
    versionCode: 3,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
    adaptiveIcon: {
      backgroundImage: './assets/android-icon-background.png',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    allowBackup: false, // notification history must not leak through cloud/ADB auto-backup
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-local-authentication',
    'expo-sqlite',
    'expo-font',
    'expo-sharing',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 180, resizeMode: 'contain', backgroundColor: '#0A6C74' },
    ],
    [
      'expo-build-properties',
      {
        android: {
          compileSdkVersion: 37,
          targetSdkVersion: 36,
          buildToolsVersion: '37.0.0',
          minSdkVersion: 26,
          // R8: smaller APK/AAB (matters on slow mobile data). Native libs ship their own
          // consumer rules; the extra keeps below are belt-and-braces for reflection-heavy SDKs.
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          extraProguardRules: [
            '-keep class com.revenuecat.purchases.** { *; }',
            '-keep class expo.modules.keepsake.** { *; }',
            '-keep class com.google.android.play.core.** { *; }',
            '-keep class com.google.android.gms.ads.** { *; }',
            // The ads SDK pulls in WorkManager 2.7 → Room 2.2.5, whose consumer rule doesn't keep the
            // no-arg constructor. R8 full mode strips it and Room's reflective newInstance() of
            // WorkDatabase_Impl crashes the app at launch (androidx.startup.InitializationProvider).
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
          ].join('\n'),
          useLegacyPackaging: false,
        },
      },
    ],
    [
      'react-native-google-mobile-ads',
      {
        // AdMob → Apps → NotiCatch → App settings → App ID (note the "~", not "/").
        androidAppId: process.env.ADMOB_ANDROID_APP_ID ?? ADMOB_ANDROID_APP_ID,
        // Don't let the SDK collect anything before UMP consent is gathered.
        delayAppMeasurementInit: true,
        optimizeInitialization: true,
        optimizeAdLoading: true,
      },
    ],
    // Play Console: portrait lock must not make the screen feature "required" (blocks tablets etc.).
    './plugins/withOptionalScreenFeatures',
  ],
  experiments: { typedRoutes: true },
  extra: {
    variant: 'production',
    eas: {
      projectId: process.env.EAS_PROJECT_ID ?? '527e76ee-b657-41e4-9dad-28f9ae409c59',
    },
  },
};

export default config;
