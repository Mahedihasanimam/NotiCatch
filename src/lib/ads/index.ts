import mobileAds, {
  AdEventType,
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  InterstitialAd,
  MaxAdContentRating,
} from 'react-native-google-mobile-ads';
import { create } from 'zustand';
import { useSecurity } from '@/store/security';
import { useSettings } from '@/store/settings';
import { AD_UNITS, INTERSTITIAL_RULES } from './config';

interface AdsState {
  /** SDK initialised and consent allows requesting ads. */
  ready: boolean;
  /** EEA/UK users must be able to reopen the consent form (shown in Settings → Privacy). */
  privacyOptionsRequired: boolean;
}

export const useAds = create<AdsState>(() => ({ ready: false, privacyOptionsRequired: false }));

/** VIP subscribers never see ads. */
export const adsAllowed = () => !useSettings.getState().isPro;

let initStarted = false;
const launchedAt = Date.now();

/**
 * Gathers UMP consent (GDPR / US state privacy), then initialises the SDK.
 * Safe to call repeatedly; runs once. Never throws — ads are best-effort.
 */
export async function initAds(): Promise<void> {
  if (initStarted) return;
  initStarted = true;
  try {
    let canRequest = false;
    try {
      const info = await AdsConsent.gatherConsent();
      canRequest = info.canRequestAds;
      useAds.setState({
        privacyOptionsRequired:
          info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
      });
    } catch {
      // Consent request failed (offline etc.). Use any consent stored from a previous session.
      canRequest = (await AdsConsent.getConsentInfo().catch(() => null))?.canRequestAds ?? false;
    }
    if (!canRequest) return;

    await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.T });
    await mobileAds().initialize();
    useAds.setState({ ready: true });
    if (adsAllowed()) interstitial.load();
  } catch (e) {
    if (__DEV__) console.warn('[Ads] init failed', e);
  }
}

/** Re-opens the consent form (required entry point for EEA users). */
export async function showAdPrivacyOptions(): Promise<void> {
  try {
    await AdsConsent.showPrivacyOptionsForm();
  } catch (e) {
    if (__DEV__) console.warn('[Ads] privacy options failed', e);
  }
}

// ── Interstitial ──────────────────────────────────────────────────────────────

class InterstitialController {
  private ad: InterstitialAd | null = null;
  private loaded = false;
  private loading = false;
  private actions = 0;
  private shownThisSession = 0;
  private lastShownAt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  load() {
    if (this.loaded || this.loading || !useAds.getState().ready || !adsAllowed()) return;
    this.loading = true;
    const ad = InterstitialAd.createForAdRequest(AD_UNITS.interstitial);
    ad.addAdEventListener(AdEventType.LOADED, () => {
      this.loaded = true;
      this.loading = false;
    });
    ad.addAdEventListener(AdEventType.ERROR, () => {
      this.loaded = false;
      this.loading = false;
      // Back off before retrying a no-fill / network error.
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => this.load(), 60_000);
    });
    ad.addAdEventListener(AdEventType.OPENED, () => {
      // The ad activity pauses ours; don't let that trigger the PIN auto-lock.
      useSecurity.setState({ authBusy: true });
    });
    ad.addAdEventListener(AdEventType.CLOSED, () => {
      setTimeout(() => useSecurity.setState({ authBusy: false }), 600);
      this.loaded = false;
      this.load(); // preload the next one
    });
    this.ad = ad;
    ad.load();
  }

  /**
   * Call at natural transition points (opening a detail screen). Shows an ad only when every
   * pacing rule passes; otherwise a no-op. Never blocks navigation.
   */
  maybeShow() {
    if (!adsAllowed() || !useAds.getState().ready) return;
    this.actions += 1;
    const now = Date.now();
    const r = INTERSTITIAL_RULES;
    if (now - launchedAt < r.graceAfterLaunchMs) return;
    if (now - this.lastShownAt < r.minIntervalMs) return;
    if (this.shownThisSession >= r.maxPerSession) return;
    if (this.actions % r.everyNthAction !== 0) return;
    if (!this.loaded || !this.ad) {
      this.load();
      return;
    }
    this.lastShownAt = now;
    this.shownThisSession += 1;
    this.loaded = false;
    this.ad.show().catch(() => {
      setTimeout(() => useSecurity.setState({ authBusy: false }), 0);
      this.load();
    });
  }
}

const interstitial = new InterstitialController();

export const maybeShowInterstitial = () => interstitial.maybeShow();
