/**
 * Country (and city) from a free-text profile location such as "Pune, India" or "London, UK".
 * Names come from the runtime's ICU data (every ISO 3166 region), plus common short forms.
 */

const ALIASES: Record<string, string> = {
  usa: 'US',
  us: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  america: 'US',
  'united states of america': 'US',
  uk: 'GB',
  'u.k.': 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  'northern ireland': 'GB',
  'great britain': 'GB',
  britain: 'GB',
  uae: 'AE',
  emirates: 'AE',
  'south korea': 'KR',
  korea: 'KR',
  russia: 'RU',
  holland: 'NL',
  bharat: 'IN',
  'czech republic': 'CZ',
  turkey: 'TR',
  'ivory coast': 'CI',
  vietnam: 'VN',
};

/** Well-known cities typed without a country. */
const CITIES: Record<string, string> = {
  mumbai: 'IN',
  delhi: 'IN',
  'new delhi': 'IN',
  bangalore: 'IN',
  bengaluru: 'IN',
  pune: 'IN',
  hyderabad: 'IN',
  chennai: 'IN',
  kolkata: 'IN',
  gurgaon: 'IN',
  gurugram: 'IN',
  noida: 'IN',
  london: 'GB',
  manchester: 'GB',
  'new york': 'US',
  'san francisco': 'US',
  'los angeles': 'US',
  chicago: 'US',
  seattle: 'US',
  boston: 'US',
  toronto: 'CA',
  vancouver: 'CA',
  dubai: 'AE',
  'abu dhabi': 'AE',
  singapore: 'SG',
  sydney: 'AU',
  melbourne: 'AU',
  paris: 'FR',
  berlin: 'DE',
  munich: 'DE',
  amsterdam: 'NL',
  tokyo: 'JP',
  'hong kong': 'HK',
  shanghai: 'CN',
  beijing: 'CN',
  'sao paulo': 'BR',
  'são paulo': 'BR',
  'mexico city': 'MX',
  madrid: 'ES',
  barcelona: 'ES',
  rome: 'IT',
  milan: 'IT',
  dublin: 'IE',
  zurich: 'CH',
  stockholm: 'SE',
  riyadh: 'SA',
  doha: 'QA',
  karachi: 'PK',
  lahore: 'PK',
  dhaka: 'BD',
  colombo: 'LK',
  kathmandu: 'NP',
  nairobi: 'KE',
  lagos: 'NG',
  johannesburg: 'ZA',
  'cape town': 'ZA',
  cairo: 'EG',
};

let byName: Map<string, string> | null = null;
let names: Intl.DisplayNames | null = null;

function table() {
  if (byName) return byName;
  names = new Intl.DisplayNames(['en'], { type: 'region' });
  byName = new Map();
  const A = 'A'.charCodeAt(0);
  for (let i = 0; i < 26; i++)
    for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(A + i, A + j);
      let name: string | undefined;
      try {
        name = names.of(code);
      } catch {
        continue;
      }
      if (!name || name === code || /unknown/i.test(name)) continue;
      byName.set(name.toLowerCase(), code);
      // "Hong Kong SAR China" → also "Hong Kong".
      const short = name.replace(/\s+(SAR|S\.A\.R\.).*$/i, '').toLowerCase();
      if (!byName.has(short)) byName.set(short, code);
    }
  for (const [k, v] of Object.entries(ALIASES)) byName.set(k, v);
  return byName;
}

export function countryName(code: string): string {
  table();
  return names!.of(code) ?? code;
}

const clean = (s: string) => s.trim().toLowerCase().replace(/[()]/g, '').replace(/\s+/g, ' ');

export function countryOf(
  location: string,
): { code: string; name: string; city: string | null } | null {
  const t = table();
  const parts = location
    .split(/[,|/·•-]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  // Most people write "City, Region, Country": try from the end.
  for (let i = parts.length - 1; i >= 0; i--) {
    const code = t.get(clean(parts[i]!));
    if (code) {
      const city = i > 0 ? titleCase(parts[0]!) : null;
      return { code, name: countryName(code), city };
    }
  }
  const city = clean(parts[0]!);
  const code = CITIES[city];
  if (code) return { code, name: countryName(code), city: titleCase(parts[0]!) };
  return null;
}

function titleCase(s: string) {
  return s
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 2 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ')
    .slice(0, 60);
}
