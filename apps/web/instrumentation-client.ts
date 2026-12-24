import { installRegion, setRegion } from '@sampledge/i18n';
import { PREFS_STORAGE_KEY } from '@sampledge/ui/storage-keys';

// Runs before any screen: the first times, dates and numbers are already written the way this
// person chose (docs/appearance.md → Times, dates and numbers).
installRegion();
try {
  setRegion(JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}') ?? {});
} catch {
  /* private mode or nothing saved: the device's own way */
}
