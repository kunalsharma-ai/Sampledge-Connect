import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  failPictures,
  forgetPictures,
  gotPicture,
  paintWith,
  restPictures,
  usePicturesWanted,
} from '../../lib/avatarPictures';
import { useWorkspace } from '../../state/AppProvider';
import { AvatarPage } from './AvatarPage';
import type { AvatarPageHandle } from './avatarPageTypes';

/** How long the page stays open after the last picture. */
const IDLE_MS = 30_000;

/** Draws the 3D avatars that screens ask for. Loads its page only when there is one to draw. */
export function AvatarPainter() {
  const { selfId } = useWorkspace();
  const wanted = usePicturesWanted();
  const [on, setOn] = useState(false);
  const page = useRef<AvatarPageHandle>(null);
  useEffect(() => forgetPictures, [selfId]);
  useEffect(() => {
    if (wanted) return setOn(true);
    const idle = setTimeout(() => (restPictures(), setOn(false)), IDLE_MS);
    return () => clearTimeout(idle);
  }, [wanted]);
  if (!on) return null;
  const gone = (forGood?: boolean) => {
    failPictures(forGood);
    setOn(false);
  };
  return (
    // On the screen but not to be seen: phones pause pages that are off it.
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: 0, top: 0, width: 64, height: 64, opacity: 0.01 }}
    >
      <AvatarPage
        ref={page}
        // After the #, so it never leaves the phone: another person's kept pictures are dropped.
        query={`#${selfId}`}
        onNote={(n) => {
          if (n.ready) {
            if (n.able) paintWith((id, shot) => page.current?.tell({ to: 'shoot', id, shot }));
            else gone(true);
          } else if (n.id) gotPicture(n.id, n.figure ?? null);
        }}
        onFail={() => gone()}
      />
    </View>
  );
}
