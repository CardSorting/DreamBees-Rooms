# ADR 0001: Evolve a modular monolith

Date: 2026-09-05. Status: Proposed. Owner: engineering lead.

## Context

The app already runs Next.js with Supabase Auth/PostgreSQL. React account and pool views coexist with large imperative browser managers. Distributed infrastructure would not supply the missing authoritative gameplay rules and would add deployment/recovery work.

## Decision

Retain one web application and database. Introduce identity, competition, finance and presentation boundaries incrementally around the selected release path. Keep financial invariants in SQL, server-only orchestration outside UI, and browser managers restricted to presentation/practice. Record authoritative gameplay and result evidence before invoking settlement. Do not globally rewrite managers or add a generic framework.

## Alternatives

Microservices, an event bus and multiple stores are rejected for v1: no measured need offsets their consistency and operating costs. A complete React rewrite is deferred because it delays core-loop verification. Keeping browser managers as competition authority is rejected because users control that execution environment.

## Consequences and verification

Small deploy surface and local transactions simplify delivery, but shared schema changes still require review and backwards-compatible migrations. Module conventions need tests/review to remain boundaries. G1/G2 must prove direct-RPC safety and authoritative results. See [architecture and source map](../architecture.md).

Revisit service extraction only with measured load, a separate security boundary (such as a treasury signer), or an independent deployment requirement and an assigned operator. Revisit manager replacements when they block the selected loop, accessibility or safe external content—not because every file must look new.
