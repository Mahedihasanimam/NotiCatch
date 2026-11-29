import mobileAds, {
  AdEventType,
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  InterstitialAd,
  MaxAdContentRating,
  RewardedAd,
  RewardedAdEventType,
} from 'react-native-google-mobile-ads';
import { create } from 'zustand';
import { useSecurity } from '@/store/security';
import { useSettings } from '@/store/settings';
import { AD_FREE_DURATION_MS, AD_UNITS, INTERSTITIAL_RULES, REWARDED_ENABLED } from './config';

interface AdsState {
  /** SDK initialised and consent allows requesting ads. */
  ready: boolean;
  /** EEA/UK users must be able to reopen the consent form (shown in Settings → Privacy). */
  privacyOptionsRequired: boolean;
  /** A rewarded ad is loaded and can be shown immediately. */
  rewardedLoaded: boolean;
}

export const useAds = create<AdsState>(() => ({ ready: false, privacyOptionsRequired: false, rewardedLoaded: false }));

/** True while a rewarded "ad-free" period is running. */
export const isAdFree = (until = useSettings.getState().adFreeUntil) => until > Date.now();

/** VIP subscribers never see ads; neither do users inside an earned ad-free window. */
export const adsAllowed = () => !useSettings.getState().isPro && !isAdFree();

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
    rewarded.load();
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

// ── Rewarded: "watch an ad → AD_FREE_HOURS without ads" ─────────────────────────

type RewardResult = 'earned' | 'dismissed' | 'unavailable';

class RewardedController {
  private ad: RewardedAd | null = null;
  private loading = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pending: ((r: RewardResult) => void) | null = null;
  private earned = false;

  private canOffer() {
    return REWARDED_ENABLED && useAds.getState().ready && !useSettings.getState().isPro;
  }

  load() {
    if (this.loading || useAds.getState().rewardedLoaded || !this.canOffer()) return;
    this.loading = true;
    const ad = RewardedAd.createForAdRequest(AD_UNITS.rewarded);
    ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
      this.loading = false;
      useAds.setState({ rewardedLoaded: true });
    });
    ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
      this.earned = true;
    });
    ad.addAdEventListener(AdEventType.OPENED, () => {
      useSecurity.setState({ authBusy: true });
    });
    ad.addAdEventListener(AdEventType.CLOSED, () => {
      setTimeout(() => useSecurity.setState({ authBusy: false }), 600);
      this.finish(this.earned ? 'earned' : 'dismissed');
      this.load(); // preload the next one
    });
    ad.addAdEventListener(AdEventType.ERROR, () => {
      this.loading = false;
      useAds.setState({ rewardedLoaded: false });
      this.finish('unavailable');
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => this.load(), 60_000);
    });
    this.ad = ad;
    ad.load();
  }

  private finish(result: RewardResult) {
    if (result === 'earned') {
      // Resets to a full window from now (doesn't stack), so repeated views can't bank weeks.
      useSettings.getState().update({ adFreeUntil: Date.now() + AD_FREE_DURATION_MS });
    }
    this.earned = false;
    const resolve = this.pending;
    this.pending = null;
    resolve?.(result);
  }

  show(): Promise<RewardResult> {
    if (!this.canOffer() || !this.ad || !useAds.getState().rewardedLoaded || this.pending) {
      this.load();
      return Promise.resolve('unavailable');
    }
    useAds.setState({ rewardedLoaded: false });
    this.earned = false;
    return new Promise<RewardResult>((resolve) => {
      this.pending = resolve;
      this.ad!.show().catch(() => {
        setTimeout(() => useSecurity.setState({ authBusy: false }), 0);
        this.finish('unavailable');
        this.load();
      });
    });
  }
}

const rewarded = new RewardedController();

/** Whether the "watch an ad → ad-free for a while" offer should be shown at all. */
export const rewardedOfferAvailable = () => REWARDED_ENABLED && !useSettings.getState().isPro;

/** Shows a rewarded ad; on completion the user gets AD_FREE_DURATION_MS without ads. */
export const watchAdForAdFree = () => rewarded.show();

/** Kick off a load (e.g. when the paywall opens) so the ad is ready by the time it's tapped. */
export const preloadRewarded = () => rewarded.load();
