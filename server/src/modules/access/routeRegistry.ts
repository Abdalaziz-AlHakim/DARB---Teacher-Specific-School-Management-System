import type { Role } from '../../kernel/schemas/common.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RoutePolicyEntry {
  method: HttpMethod;
  path: string;
  public: boolean;
  roles: readonly Role[];
}

export class RouteRegistry {
  private readonly entries = new Map<string, RoutePolicyEntry>();

  register(entry: RoutePolicyEntry): void {
    const key = `${entry.method} ${entry.path}`;
    if (!entry.public && entry.roles.length === 0) {
      throw new Error(`Route "${key}" must either be public or declare at least one allowed role`);
    }
    this.entries.set(key, entry);
  }

  get(method: string, path: string): RoutePolicyEntry | undefined {
    return this.entries.get(`${method.toUpperCase()} ${path}`);
  }

  listAll(): RoutePolicyEntry[] {
    return Array.from(this.entries.values());
  }
}
