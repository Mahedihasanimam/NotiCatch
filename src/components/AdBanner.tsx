import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { AD_UNITS } from '@/lib/ads/config';
import { isAdFree, useAds } from '@/lib/ads';
import { useSettings } from '@/store/settings';

/**
 * Anchored adaptive banner. Renders nothing for VIP users, before consent/SDK init,
 * or when there is no fill, so it never leaves an empty gap.
 */
export function AdBanner() {
  const isPro = useSettings((s) => s.isPro);
  const adFreeUntil = useSettings((s) => s.adFreeUntil);
  const ready = useAds((s) => s.ready);
  const [, forceRender] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // After a no-fill, stay hidden for a minute and then try again with a fresh view.
  useEffect(() => {
    if (!failed) return;
    const t = setTimeout(() => {
      setFailed(false);
      setAttempt((a) => a + 1);
    }, 60_000);
    return () => clearTimeout(t);
  }, [failed]);

  // Re-render when an earned ad-free window runs out so the banner comes back on its own.
  useEffect(() => {
    const remaining = adFreeUntil - Date.now();
    if (remaining <= 0) return;
    const t = setTimeout(() => forceRender((n) => n + 1), Math.min(remaining + 1000, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [adFreeUntil]);

  if (isPro || !ready || isAdFree(adFreeUntil)) return null;

  return (
    <View
      style={
        failed
          ? { height: 0, overflow: 'hidden' }
          : {
              alignItems: 'center',
              backgroundColor: '#1B1E26',
              overflow: 'hidden',
              // Breathing room + hairline so taps aimed at the tab bar don't land on the ad
              // (AdMob "accidental clicks" policy).
              paddingTop: 4,
              paddingBottom: 8,
              borderTopWidth: 1,
              borderTopColor: 'rgba(255,255,255,0.06)',
              borderBottomWidth: 1,
              borderBottomColor: 'rgba(255,255,255,0.06)',
            }
      }
    >
      {failed ? null : (
        <BannerAd
          key={attempt}
          unitId={AD_UNITS.banner}
          // Anchored adaptive grows to ~90dp on tall phones; cap at 60dp (a bit above the classic 50dp
          // strip so slightly larger creatives can still compete).
          size={BannerAdSize.INLINE_ADAPTIVE_BANNER}
          maxHeight={60}
          onAdFailedToLoad={() => setFailed(true)}
        />
      )}
    </View>
  );
}
