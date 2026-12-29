'use client';
import * as React from 'react';
import {
  profileMediaKind,
  type ProfileWriterResponse,
  type SkillEndorsement,
  type UploadTicket,
} from '@sampledge/contracts';
import { apiRequest, apiUpload } from './api';
import { useAuth } from './auth';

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
