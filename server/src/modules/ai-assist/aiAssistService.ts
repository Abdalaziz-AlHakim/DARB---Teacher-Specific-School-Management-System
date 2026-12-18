import { z } from 'zod';
import type { RuleKey } from '../../kernel/schemas/common.js';
import type { Clock } from '../../kernel/clock.js';
import { defaultClock } from '../../kernel/clock.js';
import type { AuthActor } from '../access/index.js';
import { SupportService, NON_DIAGNOSIS_DISCLAIMER } from '../support/index.js';
import { PIIStripper } from './piiStripper.js';
import { HttpLLMClient, type LLMGateway } from './llmGateway.js';

const ActionPlanResponseSchema = z.object({
  summary: z.string().trim().min(5).max(500),
  steps: z.array(z.string().trim().min(3).max(300)).min(1).max(5),
  parentTalkingPoints: z.array(z.string().trim().min(3).max(300)).max(3).default([]),
});

const TrendDigestResponseSchema = z.object({
  headline: z.string().trim().min(5).max(300),
  insights: z.array(z.string().trim().min(5).max(300)).min(1).max(4),
  recommendedFocus: z.string().trim().min(5).max(300),
});

export interface TranslatedFilter {
  status?: 'Open' | 'InProgress' | 'Closed' | 'Cancelled';
  ruleKey?: RuleKey;
  overdueOnly?: boolean;
}

function deterministicActionPlan(ruleKey: RuleKey, subjectName: string, observed: number, threshold: number): string[] {
  if (ruleKey === 'absence_threshold') {
    return [
      `Schedule a brief 1-on-1 check-in with the student regarding ${observed} unexcused absences in ${subjectName} (threshold: ${threshold}).`,
      'Contact parent/guardian to verify attendance barriers and agree on a daily check-in routine.',
      'Provide missed lesson summaries and review progress after 7 calendar days.',
    ];
  }
  if (ruleKey === 'low_score') {
    return [
      `Review recent ${subjectName} assessment gaps (current average ${observed}% vs ${threshold}% target) during office hours.`,
      'Assign targeted foundational practice exercises focusing on the lowest-scoring topics.',
      'Re-evaluate after the next published assessment checkpoint.',
    ];
  }
  return [
    `Meet with the student to understand the recent ${observed}-point drop in ${subjectName} performance (threshold: ${threshold} pts).`,
    'Pair the student with structured review materials and break upcoming assignments into smaller milestones.',
    'Follow up with the department Head Teacher if scores do not stabilize within two weeks.',
  ];
}

function deterministicFilterParse(query: string): TranslatedFilter {
  const q = query.toLowerCase();
  const filter: TranslatedFilter = {};

  if (q.includes('overdue') || q.includes('late due') || q.includes('past due')) {
    filter.overdueOnly = true;
  }
  if (q.includes('in progress') || q.includes('inprogress')) {
    filter.status = 'InProgress';
  } else if (q.includes('closed')) {
    filter.status = 'Closed';
  } else if (q.includes('cancelled') || q.includes('canceled')) {
    filter.status = 'Cancelled';
  } else if (q.includes('open')) {
    filter.status = 'Open';
  }

  if (q.includes('absen')) {
    filter.ruleKey = 'absence_threshold';
  } else if (q.includes('low score') || q.includes('failing') || q.includes('low grade')) {
    filter.ruleKey = 'low_score';
  } else if (q.includes('declin') || q.includes('drop')) {
    filter.ruleKey = 'progress_decline';
  }

  return filter;
}

export class AIAssistService {
  private readonly supportService: SupportService;

  constructor(
    private readonly gateway: LLMGateway = new HttpLLMClient(),
    clock: Clock = defaultClock,
  ) {
    this.supportService = new SupportService(clock);
  }

  async draftActionPlan(
    actor: AuthActor,
    input: { studentId: number; sectionId: number; ruleKey: RuleKey; contextNote?: string },
  ) {
    // Enforces SQL scope & loads deterministic rule metrics (404 if out of scope)
    const flag = await this.supportService.getFlagDetail(
      actor,
      input.studentId,
      input.sectionId,
      input.ruleKey,
    );

    const sanitizedNote = input.contextNote
      ? PIIStripper.stripText(input.contextNote, {
          studentName: flag.studentName,
          studentCode: flag.studentCode,
        })
      : '';

    const systemPrompt =
      'You are a school student-support assistant. Respond strictly in valid JSON format with keys: summary (1 sentence string), steps (array of 3 concise actionable strings), parentTalkingPoints (array of 2 supportive strings). Never request or include student names or IDs.';
    const userPrompt = PIIStripper.stripText(
      `Subject: ${flag.subjectName}. Rule: ${flag.ruleKey}. Observed: ${flag.observed}, Threshold: ${flag.threshold}. Additional context: ${sanitizedNote || 'None'}.`,
      { studentName: flag.studentName, studentCode: flag.studentCode },
    );

    const llmRes = await this.gateway.complete(systemPrompt, userPrompt, { jsonMode: true });

    if (llmRes.ok && llmRes.content) {
      try {
        // Strip optional markdown code fences (```json ... ```) defensively before JSON.parse
        const cleaned = llmRes.content
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const raw = JSON.parse(cleaned) as Record<string, unknown>;
        const normalized = {
          summary: raw.summary ?? raw.Summary ?? '',
          steps: raw.steps ?? raw.Steps ?? raw.actionSteps ?? [],
          parentTalkingPoints: raw.parentTalkingPoints ?? raw.parent_talking_points ?? [],
        };
        const validated = ActionPlanResponseSchema.safeParse(normalized);
        if (validated.success) {
          return {
            advisory: true,
            fallback: false,
            status: 'OK' as const,
            piiStripped: true,
            disclaimer: NON_DIAGNOSIS_DISCLAIMER,
            summary: validated.data.summary,
            parentTalkingPoints: validated.data.parentTalkingPoints,
            suggestedSteps: validated.data.steps,
          };
        }
        console.error('[AI-Assist Error] Zod validation failed on LLM output:', validated.error.issues);
      } catch (parseErr) {
        console.error('[AI-Assist Error] JSON parse fallback:', parseErr);
      }
    }

    return {
      advisory: true,
      fallback: true,
      status: llmRes.reason ?? ('UPSTREAM_ERROR' as const),
      reason: llmRes.reason ?? ('UPSTREAM_ERROR' as const),
      piiStripped: true,
      disclaimer: NON_DIAGNOSIS_DISCLAIMER,
      summary: `Deterministic support playbook for ${flag.subjectName}.`,
      parentTalkingPoints: [
        'Share observed attendance/assessment facts constructively without clinical labels.',
        'Agree on one concrete weekly check-in routine with the guardian.',
      ],
      suggestedSteps: deterministicActionPlan(
        flag.ruleKey,
        flag.subjectName,
        flag.observed,
        flag.threshold,
      ),
    };
  }

