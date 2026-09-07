/**
 * RFC-7807 Standardized Problem Details for HTTP APIs
 * 
 * Provides consistent, machine-readable diagnostic errors across all judging,
 * action ingestion, and settlement routes.
 * 
 * Includes backward-compatible 'error' property so existing frontend components
 * continue to parse responses without modification.
 */

export interface ProblemDetails {
  type?: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  instance?: string;
  invalidParams?: Array<{ name: string; reason: string }>;
  extra?: Record<string, unknown>;
}

export const ERROR_CODES = {
  // Auth & Roles
  UNAUTHORIZED_JUDGE: 'UNAUTHORIZED_JUDGE',
  AUTHENTICATION_REQUIRED: 'AUTHENTICATION_REQUIRED',
  JUDGE_COMPETITOR_CONFLICT: 'JUDGE_COMPETITOR_CONFLICT',
  REQUEST_ORIGIN_FORBIDDEN: 'REQUEST_ORIGIN_FORBIDDEN',

  // Battle State
  BATTLE_NOT_FOUND: 'BATTLE_NOT_FOUND',
  BATTLE_NOT_ACTIVE: 'BATTLE_NOT_ACTIVE',
  BATTLE_ALREADY_SETTLED: 'BATTLE_ALREADY_SETTLED',
  BATTLE_DEADLINE_EXPIRED: 'BATTLE_DEADLINE_EXPIRED',
  ACTION_INGESTION_CLOSED: 'ACTION_INGESTION_CLOSED',

  // Adjudication & Evidence
  PREMATURE_ADJUDICATION: 'PREMATURE_ADJUDICATION',
  ADJUDICATION_CONFLICT: 'ADJUDICATION_CONFLICT',
  INVALID_WINNING_SIDE: 'INVALID_WINNING_SIDE',
  INVALID_RESOLUTION_TYPE: 'INVALID_RESOLUTION_TYPE',
  INVALID_SCORECARD: 'INVALID_SCORECARD',
  ACTION_CHAIN_CORRUPT: 'ACTION_CHAIN_CORRUPT',
  EVIDENCE_INTEGRITY_FAILED: 'EVIDENCE_INTEGRITY_FAILED',

  // Idempotency & Concurrency
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  IDEMPOTENCY_IN_PROGRESS: 'IDEMPOTENCY_IN_PROGRESS',
  CONCURRENT_LOCK_FAILED: 'CONCURRENT_LOCK_FAILED',

  // Solvency & Financial
  POOL_SOLVENCY_DEFICIT: 'POOL_SOLVENCY_DEFICIT',
  PREDICTION_ESCROW_NOT_CLEARED: 'PREDICTION_ESCROW_NOT_CLEARED',
  INTERNAL_SERVICE_ERROR: 'INTERNAL_SERVICE_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export function makeProblemResponse(
  problem: ProblemDetails,
  customHeaders?: Record<string, string>
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'private, no-store',
    ...customHeaders,
  };

  const body = {
    type: problem.type || `https://dreambees.io/errors/${problem.code.toLowerCase().replace(/_/g, '-')}`,
    title: problem.title,
    status: problem.status,
    detail: problem.detail,
    code: problem.code,
    instance: problem.instance,
    // Backward-compatibility field for clients that inspect data.error:
    error: problem.detail,
    invalidParams: problem.invalidParams,
    ...(problem.extra || {}),
  };

  return Response.json(body, { status: problem.status, headers });
}
