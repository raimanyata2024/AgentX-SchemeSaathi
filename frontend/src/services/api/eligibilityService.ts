import { apiClient } from './client';
import { EligibilityResult, BatchEligibilityResponse } from '@/types';
import { loadCatalogue, findScheme } from '../demo/catalogue';
import { evaluateScheme } from '../demo/engine';
import { getDemoProfile } from '../demo/store';
import { logAudit } from '../demo/audit';

export const eligibilityService = {
  async checkEligibility(
    schemeId: string,
    profileOverride?: Record<string, unknown>
  ): Promise<EligibilityResult> {
    if (apiClient.isMockMode()) {
      const scheme = await findScheme(schemeId);
      if (!scheme) throw { code: 'NOT_FOUND', message: `Scheme '${schemeId}' not found.` };
      const result = evaluateScheme(scheme as never, getDemoProfile(), profileOverride);
      logAudit('eligibility_check', `${result.scheme_code}: ${result.result}`, result.explanation);
      return result;
    }
    return apiClient.post<EligibilityResult>('/eligibility/check?include_pending=true', {
      scheme_id: schemeId,
      profile_override: profileOverride,
    });
  },

  async evaluateAll(params?: {
    include_pending?: boolean;
    category?: string;
    profile_override?: Record<string, unknown>;
  }): Promise<BatchEligibilityResponse> {
    if (apiClient.isMockMode()) {
      const profile = getDemoProfile();
      let schemes = await loadCatalogue();
      if (params?.category) schemes = schemes.filter((s) => s.category === params.category);
      if (params?.include_pending === false) schemes = schemes.filter((s) => s.scheme_status === 'active');
      const results = schemes.map((s) => evaluateScheme(s as never, profile, params?.profile_override));
      const eligible = results.filter((r) => r.result === 'eligible').length;
      const ineligible = results.filter((r) => r.result === 'not_eligible').length;
      return {
        total_evaluated: results.length,
        eligible_count: eligible,
        ineligible_count: ineligible,
        unknown_count: results.length - eligible - ineligible,
        results,
      };
    }

    return apiClient.post<BatchEligibilityResponse>('/eligibility/evaluate-all', {
      include_pending: params?.include_pending ?? true,
      category: params?.category,
      profile_override: params?.profile_override,
    });
  },
};
