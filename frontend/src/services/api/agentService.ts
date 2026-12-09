import { apiClient } from './client';
import {
  AgentResponse,
  ConversationSummary,
  PersistedConversationResponse,
} from '@/types';
import { demoChat } from '../demo/agent';

export const agentService = {
  async listConversations(): Promise<{ conversations: ConversationSummary[] }> {
    if (apiClient.isMockMode()) {
      return Promise.resolve({ conversations: [] });
    }
    return apiClient.get<{ conversations: ConversationSummary[] }>('/agent/conversations');
  },

  async getConversation(conversationId: string): Promise<PersistedConversationResponse> {
    if (apiClient.isMockMode() || !conversationId) {
      return Promise.resolve({
        conversation_id: conversationId || '',
        active_scheme_code: null,
        workflow_step: 'TALK',
        turns: [],
        state: {},
      });
    }
    return apiClient.get<PersistedConversationResponse>(
      `/agent/conversations/${encodeURIComponent(conversationId)}`
    );
  },

  async sendMessage(
    message: string,
    conversationId?: string,
    language: string = 'auto',
    options?: {
      scheme_id?: string;
      workflow_step?: string;
      form_action?: string;
      form_data?: any;
      expected_version?: number;
      expected_hash?: string;
      idempotency_key?: string;
      official_reference_number?: string;
    }
  ): Promise<AgentResponse> {
    if (apiClient.isMockMode()) {
      // Small think-time so the UI shows its typing state, without the old multi-second waits.
      await new Promise((r) => setTimeout(r, 350));
      return demoChat(message, conversationId, language, options);
    }

    return apiClient.post<AgentResponse>('/agent/chat', {
      conversation_id: conversationId || null,
      message,
      language,
      scheme_id: options?.scheme_id,
      workflow_step: options?.workflow_step,
      form_action: options?.form_action,
      form_data: options?.form_data,
      expected_version: options?.expected_version,
      expected_hash: options?.expected_hash,
      idempotency_key: options?.idempotency_key,
      official_reference_number: options?.official_reference_number,
    });
  },
};
