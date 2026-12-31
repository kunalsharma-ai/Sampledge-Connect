import type { JobBrand } from '@sampledge/contracts';
import type { JobCompanyDoc } from '../database/documents.js';

export const logoUrl = (key: string | null) => (key ? `/v1/jobs/logos/${key}` : null);
/** How a company stands on a card. */
export const brandOf = (c: JobCompanyDoc): JobBrand => ({
  companyId: c._id,
  name: c.name,
  logoUrl: logoUrl(c.logoId),
  verified: !!c.verifiedAt,
  industry: c.industry,
  size: c.size,
  location: c.location,
});
