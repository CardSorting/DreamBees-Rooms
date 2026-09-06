export interface PolicyLimits {
  maxPerTransactionLamports: bigint;
  maxHourlyLamports: bigint;
  maxDailyLamports: bigint;
  maxFeeLamports: bigint;
  maxPerSweepLamports: bigint;
  operatorDestinations: Set<string>;
}

export interface WithdrawalIntent {
  withdrawalId: string;
  treasury: string;
  destination: string;
  amountLamports: bigint;
  feeLamports: bigint;
  isSweep?: boolean;
}

export interface SpendRecord {
  withdrawalId: string;
  amountLamports: bigint;
  timestamp: number;
}

export class PolicyBreachError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'PolicyBreachError';
  }
}

const SYSTEM_PROGRAM = '11111111111111111111111111111111';

export class SignerPolicyEngine {
  private limits: PolicyLimits;
  private spendHistory: SpendRecord[] = [];
  private circuitBreakerTripped: boolean = false;
  private circuitBreakerReason: string | null = null;

  constructor(limits?: Partial<PolicyLimits>) {
    this.limits = {
      maxPerTransactionLamports: limits?.maxPerTransactionLamports ?? 5_000_000_000n, // 5 SOL
      maxHourlyLamports: limits?.maxHourlyLamports ?? 25_000_000_000n, // 25 SOL
      maxDailyLamports: limits?.maxDailyLamports ?? 100_000_000_000n, // 100 SOL
      maxFeeLamports: limits?.maxFeeLamports ?? 5_000n, // 5,000 lamports standard native fee
      maxPerSweepLamports: limits?.maxPerSweepLamports ?? 50_000_000_000n, // 50 SOL for institutional sweep
      operatorDestinations: limits?.operatorDestinations ?? new Set<string>(),
    };
  }

  public registerOperatorDestination(dest: string) {
    this.limits.operatorDestinations.add(dest);
  }

  public tripCircuitBreaker(reason: string) {
    this.circuitBreakerTripped = true;
    this.circuitBreakerReason = reason;
  }

  public resetCircuitBreaker() {
    this.circuitBreakerTripped = false;
    this.circuitBreakerReason = null;
  }

  public isCircuitBreakerTripped(): boolean {
    return this.circuitBreakerTripped;
  }

  public validateIntent(intent: WithdrawalIntent, now: number = Date.now()): void {
    if (this.circuitBreakerTripped) {
      throw new PolicyBreachError('circuit_breaker_tripped', `Circuit breaker is active: ${this.circuitBreakerReason}`);
    }

    // 1. Destination checks
    if (!intent.destination || intent.destination === SYSTEM_PROGRAM) {
      throw new PolicyBreachError('forbidden_destination', 'Destination cannot be system program');
    }
    if (intent.destination === intent.treasury) {
      throw new PolicyBreachError('self_transfer', 'Destination cannot be the treasury address');
    }

    // If marked as an institutional sweep, verify against operator destinations if any are configured
    if (intent.isSweep && this.limits.operatorDestinations.size > 0) {
      if (!this.limits.operatorDestinations.has(intent.destination)) {
        throw new PolicyBreachError('unauthorized_sweep_destination', `Sweep destination ${intent.destination} is not in operator whitelist`);
      }
    }

    // 2. Per-transaction cap (sweeps have higher ceiling)
    const cap = intent.isSweep ? this.limits.maxPerSweepLamports : this.limits.maxPerTransactionLamports;
    if (intent.amountLamports <= 0n) {
      throw new PolicyBreachError('invalid_amount', 'Withdrawal amount must be strictly positive');
    }
    if (intent.amountLamports > cap) {
      throw new PolicyBreachError(
        'per_transaction_cap_exceeded',
        `Amount ${intent.amountLamports} exceeds cap of ${cap}`
      );
    }

    // 3. Network fee cap
    if (intent.feeLamports > this.limits.maxFeeLamports) {
      throw new PolicyBreachError(
        'fee_cap_exceeded',
        `Network fee ${intent.feeLamports} exceeds limit of ${this.limits.maxFeeLamports}`
      );
    }

    // 4. Rolling velocity checks (1-hour and 24-hour windows)
    const oneHourAgo = now - 3600 * 1000;
    const oneDayAgo = now - 86400 * 1000;

    let hourlyTotal = 0n;
    let dailyTotal = 0n;

    for (const record of this.spendHistory) {
      if (record.timestamp >= oneHourAgo) {
        hourlyTotal += record.amountLamports;
      }
      if (record.timestamp >= oneDayAgo) {
        dailyTotal += record.amountLamports;
      }
    }

    if (hourlyTotal + intent.amountLamports > this.limits.maxHourlyLamports) {
      this.tripCircuitBreaker('Hourly velocity limit breached');
      throw new PolicyBreachError(
        'hourly_velocity_exceeded',
        `Rolling hourly spend ${hourlyTotal + intent.amountLamports} exceeds limit of ${this.limits.maxHourlyLamports}`
      );
    }

    if (dailyTotal + intent.amountLamports > this.limits.maxDailyLamports) {
      this.tripCircuitBreaker('Daily velocity limit breached');
      throw new PolicyBreachError(
        'daily_velocity_exceeded',
        `Rolling daily spend ${dailyTotal + intent.amountLamports} exceeds limit of ${this.limits.maxDailyLamports}`
      );
    }
  }

  public recordExecution(intent: WithdrawalIntent, timestamp: number = Date.now()): void {
    this.spendHistory.push({
      withdrawalId: intent.withdrawalId,
      amountLamports: intent.amountLamports,
      timestamp,
    });
    // Prune entries older than 24 hours
    const cutoff = timestamp - 86400 * 1000;
    this.spendHistory = this.spendHistory.filter(r => r.timestamp >= cutoff);
  }
}
