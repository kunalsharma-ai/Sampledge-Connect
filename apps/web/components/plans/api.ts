'use client';
import * as React from 'react';
import type {
  ConfigDraft,
  ConfigDraftAdd,
  ConfigView,
  PlatformIntegrationHealth,
  SaveSectionLayoutRequest,
  SectionLayoutView,
  AccountEntitlements,
  AddOn,
  AddOnInput,
  AllocationHistoryPage,
  CatalogueFeature,
  EmergencySwitchRequest,
  FeatureBulkRequest,
  FeatureBulkResult,
  FeatureControlDetail,
  FeatureControlView,
  FeatureInput,
  FeatureRules,
  MyEntitlements,
  PlanEntitlementsInput,
  StudioPlan,
  WorkspaceEntitlementsView,
} from '@sampledge/contracts';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Feature catalogue, plan studio, add-ons and overrides (docs/entitlements.md). */
export function useEntitlementsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const e = encodeURIComponent;
    return {
      mine: () => req<MyEntitlements>('GET', '/v1/me/entitlements'),
      workspace: () => req<WorkspaceEntitlementsView>('GET', '/v1/admin/entitlements'),
      restrict: (
        subject: 'role' | 'member' | 'group',
        id: string,
        rules: FeatureRules,
        note: string,
      ) =>
        req<WorkspaceEntitlementsView>(
          'PUT',
          `/v1/admin/entitlements/${subject === 'role' ? 'roles' : subject === 'group' ? 'groups' : 'members'}/${e(id)}`,
          { rules, note },
        ),
      history: (before?: string | null) =>
        req<AllocationHistoryPage>(
          'GET',
          `/v1/admin/entitlements/history${before ? `?before=${e(before)}` : ''}`,
        ),
      orgHistory: (tenantId: string, before?: string | null) =>
        req<AllocationHistoryPage>(
          'GET',
          `/v1/platform/orgs/${e(tenantId)}/allocation-history${before ? `?before=${e(before)}` : ''}`,
        ),
      /** Drafts and saved versions (docs/configuration.md). */
      config: () => req<ConfigView>('GET', '/v1/platform/config'),
      addToDraft: (change: ConfigDraftAdd) =>
        req<ConfigDraft>('POST', '/v1/platform/config/draft', change),
      features: () => req<CatalogueFeature[]>('GET', '/v1/platform/features'),
      control: () => req<FeatureControlView>('GET', '/v1/platform/feature-control'),
      controlDetail: (key: string) =>
        req<FeatureControlDetail>('GET', `/v1/platform/feature-control/${e(key)}`),
      controlBulk: (body: FeatureBulkRequest) =>
        req<FeatureBulkResult>('POST', '/v1/platform/feature-control/bulk', body),
      /** Off for everyone at once, or back to exactly what it was. */
      emergency: (body: EmergencySwitchRequest) =>
        req<FeatureControlView>('POST', '/v1/platform/feature-control/emergency', body),
      controlOrder: (keys: string[]) =>
        req<FeatureControlView>('PUT', '/v1/platform/feature-control/order', { keys }),
      /** The menu for everyone, or one client's own on top of it. */
      sections: (tenantId?: string) =>
        req<SectionLayoutView>(
          'GET',
          tenantId ? `/v1/platform/orgs/${e(tenantId)}/sections` : '/v1/platform/sections',
        ),
      integrationHealth: () =>
        req<PlatformIntegrationHealth>('GET', '/v1/platform/integration-health'),
      saveSections: (body: SaveSectionLayoutRequest, tenantId?: string) =>
        req<SectionLayoutView>(
          'PUT',
          tenantId ? `/v1/platform/orgs/${e(tenantId)}/sections` : '/v1/platform/sections',
          body,
        ),
      addFeature: (body: FeatureInput & { key: string }) =>
        req<CatalogueFeature>('POST', '/v1/platform/features', body),
      updateFeature: (key: string, body: FeatureInput) =>
        req<CatalogueFeature>('PUT', `/v1/platform/features/${e(key)}`, body),
      removeFeature: (key: string, permanent = false) =>
        req('DELETE', `/v1/platform/features/${e(key)}${permanent ? '?permanent=true' : ''}`),
      restoreFeature: (key: string) =>
        req<CatalogueFeature>('POST', `/v1/platform/features/${e(key)}/restore`),
      plans: () => req<StudioPlan[]>('GET', '/v1/platform/plans'),
      setPlan: (planId: string, body: PlanEntitlementsInput) =>
        req<StudioPlan>('PUT', `/v1/platform/plans/${e(planId)}/entitlements`, body),
      duplicatePlan: (planId: string) =>
        req<StudioPlan>('POST', `/v1/platform/plans/${e(planId)}/duplicate`),
      deletePlan: (planId: string) => req('DELETE', `/v1/platform/plans/${e(planId)}`),
      addOns: () => req<AddOn[]>('GET', '/v1/platform/addons'),
      saveAddOn: (id: string | null, body: AddOnInput) =>
        id
          ? req<AddOn>('PUT', `/v1/platform/addons/${e(id)}`, body)
          : req<AddOn>('POST', '/v1/platform/addons', body),
      removeAddOn: (id: string) => req('DELETE', `/v1/platform/addons/${e(id)}`),
      org: (tenantId: string) =>
        req<AccountEntitlements>('GET', `/v1/platform/orgs/${e(tenantId)}/entitlements`),
      setOrg: (tenantId: string, rules: FeatureRules, note: string) =>
        req<AccountEntitlements>('PUT', `/v1/platform/orgs/${e(tenantId)}/entitlements`, {
          rules,
          note,
        }),
      setOrgAddOns: (tenantId: string, addOns: { addOnId: string; quantity: number }[]) =>
        req<AccountEntitlements>('PUT', `/v1/platform/orgs/${e(tenantId)}/addons`, { addOns }),
      person: (tenantId: string, userId: string) =>
        req<AccountEntitlements>(
          'GET',
          `/v1/platform/people/${e(tenantId)}/${e(userId)}/entitlements`,
        ),
      setPerson: (tenantId: string, userId: string, rules: FeatureRules, note: string) =>
        req<AccountEntitlements>(
          'PUT',
          `/v1/platform/people/${e(tenantId)}/${e(userId)}/entitlements`,
          { rules, note },
        ),
      setPersonAddOns: (
        tenantId: string,
        userId: string,
        addOns: { addOnId: string; quantity: number }[],
      ) =>
        req<AccountEntitlements>('PUT', `/v1/platform/people/${e(tenantId)}/${e(userId)}/addons`, {
          addOns,
        }),
      setPersonalPlan: (userId: string, planId: string | null, until: string | null = null) =>
        req<AccountEntitlements>('PUT', `/v1/platform/people/${e(userId)}/plan`, {
          planId,
          until,
        }),
    };
  }, [getAccessToken]);
}
export type EntitlementsApi = ReturnType<typeof useEntitlementsApi>;
