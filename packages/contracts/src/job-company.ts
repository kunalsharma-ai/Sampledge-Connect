import { z } from 'zod';
import { jobLink } from './job-text.js';

/**
 * The company a job is with (docs/jobs.md → Companies): written once by whoever hires, used for every job.
 * It lives in Jobs only and is no workspace and no work profile.
 */

/** The only file anybody can add in Jobs. */
export const JOB_LOGO_MAX_BYTES = 1024 * 1024;
export const JOB_COMPANIES_MAX = 10;

export const JOB_COMPANY_SIZES = {
  '1_10': '1 to 10',
  '11_50': '11 to 50',
  '51_200': '51 to 200',
  '201_500': '201 to 500',
  '501_1000': '501 to 1,000',
  '1001_5000': '1,001 to 5,000',
  '5000_plus': 'More than 5,000',
} as const;
export type JobCompanySize = keyof typeof JOB_COMPANY_SIZES;

export const JOB_INDUSTRIES = [
  'IT and software',
  'Market research',
  'Healthcare',
  'Pharma and life sciences',
  'Finance and banking',
  'Insurance',
  'Education and training',
  'Retail and shops',
  'E-commerce',
  'Manufacturing',
  'Construction and property',
  'Transport and logistics',
  'Travel and hotels',
  'Food and drinks',
  'Media and entertainment',
  'Advertising and marketing',
  'Telecom',
  'Energy',
  'Farming',
  'Consulting',
  'Staffing and recruitment',
  'Government',
  'Charity and social work',
  'Other',
] as const;

const text = (max: number, min = 0) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .refine((v) => v.length >= min, min > 1 ? `Use at least ${min} characters` : 'Fill this in')
    .refine(
      // eslint-disable-next-line no-control-regex
      (v) => !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(v),
      'Use plain text',
    );
const Website = z
  .string()
  .trim()
  .max(300)
  .transform((v, c) => {
    if (!v) return '';
    const url = jobLink(v);
    if (url) return url;
    c.addIssue({ code: 'custom', message: 'Write an address like company.com' });
    return z.NEVER;
  });

export const SaveCompanySchema = z
  .object({
    name: text(100, 2),
    website: Website.default(''),
    industry: z.enum(JOB_INDUSTRIES, { message: 'Choose one' }),
    size: z
      .enum(Object.keys(JOB_COMPANY_SIZES) as [JobCompanySize, ...JobCompanySize[]])
      .nullable()
      .default(null),
    location: text(120, 2),
    about: text(3000, 20),
    linkedin: Website.refine(
      (v) => !v || /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/./i.test(v),
      'Write the address of the company on LinkedIn',
    ).default(''),
    /** Shown on a job only when that job says so. */
    email: z.union([z.literal(''), z.email('Write an e-mail address').max(254)]).default(''),
    /** From "look on the website" or an upload; null: the first letters are shown. */
    logoId: z.string().max(40).nullable().default(null),
  })
  .strict();
export type SaveCompany = z.input<typeof SaveCompanySchema>;

/** POST /v1/jobs/companies/look */
export const LookCompanySchema = z
  .object({ website: Website.refine((v) => !!v, 'Write the website') })
  .strict();
export interface JobLogo {
  logoId: string;
  url: string;
}
/** What the company's own website says about itself. Nothing is saved until the person does. */
export interface CompanyLook {
  website: string;
  logo: JobLogo | null;
  name: string | null;
  about: string | null;
}

/** How a company stands on a job. */
export interface JobBrand {
  companyId: string;
  name: string;
  logoUrl: string | null;
  /** Checked by our team, never because there is a website or a logo. */
  verified: boolean;
  industry: string;
  size: JobCompanySize | null;
  location: string;
}
export interface JobCompany extends JobBrand {
  website: string;
  about: string;
  linkedin: string;
  email: string;
  logoId: string | null;
  /** Jobs that are open now. */
  openJobs: number;
}
