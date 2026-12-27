import type {
  CardInsights,
  InsightRange,
  MyCard,
  ScannedCard,
  UpdateCardSettings,
} from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { useApp, useWorkspace } from '../../state/AppProvider';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Your card, cached for offline, live across your devices. */
export function useMyCard() {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [card, setCard] = useState<MyCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (cachedOnly = false) => {
      try {
        const c = await engine.scanCard({ cachedOnly });
        // An empty phone copy says nothing yet: the server's answer is still on its way.
        if (!c && cachedOnly) return;
        setCard(c);
        setError(c ? null : 'Your card needs a connection the first time.');
        setLoading(false);
      } catch (e) {
        setError(errText(e));
        setLoading(false);
      }
    },
    [engine],
  );

  useEffect(() => {
    void load();
    return engine.events.on('scanProfile', (e) => {
      if (!e.area || e.area === 'card') void load(true).then(() => load());
    });
  }, [engine, load, engineState?.networkUp]);

  const update = useCallback(
    async (patch: UpdateCardSettings) => {
      await engine.updateScanCard(patch);
      await load(true);
    },
    [engine, load],
  );

  return { card, loading, error, reload: load, update };
}

export function useInsights(range: InsightRange) {
  const { engine } = useWorkspace();
  const [data, setData] = useState<CardInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setData(await engine.scanInsights(range));
    setLoading(false);
  }, [engine, range]);
  useEffect(() => {
    setLoading(true);
    void load();
    return engine.events.on('scanProfile', (e) => {
      if (!e.area || e.area === 'insights') void load();
    });
  }, [engine, load]);
  return { data, loading, reload: load };
}

export function useScanned() {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [items, setItems] = useState<ScannedCard[] | null>(null);
  const load = useCallback(async () => setItems(await engine.scannedCards()), [engine]);
  useEffect(() => {
    void load();
    return engine.events.on('scanProfile', (e) => {
      if (!e.area || e.area === 'scanned') void load();
    });
  }, [engine, load, engineState?.networkUp]);
  return { items, reload: load };
}
