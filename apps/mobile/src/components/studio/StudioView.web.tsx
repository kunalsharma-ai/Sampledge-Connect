import { studioSize } from '@sampledge/contracts';
import {
  createSurface,
  exportGif,
  exportImage,
  exportVideo,
  prefersReducedMotion,
  setFontBase,
  type Surface,
} from '@sampledge/text-studio';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
import { useApp } from '../../state/AppProvider';
import type { StudioViewHandle, StudioViewProps } from './types';

const toDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

/** The phone app in a browser: the studio draws straight into the page. */
export const StudioView = forwardRef<StudioViewHandle, StudioViewProps>(
  function StudioView(p, ref) {
    const host = useRef<HTMLDivElement | null>(null);
    const surface = useRef<Surface | null>(null);
    const handlers = useRef(p);
    handlers.current = p;
    const base = useApp().session?.serverUrl ?? '';
    const { w, h } = studioSize(p.design);

    useEffect(() => {
      if (!host.current) return;
      setFontBase(base);
      const s = createSurface(host.current, p.design, {
        loop: p.loop ?? true,
        still: p.still ?? prefersReducedMotion(),
        autoplay: p.playing ?? true,
        imageUrls: p.imageUrls,
        selectedId: p.selectedId ?? null,
        onSelect: p.edit ? (id) => handlers.current.onSelect?.(id) : undefined,
        onTransform: p.edit
          ? (id, patch, done) => done && handlers.current.onTransform?.(id, patch)
          : undefined,
        onEditText: p.edit ? (id) => handlers.current.onEditText?.(id) : undefined,
        onEnd: () => handlers.current.onEnd?.(),
      });
      if (!p.edit) host.current.style.pointerEvents = 'none';
      surface.current = s;
      return () => s.destroy();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [p.edit, base]);
    useEffect(() => surface.current?.setDesign(p.design), [p.design]);
    useEffect(() => surface.current?.select(p.selectedId ?? null), [p.selectedId]);
    useEffect(() => {
      if (p.playing === false) surface.current?.player.pause();
      else surface.current?.player.play();
    }, [p.playing]);

    useImperativeHandle(ref, () => ({
      replay: () => surface.current?.player.replay(),
      exportAs: async (format, width) => {
        const blob =
          format === 'gif'
            ? await exportGif(p.design, { width })
            : format === 'video'
              ? (await exportVideo(p.design, { width: width ?? 720 })).blob
              : await exportImage(p.design, format, { width });
        return { dataUrl: await toDataUrl(blob), mime: blob.type };
      },
    }));

    return (
      <View style={[{ aspectRatio: w / h, overflow: 'hidden' }, p.style]}>
        <div ref={host} style={{ width: '100%', height: '100%' }} />
      </View>
    );
  },
);
