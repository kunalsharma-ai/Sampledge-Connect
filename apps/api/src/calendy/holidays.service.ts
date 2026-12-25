import { Injectable } from '@nestjs/common';
import { COUNTRY_CODES, type WorldHoliday, type WorldHolidays } from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import { CalendarPolicyService } from './calendar-policy.service.js';

const SOURCE = 'date-holidays (open data, CC BY-SA)';
const MAX_CACHED = 400;

/**
 * Public holidays and observances of each country, from the open date-holidays tables that ship
 * with the server: no outside service is asked. Each entry says which country it is for, because
 * no two countries keep the same calendar. SampConnect can switch it off in the console.
 */
@Injectable()
export class HolidaysService {
  private readonly cache = new Map<string, WorldHoliday[]>();
  private lib: Promise<typeof import('date-holidays').default> | null = null;

  constructor(private readonly policy: CalendarPolicyService) {}

  private async year(country: string, year: number): Promise<WorldHoliday[]> {
    const key = `${country}:${year}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    // The tables are a few MB: loaded the first time somebody looks.
    this.lib ??= import('date-holidays').then((m) => m.default);
    const Holidays = await this.lib;
    const h = new Holidays(country);
    const items = (h.getHolidays(year) || []).map((x) => ({
      date: x.date.slice(0, 10),
      days: Math.max(1, Math.round((x.end.getTime() - x.start.getTime()) / 86_400_000)),
      name: x.name,
      type: x.type as WorldHoliday['type'],
      country,
    }));
    if (this.cache.size >= MAX_CACHED) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, items);
    return items;
  }

  async list(countries: string[], from: string, to: string): Promise<WorldHolidays> {
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const wanted = [...new Set(countries)].filter((c) => COUNTRY_CODES.includes(c)).slice(0, 8);
    const years = [Number(from.slice(0, 4)), Number(to.slice(0, 4))] as const;
    if (!day.test(from) || !day.test(to) || to < from || years[1] - years[0] > 1)
      throw new AppError('VALIDATION_FAILED', 'Choose a period of up to a year');
    if (!(await this.policy.platform()).holidays) return { items: [], off: true, source: SOURCE };
    const items: WorldHoliday[] = [];
    for (const c of wanted)
      for (let y = years[0]; y <= years[1]; y++)
        items.push(...(await this.year(c, y)).filter((h) => h.date >= from && h.date <= to));
    items.sort((a, b) => a.date.localeCompare(b.date) || a.country.localeCompare(b.country));
    return { items, off: false, source: SOURCE };
  }
}
