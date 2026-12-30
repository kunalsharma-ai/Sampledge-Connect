'use client';
import * as React from 'react';
import { CircleCheck, Globe, ImageOff, ImageUp, LoaderCircle, RefreshCw } from 'lucide-react';
import {
  JOB_COMPANY_SIZES,
  JOB_INDUSTRIES,
  JOB_LOGO_MAX_BYTES,
  SaveCompanySchema,
  jobLink,
  type CompanyLook,
  type JobLogo,
  type SaveCompany,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useJobsApi } from '@/lib/jobs';
import { CompanyLogo, Line, PickOne, field, sideBtn, wire } from '../looks';
import type { CompanyDraft } from './form';

export const toCompany = (c: CompanyDraft): SaveCompany => ({
  name: c.name,
  website: c.website,
  industry: c.industry as SaveCompany['industry'],
  size: (c.size || null) as SaveCompany['size'],
  location: c.location,
  about: c.about,
  linkedin: c.linkedin,
  email: c.email,
  logoId: c.logoId,
});
export function companyProblems(c: CompanyDraft): Record<string, string> {
  const r = SaveCompanySchema.safeParse(toCompany(c));
  const out: Record<string, string> = {};
  for (const i of r.success ? [] : r.error.issues) out[`co-${String(i.path[0])}`] ??= i.message;
  return out;
}

/**
 * The company once, for every job (docs/jobs.md → Companies). Typing the website is enough: its logo,
 * name and a few words come from there and wait to be confirmed.
 */
