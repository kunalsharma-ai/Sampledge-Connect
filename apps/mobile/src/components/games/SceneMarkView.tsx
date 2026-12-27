import type { SceneMark } from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useApp } from '../../state/AppProvider';
import { Text } from '../Text';

const seen = new Map<string, string>();

/** A logo, whole or partly covered (Logo Challenge). The drawing comes from the server's files. */
export function SceneMarkView({ mark }: { mark: SceneMark }) {
  const { session } = useApp();
  const url = `${(session?.serverUrl ?? '').replace(/\/+$/, '')}${mark.src}`;
  const [xml, setXml] = useState<string | null>(seen.get(url) ?? null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    setXml(seen.get(url) ?? null);
    if (seen.has(url)) return;
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error('logo'))))
      .then((x) => {
        if (!x.startsWith('<svg')) throw new Error('logo');
        seen.set(url, x);
        if (live) setXml(x);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [url, tries]);
  const size = Math.min(useWindowDimensions().width * 0.62, 260);
  const pad = 26;
  const box = size - pad * 2;
  const side = mark.cover?.side ?? 1;
  return (
    <View
      accessible={!failed}
      accessibilityRole="image"
      accessibilityLabel={mark.alt}
      testID="scene-mark"
      style={{
        width: size,
        height: size,
        padding: pad,
        borderRadius: 28,
        overflow: 'hidden',
        backgroundColor: mark.bg,
        alignSelf: 'center',
      }}
    >
      {failed ? (
        <Pressable
          onPress={() => setTries((n) => n + 1)}
          accessibilityRole="button"
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: '#64748B', textAlign: 'center' }}>
            The logo didn’t load. Tap to try again.
          </Text>
        </Pressable>
      ) : (
        <View style={{ width: box, height: box }}>
          {xml ? (
            <SvgXml
              xml={xml.replace(/fill="#[0-9A-Fa-f]{6}"/, `fill="${mark.color}"`)}
              width={box}
              height={box}
            />
          ) : null}
          {mark.gaps?.map((g, i) => (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: (g.x - g.r) * box,
                top: (g.y - g.r) * box,
                width: g.r * 2 * box,
                height: g.r * 2 * box,
                borderRadius: g.r * box,
                backgroundColor: mark.bg,
              }}
            />
          ))}
          {mark.cover?.cells.map((k) => (
            <View
              key={k}
              style={{
                position: 'absolute',
                left: ((k % side) * box) / side,
                top: (Math.floor(k / side) * box) / side,
                width: box / side,
                height: box / side,
                borderWidth: 0.5,
                borderColor: '#FFFFFF33',
                backgroundColor: '#5B4BD6',
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}
