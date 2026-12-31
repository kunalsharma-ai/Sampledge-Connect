'use client';
import * as React from 'react';
import { MonitorOff, PersonStanding, RotateCw } from 'lucide-react';
import { useT } from '@sampledge/i18n/react';
import { Button, useToast } from '@sampledge/ui';
import { useProfileViewer } from '../profile/profile-viewer';

/** This browser draws no 3D: say so, say what helps, and offer the avatar that works anyway. */
export function No3dNotice({ mine, onBack }: { mine: boolean; onBack: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const { openCharacter, available } = useProfileViewer();
  const again = async () => {
    const works = await import('@/lib/avatar3d/snapshot').then(
      (m) => m.can3d(true),
      () => false,
    );
    if (works) onBack();
    else
      toast({
        title: t('3D is still off on this device'),
        description: t('Try the steps, then open your browser again.'),
        tone: 'danger',
      });
  };
  return (
    <section
      role="status"
      data-testid="no-3d"
      className="flex flex-col gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <MonitorOff className="mt-0.5 size-6 shrink-0" aria-hidden />
        <div className="min-w-0">
          <h2 className="text-title font-bold">{t('3D is off on this device')}</h2>
          <p className="mt-1 text-small">
            {mine
              ? t(
                  'This device can’t show 3D, so you see the drawn version of your avatar here. Your 3D avatar is safe and shows on other devices.',
                )
              : t('You can make a drawn avatar here, or a 2D character that walks.')}
          </p>
        </div>
      </div>
      <ul className="list-disc space-y-1 ps-5 text-small">
        <li>
          {t(
            'On a computer: in the settings of Chrome or Edge, search for “graphics acceleration”, switch it on and open the browser again.',
          )}
        </li>
        <li>{t('On a phone: update your browser, or open this page in Chrome or Safari.')}</li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void again()} data-testid="no-3d-again">
          <RotateCw aria-hidden /> {t('Try 3D again')}
        </Button>
        {available ? (
          <Button variant="secondary" onClick={openCharacter} data-testid="no-3d-2d">
            <PersonStanding aria-hidden /> {t('Make a 2D character')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