export function CompanyForm({
  value: c,
  onChange,
  errors,
}: {
  value: CompanyDraft;
  onChange: (patch: Partial<CompanyDraft>) => void;
  errors: Record<string, string>;
}) {
  const { call, upload } = useJobsApi();
  const [state, setState] = React.useState<'idle' | 'busy' | 'none' | 'found'>('idle');
  const [wrong, setWrong] = React.useState<string | null>(null);
  const looked = React.useRef(c.website && c.logoFrom ? (jobLink(c.website) ?? '') : '');
  const latest = React.useRef(c);
  latest.current = c;
  const change = React.useRef(onChange);
  change.current = onChange;

  const look = React.useCallback(
    async (again = false) => {
      const website = jobLink(latest.current.website);
      if (!website || (!again && looked.current === website)) return;
      looked.current = website;
      setState('busy');
      setWrong(null);
      try {
        const r = await call<CompanyLook>('POST', '/companies/look', { website });
        // Somebody typed another address meanwhile.
        if (jobLink(latest.current.website) !== website) return;
        const now = latest.current;
        change.current({
          ...(r.logo && (again || (now.logoFrom !== 'upload' && now.logoFrom !== 'none'))
            ? { logoId: r.logo.logoId, logoUrl: r.logo.url, logoFrom: 'site' as const }
            : !r.logo && now.logoFrom === 'site'
              ? { logoId: null, logoUrl: null, logoFrom: null }
              : {}),
          ...(r.name && !now.name.trim() ? { name: r.name } : {}),
          ...(r.about && !now.about.trim() ? { about: r.about } : {}),
        });
        setState(r.logo ? 'found' : 'none');
      } catch (e) {
        setState('none');
        setWrong((e as Error).message);
      }
    },
    [call],
  );
  // When the typing stops.
  React.useEffect(() => {
    if (!jobLink(c.website)) return;
    const id = setTimeout(() => void look(), 900);
    return () => clearTimeout(id);
  }, [c.website, look]);

  const choose = async (f: File | undefined) => {
    if (!f) return;
    setWrong(null);
    if (f.size > JOB_LOGO_MAX_BYTES) return setWrong('This picture is bigger than 1 MB');
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setWrong('Use a PNG, JPG or WebP picture');
    setState('busy');
    try {
      const l = await upload<JobLogo>('/companies/logo', f);
      change.current({ logoId: l.logoId, logoUrl: l.url, logoFrom: 'upload' });
      setState('found');
    } catch (e) {
      setState('idle');
      setWrong((e as Error).message);
    }
  };
  const e = (k: string) => errors[`co-${k}`];
  const input = (
    k: 'name' | 'website' | 'location' | 'linkedin' | 'email',
    max: number,
    more = {},
  ) => (
    <input
      {...wire(`co-${k}`, e(k))}
      value={c[k]}
      maxLength={max}
      onChange={(x) => onChange({ [k]: x.target.value })}
      className={field}
      {...more}
    />
  );
  return (
    <div className="grid min-w-0 gap-4 @min-[560px]/jb:grid-cols-2">
      <Line
        id="co-website"
        label="Website"
        hint="Type it and the logo comes by itself"
        error={e('website')}
      >
        {input('website', 300, {
          inputMode: 'url',
          autoCapitalize: 'none',
          placeholder: 'company.com',
          onBlur: () => void look(),
        })}
      </Line>
      <Line id="co-name" label="Company name" needed error={e('name')}>
        {input('name', 100, { autoComplete: 'organization' })}
      </Line>
      <div
        className="flex flex-wrap items-center gap-4 rounded-2xl bg-surface-sunken p-4 @min-[560px]/jb:col-span-2"
        data-testid="logo-box"
        aria-live="polite"
      >
        <CompanyLogo
          brand={{ logoUrl: c.logoUrl }}
          name={c.name}
          className="size-[68px] rounded-[20px] text-[24px]"
        />
        <div className="min-w-0 flex-1 basis-52">
          <p className="flex items-center gap-2 text-[15px] font-bold text-text">
            {state === 'busy' ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden /> Looking for the logo
              </>
            ) : c.logoFrom === 'site' && c.logoUrl ? (
              <>
                <CircleCheck className="size-[18px] text-success" aria-hidden /> Logo from the
                website
              </>
            ) : c.logoUrl ? (
              'Your logo'
            ) : state === 'none' ? (
              'No logo found on the website'
            ) : (
              'Company logo'
            )}
          </p>
          <p
            className={cn(
              'mt-0.5 text-[13.5px]',
              wrong ? 'font-semibold text-danger' : 'text-text-muted',
            )}
          >
            {wrong ??
              (c.logoFrom === 'site' && c.logoUrl
                ? 'Is this the right one? You can put your own in its place.'
                : 'PNG, JPG or WebP, up to 1 MB. Without one the first letters stand there.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className={cn(
              sideBtn,
              'cursor-pointer focus-within:ring-2 focus-within:ring-ring',
              state === 'busy' && 'pointer-events-none opacity-60',
            )}
          >
            <ImageUp aria-hidden /> {c.logoUrl ? 'Replace' : 'Upload'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              data-testid="logo-file"
              onChange={(x) => {
                void choose(x.target.files?.[0]);
                x.target.value = '';
              }}
            />
          </label>
          {c.logoUrl ? (
            <button
              type="button"
              className={sideBtn}
              onClick={() => {
                onChange({ logoId: null, logoUrl: null, logoFrom: 'none' });
                setState('idle');
              }}
            >
              <ImageOff aria-hidden /> Remove
            </button>
          ) : jobLink(c.website) && state !== 'busy' ? (
            <button type="button" className={sideBtn} onClick={() => void look(true)}>
              {state === 'none' ? <RefreshCw aria-hidden /> : <Globe aria-hidden />}
              {state === 'none' ? 'Try again' : 'From the website'}
            </button>
          ) : null}
        </div>
      </div>
      <Line id="co-industry" label="Industry" needed error={e('industry')}>
        <PickOne
          {...wire('co-industry', e('industry'))}
          from={JOB_INDUSTRIES}
          value={c.industry}
          onChange={(industry) => onChange({ industry })}
        />
      </Line>
      <Line id="co-size" label="How many people work there">
        <PickOne
          {...wire('co-size')}
          from={JOB_COMPANY_SIZES}
          value={c.size}
          empty="Not said"
          onChange={(size) => onChange({ size })}
        />
      </Line>
      <Line id="co-location" label="Where it is" needed error={e('location')}>
        {input('location', 120, { placeholder: 'Pune, India' })}
      </Line>
      <Line
        id="co-email"
        label="Contact e-mail"
        hint="Shown only when you say so in Settings"
        error={e('email')}
      >
        {input('email', 254, { type: 'email', autoComplete: 'email' })}
      </Line>
      <Line id="co-linkedin" label="LinkedIn page" error={e('linkedin')} wide>
        {input('linkedin', 300, {
          inputMode: 'url',
          autoCapitalize: 'none',
          placeholder: 'linkedin.com/company/…',
        })}
      </Line>
      <Line
        id="co-about"
        label="About the company"
        needed
        error={e('about')}
        hint={`${c.about.length.toLocaleString()} of 3,000`}
        wide
      >
        <textarea
          {...wire('co-about', e('about'))}
          rows={5}
          value={c.about}
          maxLength={3000}
          placeholder="What the company does, for whom, and what it is like to work there"
          onChange={(x) => onChange({ about: x.target.value })}
          className={cn(field, 'resize-y py-3 leading-relaxed')}
        />
      </Line>
    </div>
  );
}
