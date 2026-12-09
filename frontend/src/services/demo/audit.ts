import { load, save } from './store';

/** Auditable trail of agent decisions, tool calls and citizen approvals (PDF §06 "Auditability"). */
export interface AuditEntry {
  id: string;
  at: string;
  kind: 'tool_call' | 'eligibility_check' | 'profile_update' | 'citizen_approval' | 'status_change' | 'document';
  summary: string;
  detail?: string;
}

const KEY = 'audit';
const MAX = 200;

export function logAudit(kind: AuditEntry['kind'], summary: string, detail?: string): void {
  const list = load<AuditEntry[]>(KEY, []);
  list.unshift({ id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString(), kind, summary, detail });
  save(KEY, list.slice(0, MAX));
}

export function getAudit(): AuditEntry[] {
  return load<AuditEntry[]>(KEY, []);
}
