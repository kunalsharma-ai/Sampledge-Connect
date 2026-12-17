import { describe, expect, it } from 'vitest';
import {
  MarketingTemplateSchema,
  fillVariables,
  localMoment,
  maskAddress,
  normalizePhone,
  parseCsv,
  readContactCsv,
  toPositional,
} from './marketing.js';

describe('marketing helpers', () => {
  it('reads CSV with quotes, commas, new lines and a BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi""\nthere"\n\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"\nthere'],
    ]);
  });

  it('turns rows into contacts with reasons for bad rows', () => {
    const r = readContactCsv(
      'Full name,E-mail,Mobile,Time zone,Shoe\nPriya,PRIYA@X.COM,0091 98765 43210,Asia/Kolkata,6\nBad,,12,,\nZone,z@x.com,,Mars/Base,',
    );
    expect(r.contacts).toEqual([
      expect.objectContaining({
        name: 'Priya',
        email: 'priya@x.com',
        phone: '+919876543210',
        timezone: 'Asia/Kolkata',
        customFields: { Shoe: '6' },
      }),
    ]);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4]);
  });

  it('numbers WhatsApp variables in order of first use', () => {
    expect(toPositional('Hi {{first_name}}, {{business_name}} says hi {{first_name}}')).toEqual({
      text: 'Hi {{1}}, {{2}} says hi {{1}}',
      order: ['first_name', 'business_name'],
    });
    expect(
      fillVariables('Hi {{first_name}} from {{custom.Store}}', { 'custom.Store': 'Pune' }, 'there'),
    ).toBe('Hi there from Pune');
  });

  it('rejects unknown variables and channel rules', () => {
    expect(
      MarketingTemplateSchema.safeParse({ name: 'a', channel: 'email', body: 'x' }).success,
    ).toBe(false);
    expect(
      MarketingTemplateSchema.safeParse({ name: 'a', channel: 'sms', body: 'Hi {{nick}}' }).success,
    ).toBe(false);
    expect(
      MarketingTemplateSchema.safeParse({ name: 'a', channel: 'sms', body: 'Hi {{name}}' }).success,
    ).toBe(true);
  });

  it('finds the moment a wall-clock time happens in a time zone', () => {
    expect(localMoment('2026-12-20', '10:00', 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-20T04:30:00.000Z',
    );
    expect(localMoment('2026-07-01', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-07-01T13:00:00.000Z',
    );
    expect(localMoment('2026-12-20', '09:00', 'Pacific/Kiritimati').toISOString()).toBe(
      '2026-12-19T19:00:00.000Z',
    );
  });

  it('masks addresses and normalises phones', () => {
    expect(maskAddress('priya@example.com')).toBe('pr•••@example.com');
    expect(maskAddress('+919876543210')).toBe('+9198•••••210');
    expect(normalizePhone('+1 (415) 555-0100')).toBe('+14155550100');
    expect(normalizePhone('12345')).toBeNull();
  });
});
