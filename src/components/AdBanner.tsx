import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { AD_UNITS } from '@/lib/ads/config';
import { useAds } from '@/lib/ads';
import { useSettings } from '@/store/settings';

/**
 * Anchored adaptive banner. Renders nothing for VIP users, before consent/SDK init,
 * or when there is no fill, so it never leaves an empty gap.
 */
export function AdBanner() {
  const isPro = useSettings((s) => s.isPro);
  const ready = useAds((s) => s.ready);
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

  if (isPro || !ready) return null;

  return (
    <View style={{ alignItems: 'center', backgroundColor: '#232630', height: failed ? 0 : undefined, overflow: 'hidden' }}>
      {failed ? null : (
        <BannerAd
          key={attempt}
          unitId={AD_UNITS.banner}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          onAdFailedToLoad={() => setFailed(true)}
        />
      )}
    </View>
  );
}
