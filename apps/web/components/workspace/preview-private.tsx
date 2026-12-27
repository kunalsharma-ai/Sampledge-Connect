'use client';
import { EyeOff } from 'lucide-react';
import type { ModuleId } from './modules';

/** The parts a console preview can show: how the app is set up, never what people keep in it. */
const SHOWN: ReadonlySet<ModuleId> = new Set<ModuleId>([
  'admin',
  'analytics',
  'apps',
  'apps-admin',
  'billing',
  'branding',
  'help',
  'integrations',
  'settings-appearance',
  'settings-icons',
]);
export const shownInPreview = (m: ModuleId) => SHOWN.has(m);

/** Says a section is hidden, so an empty screen isn't mistaken for a person with nothing in it. */
export function PreviewPrivate({ label }: { label: string }) {
  return (
    <main
      className="grid min-w-0 flex-1 place-items-center p-6 text-center"
      data-testid="preview-private"
    >
      <div className="max-w-sm">
        <EyeOff className="mx-auto size-8 text-text-subtle" aria-hidden />
        <h2 className="mt-3 text-h3 text-text">{label}: private</h2>
        <p className="mt-1 text-label font-normal text-text-muted">
          They have this section, and only they can see what is in it. A preview shows the menu, the
          settings and the organization’s setup.
        </p>
      </div>
    </main>
  );
}
