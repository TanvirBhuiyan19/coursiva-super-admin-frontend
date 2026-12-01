import { useSyncExternalStore } from 'react';
import { Badge, Card, ToggleRow } from '@/components/ui';
import { isSoundsMuted, playSound, setSoundsMuted, subscribeSoundsMuted } from '@/lib/sounds';
import { useT } from '../i18n';
import type { UiSounds, User } from '../types';

/**
 * Account → Sound effects: this member's own choice for this device (`localStorage` `coursiva.sounds`, follows other
 * tabs). Hidden while the platform has console sounds off — there is nothing to mute then.
 */
export function SoundEffectsCard({ user }: { user: User }) {
  const t = useT();
  const muted = useSyncExternalStore(subscribeSoundsMuted, isSoundsMuted, () => false);
  // An API that predates sound effects sends no `ui_sounds`: nothing plays, so there is nothing to mute.
  const sounds = user.uiSounds as UiSounds | undefined;
  if (sounds?.enabled !== true) return null;
  return (
    <Card title={t('account.sounds.title')} right={<Badge tone="info">{t('account.sounds.badge')}</Badge>}>
      <ToggleRow
        label={t('account.sounds.label')}
        sub={t('account.sounds.help')}
        on={!muted}
        onChange={(on) => {
          setSoundsMuted(!on);
          // Turning sounds on answers with one, so the member hears what they chose.
          if (on) playSound('toggle');
        }}
      />
    </Card>
  );
}