  async translateFilter(query: string) {
    const sanitizedQuery = PIIStripper.stripText(query);
    const systemPrompt =
      'Convert the school staff filter request into strict JSON with optional keys: status ("Open"|"InProgress"|"Closed"|"Cancelled"), ruleKey ("absence_threshold"|"low_score"|"progress_decline"), overdueOnly (boolean). Output JSON only.';

    const llmRes = await this.gateway.complete(systemPrompt, sanitizedQuery);

    if (llmRes.ok && llmRes.content) {
      try {
        const parsed = JSON.parse(llmRes.content) as TranslatedFilter;
        return {
          fallback: false,
          status: 'OK' as const,
          piiStripped: true,
          filter: parsed,
        };
      } catch {
        // Fall through to deterministic parser
      }
    }

    return {
      fallback: true,
      status: llmRes.reason ?? ('UPSTREAM_ERROR' as const),
      piiStripped: true,
      filter: deterministicFilterParse(sanitizedQuery),
    };
  }

  /**
   * Aggregate-only Flagged Trend Digest: computes counts by rule & subject (zero student PII)
   * and generates a concise staff digest via LLM with strict Zod validation & deterministic fallback.
   */
  async summarizeFlaggedTrends(actor: AuthActor) {
    const activeFlags = await this.supportService.listFlags(actor, {});
    const byRule: Record<string, number> = {
      absence_threshold: 0,
      low_score: 0,
      progress_decline: 0,
    };
    const bySubject = new Map<string, number>();

    for (const f of activeFlags) {
      byRule[f.ruleKey] = (byRule[f.ruleKey] ?? 0) + 1;
      bySubject.set(f.subjectName, (bySubject.get(f.subjectName) ?? 0) + 1);
    }

    const topSubjects = Array.from(bySubject.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([subject, count]) => ({ subject, count }));

    const aggregatePayload = {
      totalActiveFlags: activeFlags.length,
      byRule,
      topSubjects,
    };

    const systemPrompt =
      'You are an academic operations analyst. Given ONLY aggregate flag counts (no student PII), respond strictly in valid JSON format with keys: headline (1 sentence), insights (array of 2-3 concise aggregate findings), recommendedFocus (1 actionable department-level priority).';
    const userPrompt = JSON.stringify(aggregatePayload);

    const llmRes = await this.gateway.complete(systemPrompt, userPrompt, { jsonMode: true });
    if (llmRes.ok && llmRes.content) {
      try {
        const cleaned = llmRes.content
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = TrendDigestResponseSchema.safeParse(JSON.parse(cleaned));
        if (parsed.success) {
          return {
            advisory: true,
            fallback: false,
            piiStripped: true,
            aggregates: aggregatePayload,
            ...parsed.data,
          };
        }
      } catch {
        // Fall through to deterministic digest
      }
    }

    const topSub = topSubjects[0];
    const dominantRule = Object.entries(byRule).sort((a, b) => b[1] - a[1])[0];
    return {
      advisory: true,
      fallback: true,
      piiStripped: true,
      aggregates: aggregatePayload,
      headline:
        activeFlags.length === 0
          ? 'No active support flags currently require cohort intervention.'
          : `${activeFlags.length} active support flag(s) detected across ${bySubject.size} subject(s).`,
      insights: [
        `Primary rule trigger: ${dominantRule?.[0] ?? 'none'} (${dominantRule?.[1] ?? 0} flags).`,
        topSub
          ? `Highest concentration in ${topSub.subject} (${topSub.count} active flags).`
          : 'No subject-level concentrations detected.',
      ],
      recommendedFocus:
        topSub
          ? `Coordinate a brief curriculum & attendance check-in with teachers in ${topSub.subject}.`
          : 'Maintain regular weekly attendance and formative assessment monitoring.',
    };
  }
}
