import type { CreativeMessage } from '@sampledge/contracts';
import { type ElementRef, forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { writeCacheFile } from '../../lib/localFiles';
import { useWorkspace } from '../../state/AppProvider';

export type MakerFormat = 'cover' | 'png' | 'gif' | 'video';
export interface MadeFile {
  uri: string;
  name: string;
  type: string;
  size: number;
}
export interface Maker {
  make: (
    c: CreativeMessage,
    format: MakerFormat,
    onProgress?: (done: number) => void,
  ) => Promise<MadeFile>;
}
interface Note {
  ready?: true;
  id?: string;
  progress?: number;
  error?: string;
  data?: string;
  name?: string;
  type?: string;
}
type Job = {
  message: string;
  done: (f: MadeFile) => void;
  fail: (e: Error) => void;
  onProgress?: (done: number) => void;
  timer: ReturnType<typeof setTimeout>;
};
/** Nothing heard for this long: the page didn't load, or the phone stopped it. */
const SILENCE_MS = 45_000;

/**
 * Makes a picture, GIF or video of a card (docs/creative-studio.md → Pictures and videos). The
 * phone can't draw a moving card into a file itself, so our own page /card/maker does it out of
 * sight. The page loads the first time something is made.
 */
export const CardMaker = forwardRef<Maker>(function CardMaker(_, ref) {
  const { engine } = useWorkspace();
  const web = useRef<ElementRef<typeof WebView>>(null);
  const jobs = useRef(new Map<string, Job>());
  const ready = useRef(false);
  const [on, setOn] = useState(false);
  const address = engine.siteUrl('/card/maker');

  const ask = (j: Job) =>
    web.current?.injectJavaScript(`window.postMessage(${JSON.stringify(j.message)},'*');true;`);
  const end = (id: string): Job | undefined => {
    const j = jobs.current.get(id);
    if (j) clearTimeout(j.timer);
    jobs.current.delete(id);
    return j;
  };
  const quiet = (id: string) =>
    setTimeout(
      () => end(id)?.fail(new Error('The file took too long to make. Try again.')),
      SILENCE_MS,
    );
  const failAll = () => {
    ready.current = false;
    for (const id of [...jobs.current.keys()])
      end(id)?.fail(new Error('Making files needs a connection to SampConnect.'));
    setOn(false);
  };

  useImperativeHandle(ref, () => ({
    make: (creative, make, onProgress) =>
      new Promise<MadeFile>((done, fail) => {
        const id = `${Date.now()}-${Math.random()}`;
        const job: Job = {
          message: JSON.stringify({ make, id, creative }),
          done,
          fail,
          onProgress,
          timer: quiet(id),
        };
        jobs.current.set(id, job);
        if (ready.current) ask(job);
        else setOn(true);
      }),
  }));

  const hear = async (text: string) => {
    const m = JSON.parse(text) as Note;
    if (m.ready) {
      ready.current = true;
      return jobs.current.forEach(ask);
    }
    const job = jobs.current.get(m.id ?? '');
    if (!job) return;
    if (m.progress !== undefined) {
      clearTimeout(job.timer);
      job.timer = quiet(m.id!);
      return job.onProgress?.(m.progress);
    }
    end(m.id!);
    if (m.error || !m.data) return job.fail(new Error(m.error ?? 'The file wasn’t made'));
    try {
      const raw = atob(m.data.slice(m.data.indexOf(',') + 1));
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const uri = await writeCacheFile(m.name!, bytes);
      job.done({ uri, name: m.name!, type: m.type!.split(';')[0]!, size: bytes.length });
    } catch (e) {
      job.fail(e as Error);
    }
  };
  if (!on) return null;
  return (
    // On the screen but not to be seen: phones pause pages that are off it.
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: 0, top: 0, width: 360, height: 480, opacity: 0.01 }}
    >
      <WebView
        ref={web}
        source={{ uri: address }}
        originWhitelist={['http://*', 'https://*']}
        onShouldStartLoadWithRequest={(r) =>
          r.url === address || r.url === 'about:blank' || r.url === 'about:srcdoc'
        }
        setSupportMultipleWindows={false}
        mediaPlaybackRequiresUserAction={false}
        incognito
        onMessage={(e) => void hear(e.nativeEvent.data)}
        onError={failAll}
        onHttpError={failAll}
        onContentProcessDidTerminate={failAll}
        onRenderProcessGone={failAll}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
});
