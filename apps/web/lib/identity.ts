'use client';
import * as React from 'react';
import {
  profileMediaKind,
  type CoverFraming,
  type MyRichProfile,
  type ProfileMode,
  type ProfileWriterResponse,
  type RichProfile,
  type SkillEndorsement,
  type UploadTicket,
} from '@sampledge/contracts';
import { apiRequest, apiUpload } from './api';
import { useAuth } from './auth';

/**
 * CareerSpace + SocialSphere on the web (docs/identity.md). A visitor's last choice on a profile
 * is kept for this browser tab session, so a refresh keeps the mode they were reading; a new
 * visit lands on the owner's default.
 */
const key = (userId: string) => `sampconnect.profileMode:${userId}`;

export function useProfileMode(p: RichProfile | null): [ProfileMode, (m: ProfileMode) => void] {
  const landing = p?.identity?.landing ?? 'social';
  const [mode, setMode] = React.useState<ProfileMode>(() => {
    if (!p) return landing;
    try {
      const v = sessionStorage.getItem(key(p.userId));
      if (v === 'career' || v === 'social') return v;
    } catch {
      /* ignore */
    }
    return landing;
  });
  const userId = p?.userId ?? null;
  React.useEffect(() => {
    if (!userId) return;
    try {
      const v = sessionStorage.getItem(key(userId));
      setMode(v === 'career' || v === 'social' ? v : landing);
    } catch {
      setMode(landing);
    }
    // Only when the profile changes, not on every refresh of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  const set = React.useCallback(
    (m: ProfileMode) => {
      setMode(m);
      if (!userId) return;
      try {
        sessionStorage.setItem(key(userId), m);
      } catch {
        /* ignore */
      }
    },
    [userId],
  );
  return [mode, set];
}

/** Uploads a CareerSpace file (project picture, video, document, company logo). */
export function useProfileUpload() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (file: File) => {
      const token = await getAccessToken();
      const t = await apiRequest<UploadTicket>('POST', '/v1/me/profile/uploads', {
        token,
        body: { fileName: file.name || 'file', mimeType: file.type, sizeBytes: file.size },
      });
      await apiUpload('PUT', t.uploadUrl, file, token);
      await apiRequest('POST', `/v1/uploads/${t.uploadId}/complete`, { token });
      return {
        attachmentId: t.uploadId,
        kind: profileMediaKind(file.type),
        name: file.name || null,
        url: URL.createObjectURL(file),
      };
    },
    [getAccessToken],
  );
}

/** Endorse or un-endorse one of someone's skills; answers their new endorsement list. */
export function useEndorse(userId: string) {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (skill: string, on: boolean) =>
      on
        ? apiRequest<SkillEndorsement[]>('PUT', `/v1/me/endorsements/${userId}`, {
            token: await getAccessToken(),
            body: { skill },
          })
        : apiRequest<SkillEndorsement[]>(
            'DELETE',
            `/v1/me/endorsements/${userId}/${encodeURIComponent(skill)}`,
            { token: await getAccessToken() },
          ),
    [getAccessToken, userId],
  );
}

/** A photo just for one mode, or back to the main photo. */
export function useModePhoto() {
  const { getAccessToken } = useAuth();
  return {
    set: async (mode: ProfileMode, image: Blob) =>
      apiUpload<MyRichProfile>('PUT', `/v1/me/mode-photo/${mode}`, image, await getAccessToken()),
    remove: async (mode: ProfileMode) =>
      apiRequest<MyRichProfile>('DELETE', `/v1/me/mode-photo/${mode}`, {
        token: await getAccessToken(),
      }),
  };
}

/** A cover just for one side (whole picture + framing), or back to the main cover. */
export function useModeBanner() {
  const { getAccessToken } = useAuth();
  return {
    set: async (mode: ProfileMode, image: Blob, f: CoverFraming) =>
      apiUpload<MyRichProfile>(
        'PUT',
        `/v1/me/mode-banner/${mode}?x=${f.x}&y=${f.y}&zoom=${f.zoom}&fit=${f.fit}`,
        image,
        await getAccessToken(),
      ),
    remove: async (mode: ProfileMode) =>
      apiRequest<MyRichProfile>('DELETE', `/v1/me/mode-banner/${mode}`, {
        token: await getAccessToken(),
      }),
  };
}

/** AI polish for the About (works when the workspace has an AI model and you may use it). */
export function useProfileWriter() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (text: string, kind: 'career_about' | 'headline' = 'career_about') =>
      apiRequest<ProfileWriterResponse>('POST', '/v1/ai/profile-writer', {
        token: await getAccessToken(),
        body: { kind, text },
      }),
    [getAccessToken],
  );
}
