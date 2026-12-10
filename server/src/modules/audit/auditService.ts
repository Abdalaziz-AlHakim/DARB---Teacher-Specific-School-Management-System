import type { Knex } from 'knex';
import type { Tx } from '../../kernel/txManager.js';
import { getDb } from '../../kernel/db.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';

export interface AuditEntry {
  actorId: number | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  reason?: string | null;
  requestId: string;
}

export interface AuditFilter {
  page: number;
  pageSize: number;
  actorId?: number;
  entityType?: string;
  action?: string;
  from?: string;
  to?: string;
}

export class AuditService {
  constructor(private readonly clock: Clock = defaultClock) {}

  /**
   * DD-09: Must receive active Knex transaction `tx` so audit rows commit/rollback atomically.
   */
  async record(tx: Tx | Knex, entry: AuditEntry): Promise<number> {
    const [id] = await tx('audit_logs').insert({
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      old_value: entry.oldValue ? JSON.stringify(entry.oldValue) : null,
      new_value: entry.newValue ? JSON.stringify(entry.newValue) : null,
      reason: entry.reason ?? null,
      occurred_at: this.clock.now(),
      request_id: entry.requestId,
    });
    return Number(id);
  }

  async list(filter: AuditFilter, db: Knex = getDb()) {
    const base = db('audit_logs as al')
      .leftJoin('users as u', 'al.actor_id', 'u.id');

    if (filter.actorId !== undefined) base.where('al.actor_id', filter.actorId);
    if (filter.entityType) base.where('al.entity_type', filter.entityType);
    if (filter.action) base.where('al.action', filter.action);
    if (filter.from) base.where('al.occurred_at', '>=', `${filter.from} 00:00:00`);
    if (filter.to) base.where('al.occurred_at', '<=', `${filter.to} 23:59:59`);

    const [{ total }] = await base.clone().count('* as total');
    const rows = await base
      .clone()
      .select(
        'al.id',
        'al.actor_id as actorId',
        'u.username as actorUsername',
        'u.display_name as actorDisplayName',
        'al.action',
        'al.entity_type as entityType',
        'al.entity_id as entityId',
        'al.old_value as oldValue',
        'al.new_value as newValue',
        'al.reason',
        'al.occurred_at as occurredAt',
        'al.request_id as requestId',
      )
      .orderBy('al.occurred_at', 'desc')
      .orderBy('al.id', 'desc')
      .limit(filter.pageSize)
      .offset((filter.page - 1) * filter.pageSize);

    return {
      items: rows,
      meta: {
        page: filter.page,
        pageSize: filter.pageSize,
        total: Number(total),
      },
    };
  }
}

export const defaultAuditService = new AuditService();
