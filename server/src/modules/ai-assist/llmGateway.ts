import { getConfig } from '../../kernel/config.js';
import { logger } from '../../kernel/logger.js';

export type LLMFailureReason = 'MISSING_API_KEY' | 'TIMEOUT' | 'UPSTREAM_ERROR';

export interface LLMCompletionResult {
  ok: boolean;
  content?: string;
  modelUsed?: string;
  reason?: LLMFailureReason;
}

export interface LLMRequestOptions {
  timeoutMs?: number;
  jsonMode?: boolean;
}

export interface LLMGateway {
  complete(
    systemPrompt: string,
    userPrompt: string,
    options?: number | LLMRequestOptions,
  ): Promise<LLMCompletionResult>;
}

/**
 * DD-17: Bounded Groq / OpenAI-compatible LLM client with:
 * - Env-configured primary & fallback models (zero hardcoded legacy model IDs)
 * - Normalized base URL (trailing slashes stripped)
 * - Automatic JSON keyword safety for Groq response_format
 * - Single fallback retry on 400/404
 * - Structured error logging (never logging the API key)
 */
export class HttpLLMClient implements LLMGateway {
  buildEndpointUrl(): string {
    const cfg = getConfig();
    if (cfg.LLM_API_URL && cfg.LLM_API_URL.trim().length > 0) {
      return cfg.LLM_API_URL.trim();
    }
    const base = (cfg.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
    return `${base}/chat/completions`;
  }

  buildRequestBody(
    systemPrompt: string,
    userPrompt: string,
    jsonMode = true,
    modelOverride?: string,
  ): Record<string, unknown> {
    const cfg = getConfig();
    // Groq requires the word "JSON" in messages when response_format: { type: "json_object" } is set
    const safeSystemPrompt =
      jsonMode && !/json/i.test(systemPrompt)
        ? `${systemPrompt} Respond strictly in valid JSON format.`
        : systemPrompt;

    return {
      model: modelOverride ?? cfg.LLM_MODEL,
      messages: [
        { role: 'system', content: safeSystemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.3,
      max_tokens: 1500,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    };
  }

  private async executeOnce(
    url: string,
    apiKey: string,
    bodyPayload: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<{ ok: true; content: string } | { ok: false; status?: number; reason: LLMFailureReason }> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        logger.error('External LLM upstream error', {
          status: res.status,
          model: bodyPayload.model,
          url,
          body: errText.slice(0, 300),
        });
        return { ok: false, status: res.status, reason: 'UPSTREAM_ERROR' };
      }

      const body = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = body.choices?.[0]?.message?.content?.trim();
      if (!content) {
        return { ok: false, reason: 'UPSTREAM_ERROR' };
      }
      return { ok: true, content };
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      logger.error('External LLM request exception', {
        reason: isTimeout ? 'TIMEOUT' : 'UPSTREAM_ERROR',
        model: bodyPayload.model,
        error: err instanceof Error ? err.message : String(err),
      });
      return { ok: false, reason: isTimeout ? 'TIMEOUT' : 'UPSTREAM_ERROR' };
    }
  }

  async complete(
    systemPrompt: string,
    userPrompt: string,
    options?: number | LLMRequestOptions,
  ): Promise<LLMCompletionResult> {
    const cfg = getConfig();
    const apiKey = (cfg.LLM_API_KEY ?? '').trim();
    const enabled = cfg.AI_ASSIST_ENABLED ?? Boolean(apiKey);
    if (!enabled || !apiKey) {
      return { ok: false, reason: 'MISSING_API_KEY' };
    }

    const opts: LLMRequestOptions = typeof options === 'number' ? { timeoutMs: options } : (options ?? {});
    const effectiveTimeout = opts.timeoutMs ?? cfg.LLM_TIMEOUT_MS ?? 8000;
    const jsonMode = opts.jsonMode ?? true;
    const url = this.buildEndpointUrl();
    const primaryModel = cfg.LLM_MODEL;

    const firstAttempt = await this.executeOnce(
      url,
      apiKey,
      this.buildRequestBody(systemPrompt, userPrompt, jsonMode, primaryModel),
      effectiveTimeout,
    );

    if (firstAttempt.ok) {
      return { ok: true, content: firstAttempt.content, modelUsed: primaryModel };
    }

    // Retry once if primary model returned 400 (e.g. json_validate_failed on reasoning model) or 404
    const fallbackModel = cfg.LLM_FALLBACK_MODEL;
    if (firstAttempt.status === 400 || firstAttempt.status === 404) {
      const retryModel = firstAttempt.status === 404 && primaryModel !== fallbackModel
        ? fallbackModel
        : primaryModel;
      // On 400, relax response_format so our defensive JSON parser handles the output reliably
      const retryJsonMode = firstAttempt.status === 400 ? false : jsonMode;
      const retryAttempt = await this.executeOnce(
        url,
        apiKey,
        this.buildRequestBody(systemPrompt, userPrompt, retryJsonMode, retryModel),
        effectiveTimeout,
      );
      if (retryAttempt.ok) {
        return { ok: true, content: retryAttempt.content, modelUsed: retryModel };
      }
      return { ok: false, reason: retryAttempt.reason };
    }

    return { ok: false, reason: firstAttempt.reason };
  }
}
