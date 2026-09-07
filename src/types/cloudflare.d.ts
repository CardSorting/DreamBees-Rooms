import type { R2Bucket as WorkerR2Bucket, Fetcher as WorkerFetcher } from '@cloudflare/workers-types';
// Keep generated bindings typed without replacing Next.js DOM globals.
declare global {
  type R2Bucket = WorkerR2Bucket;
  type Fetcher = WorkerFetcher;
}
