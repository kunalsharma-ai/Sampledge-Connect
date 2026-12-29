import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useWorkspace } from '../../state/AppProvider';
import type { AvatarPageHandle, AvatarPageProps } from './avatarPageTypes';

/** The phone app in a browser: the same page in a frame, where the server allows framing. */
export const AvatarPage = forwardRef<AvatarPageHandle, AvatarPageProps>(function AvatarPage(
  { query = '', onNote, onFail },
  ref,
) {
  const { engine } = useWorkspace();
  const frame = useRef<HTMLIFrameElement>(null);
  const hear = useRef(onNote);
  hear.current = onNote;
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && typeof e.data === 'string')
        hear.current(JSON.parse(e.data));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useImperativeHandle(ref, () => ({
    tell: (m) => frame.current?.contentWindow?.postMessage(JSON.stringify(m), '*'),
  }));
  return (
    <iframe
      ref={frame}
      title="3D Avatar Studio"
      src={engine.siteUrl(`/avatar-view${query}`)}
      onError={onFail}
      style={{ border: 0, width: '100%', height: '100%' }}
    />
  );
});
