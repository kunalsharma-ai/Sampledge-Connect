import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import {
  EARTH_FEEDS,
  EARTH_LAYERS,
  EARTH_WIDTHS,
  earthDays,
  earthPictureUrl,
  readEonet,
  readQuakes,
  type EarthEvent,
  type EarthFeedId,
  type EarthLayerId,
  type EarthNow,
  type EarthWidth,
} from '@sampledge/contracts';
import { notFound } from '../common/errors.js';
import { safeFetch } from '../link-previews/safe-fetch.js';
import { pictureType } from './news-picture.js';

/** After a failure a service is left alone for this long. */
const REST_MS = 60_000;
/** Somebody waits at most this long for reports; what comes later is there for the next look. */
const WAIT_MS = 8_000;
const FEED_MOST = 6_000_000;
const PICTURE_MOST = 12_000_000;
/**
 * A picture of nothing at all is smaller than this: that day is not there yet. Measured 31 Dec 2026:
 * empty 8 KB and 33 KB (photo 49 KB), with something in it from 180 KB at the small size.
 */
const EMPTY: Record<EarthWidth, number> = { 2048: 20_000, 4096: 80_000 };
/** How long a picture of an older day is good, before the newer day is asked for again. */
const OLDER_MS = 3 * 3_600_000;

const READ: Record<EarthFeedId, (json: unknown) => EarthEvent[]> = { usgs: readQuakes, eonet: readEonet }; // prettier-ignore
interface Feed {
  events: EarthEvent[];
  at: number;
  tried: number;
  ok: boolean;
  running: Promise<void> | null;
}
export interface EarthPicture {
  data: Buffer;
  type: string;
  /** The day it shows. */
  day: string;
}

/**
 * What happens on Earth now (docs/learning-hub.md → Earth Explorer). Asked for when somebody looks,
 * then kept in this server's memory: the services get one request for everybody, and nothing about a
 * person leaves the server.
 */
@Injectable()
export class LearnEarthService implements OnApplicationShutdown {
  private readonly log = new Logger('LearnEarth');
  private readonly feeds = new Map<EarthFeedId, Feed>();
  private readonly pictures = new Map<string, EarthPicture & { until: number }>();
  private readonly fetching = new Map<string, Promise<EarthPicture | null>>();
  private readonly failed = new Map<string, number>();

  /** Replaced in tests: nothing on the internet is opened there. */
  fetch = async (url: string, maxBytes: number, accept: string): Promise<Buffer> => {
    const host = new URL(url).hostname;
    const r = await safeFetch(url, { maxBytes, timeoutMs: 40_000, accept, allow: (h) => h === host }); // prettier-ignore
    if (r.status !== 200) throw new Error(`${host} answered ${r.status}`);
    if (r.body.length >= maxBytes) throw new Error(`The answer of ${host} is too big`);
    return r.body;
  };

  onApplicationShutdown() {
    this.feeds.clear();
    this.pictures.clear();
  }

  async now(): Promise<EarthNow> {
    const ids = Object.keys(EARTH_FEEDS) as EarthFeedId[];
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.all(ids.map((id) => this.refresh(id))),
      new Promise((ok) => (timer = setTimeout(ok, WAIT_MS))),
    ]);
    clearTimeout(timer);
    const one = (id: EarthFeedId) => {
      const f = this.feed(id);
      return { at: f.at ? new Date(f.at).toISOString() : null, ok: f.ok };
    };
    return {
      events: ids.flatMap((id) => this.feed(id).events),
      feeds: { usgs: one('usgs'), eonet: one('eonet') },
    };
  }
  private feed(id: EarthFeedId): Feed {
    let f = this.feeds.get(id);
    if (!f) this.feeds.set(id, (f = { events: [], at: 0, tried: 0, ok: true, running: null }));
    return f;
  }
  private refresh(id: EarthFeedId): Promise<void> {
    const f = this.feed(id);
    if (f.running) return f.running;
    const now = Date.now();
    if (now - f.at < EARTH_FEEDS[id].every || (!f.ok && now - f.tried < REST_MS))
      return Promise.resolve();
    f.tried = now;
    f.running = this.fetch(EARTH_FEEDS[id].url, FEED_MOST, 'application/json')
      .then((b) => {
        f.events = READ[id](JSON.parse(b.toString('utf8')));
        f.at = Date.now();
        f.ok = true;
      })
      .catch((e: unknown) => {
        f.ok = false;
        // Earthquakes of yesterday are not "now": reports that are far too old are let go.
        if (Date.now() - f.at > 24 * 3_600_000) f.events = [];
        this.log.warn(`${EARTH_FEEDS[id].name}: ${(e as Error).message}`);
      })
      .finally(() => (f.running = null));
    // Old reports are shown at once while new ones are on their way.
    return f.at ? Promise.resolve() : f.running;
  }

  async picture(layer: string, width: unknown): Promise<EarthPicture> {
    const id = Object.hasOwn(EARTH_LAYERS, layer) ? (layer as EarthLayerId) : null;
    const w = EARTH_WIDTHS.find((x) => String(x) === String(width ?? EARTH_WIDTHS[0]));
    if (!id || !w) throw notFound('Picture');
    const key = `${id}:${w}`;
    const have = this.pictures.get(key);
    if (have && have.until > Date.now()) return have;
    if (Date.now() - (this.failed.get(key) ?? 0) > REST_MS) {
      let run = this.fetching.get(key);
      if (!run) {
        run = this.newest(id, w).finally(() => this.fetching.delete(key));
        this.fetching.set(key, run);
      }
      const p = await run;
      if (p) return p;
    }
    // Better the last one, with its date, than none.
    if (have) return have;
    throw notFound('Picture');
  }
  private async newest(id: EarthLayerId, width: EarthWidth): Promise<EarthPicture | null> {
    const { layers, type } = EARTH_LAYERS[id];
    const days = earthDays(Date.now());
    const key = `${id}:${width}`;
    for (const day of days)
      for (const layer of layers)
        try {
          const data = await this.fetch(earthPictureUrl(layer, day, width), PICTURE_MOST, `image/${type}`);
          const found = pictureType(data);
          // Its errors come as text, with status 200.
          if (found !== `image/${type}` || data.length < EMPTY[width]) continue;
          const p = { data, type: found, day };
          const midnight = Date.parse(days[0]!) + 2 * 86_400_000;
          this.pictures.set(key, { ...p, until: day === days[0] ? midnight : Date.now() + OLDER_MS });
          return p;
        } catch (e) {
          this.log.warn(`${layer} ${day}: ${(e as Error).message}`);
          // The service itself is not there: more days would only take longer.
          this.failed.set(key, Date.now());
          return null;
        }
    this.failed.set(key, Date.now());
    return null;
  } // prettier-ignore
}
