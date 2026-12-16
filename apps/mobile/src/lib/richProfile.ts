import {
  socialSide,
  EMPTY_PROFILE_SECTIONS,
  sectionsPatch,
  sectionsProblem,
  sortExperience,
  type ProfileSections,
  type MyRichProfile,
  type SocialAccount,
  type UpdateRichProfile,
} from '@sampledge/contracts';

export interface Draft {
  displayName: string;
  headline: string;
  pronouns: string;
  bio: string;
  moodEmoji: string;
  moodText: string;
  phone: string;
  location: string;
  bDay: string;
  bMonth: string;
  bYear: string;
  showYear: boolean;
  /** In the order people see them. */
  socials: SocialAccount[];
  /** Work, education, skills, languages, websites, personal details and interests. */
  sections: ProfileSections;
}

export function draftOf(p: MyRichProfile): Draft {
  const socials = p.socials.map((s) => ({ ...s }));
  return {
    displayName: p.displayName,
    headline: p.headline ?? '',
    pronouns: p.pronouns ?? '',
    bio: p.bio ?? '',
    moodEmoji: p.mood?.emoji ?? '',
    moodText: p.mood?.text ?? '',
    phone: p.phone ?? '',
    location: p.location ?? '',
    bDay: p.birthday ? String(p.birthday.day) : '',
    bMonth: p.birthday ? String(p.birthday.month) : '',
    bYear: p.birthday?.year ? String(p.birthday.year) : '',
    showYear: p.birthday?.showYear ?? false,
    socials,
    sections: { ...EMPTY_PROFILE_SECTIONS, ...p.sections },
  };
}

/** The PATCH body for what changed; a birthday problem comes back as text. */
export function richChanges(p: MyRichProfile, d: Draft): UpdateRichProfile | string {
  const s = draftOf(p);
  const body: UpdateRichProfile = {};
  for (const k of ['displayName', 'headline', 'pronouns', 'bio', 'phone', 'location'] as const)
    if (d[k].trim() !== s[k].trim()) (body as Record<string, string>)[k] = d[k].trim();
  if (body.displayName === '') return 'Your name cannot be empty.';
  if (d.moodEmoji !== s.moodEmoji || d.moodText !== s.moodText)
    body.mood = d.moodEmoji ? { emoji: d.moodEmoji, text: d.moodText.trim() || null } : null;
  if (
    d.bDay !== s.bDay ||
    d.bMonth !== s.bMonth ||
    d.bYear !== s.bYear ||
    d.showYear !== s.showYear
  ) {
    if (!d.bDay && !d.bMonth) body.birthday = null;
    else {
      const day = Number(d.bDay);
      const month = Number(d.bMonth);
      const year = d.bYear ? Number(d.bYear) : null;
      const date = new Date(Date.UTC(year ?? 2000, month - 1, day));
      if (!day || !month || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
        return 'That birthday is not a real date.';
      if (year !== null && (year < 1900 || year > new Date().getFullYear()))
        return 'Check the birth year.';
      body.birthday = { day, month, year, showYear: d.showYear && year !== null };
    }
  }
  const clean = (list: SocialAccount[]) =>
    list
      .filter((x) => x.value.trim())
      .map((x) => ({
        network: x.network,
        value: x.value.trim(),
        side: socialSide(x),
        audience: x.audience ?? 'everyone',
        label: x.network === 'custom' ? x.label?.trim() || null : null,
        description: x.description?.trim() || null,
      }));
  if (JSON.stringify(clean(d.socials)) !== JSON.stringify(clean(s.socials)))
    body.socials = clean(d.socials);
  const sections = sectionsPatch(s.sections, d.sections);
  const problem = sectionsProblem(sections);
  if (problem) return problem;
  Object.assign(body, sections);
  return body;
}

/** Your rich profile with edits not yet sent applied on top (what you will see once they land). */
export function applyRichPatch(p: MyRichProfile, patch: UpdateRichProfile): MyRichProfile {
  const out: MyRichProfile = { ...p };
  const text = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);
  if (patch.displayName !== undefined) out.displayName = patch.displayName;
  for (const k of ['headline', 'bio', 'pronouns', 'location', 'phone'] as const) {
    const v = text(patch[k]);
    if (v !== undefined) out[k] = v;
  }
  if (patch.mood !== undefined) out.mood = patch.mood ?? null;
  if (patch.birthday !== undefined) out.birthday = patch.birthday ?? null;
  if (patch.socials !== undefined) out.socials = patch.socials;
  if (patch.bannerFraming && out.bannerFraming)
    out.bannerFraming = { ...out.bannerFraming, ...patch.bannerFraming };
  const sections = { ...EMPTY_PROFILE_SECTIONS, ...p.sections };
  let touched = false;
  for (const k of Object.keys(EMPTY_PROFILE_SECTIONS) as (keyof ProfileSections)[]) {
    const v = (patch as Record<string, unknown>)[k];
    if (v === undefined) continue;
    (sections as unknown as Record<string, unknown>)[k] = v;
    touched = true;
  }
  if (touched) out.sections = { ...sections, experience: sortExperience(sections.experience) };
  if (patch.privacy && out.privacy) out.privacy = { ...out.privacy, ...patch.privacy };
  if (patch.visibility && out.visibility)
    out.visibility = { ...out.visibility, ...patch.visibility };
  if (patch.modes && out.modes)
    out.modes = {
      ...out.modes,
      defaultMode: patch.modes.defaultMode ?? out.modes.defaultMode,
      photo: { ...out.modes.photo, ...(patch.modes.photo ?? {}) },
      link: { ...out.modes.link, ...(patch.modes.link ?? {}) },
      look: { ...out.modes.look, ...(patch.modes.look ?? {}) },
    };
  return out;
}
