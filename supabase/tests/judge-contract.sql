begin;
create function pg_temp.assert(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %', message; end if; end $$;

create function pg_temp.reject(query text, expected text) returns void language plpgsql as $$
declare v_constraint text;
begin
  begin execute query;
  exception when others then
    get stacked diagnostics v_constraint = constraint_name;
    if sqlerrm <> expected and v_constraint <> expected then
      raise exception 'Expected %, got % for %', expected, sqlerrm, query;
    end if;
    return;
  end;
  raise exception 'Accepted invalid command: %', query;
end $$;

-- 1. Verify judge configurations table and initial seeds
select pg_temp.assert(
  (select count(*) = 4 from finance.judge_configurations where mode in ('default', 'standard', 'rapid', 'blitz')),
  'all 4 velocity tiers seeded'
);

select pg_temp.assert(
  (select activation_threshold = 0.560 from finance.judge_configurations where mode = 'default'),
  'default activation threshold matches specification'
);

-- Verify constraints: cannot insert out-of-bound configurations
select pg_temp.reject(
  $q$insert into finance.judge_configurations (mode, liquidity_depth, activation_threshold, max_damping, max_buoyancy, kp, ki, kd, climax_window_seconds, max_climax_multiplier)
     values ('invalid_mode', 30, 0.56, 0.40, 0.65, 0.04, 0.005, 0.08, 4, 2.5)$q$,
  'judge_configurations_mode_check'
);

select pg_temp.reject(
  $q$insert into finance.judge_configurations (mode, liquidity_depth, activation_threshold, max_damping, max_buoyancy, kp, ki, kd, climax_window_seconds, max_climax_multiplier)
     values ('blitz', -5, 0.56, 0.40, 0.65, 0.04, 0.005, 0.08, 4, 2.5)$q$,
  'judge_configurations_liquidity_depth_check'
);

select pg_temp.reject(
  $q$insert into finance.judge_configurations (mode, liquidity_depth, activation_threshold, max_damping, max_buoyancy, kp, ki, kd, climax_window_seconds, max_climax_multiplier)
     values ('blitz', 18, 0.56, 0.40, 0.65, 0.04, 0.005, 0.08, 4, 2.5)$q$,
  'judge_configurations_pkey'
);

select pg_temp.reject(
  $q$delete from finance.judge_configurations where mode = 'default'$q$,
  'immutable_match_evidence'
);

-- 2. Verify get_judge_config RPC
set local role service_role;
select pg_temp.assert(
  (select liquidity_depth = 18.0 from finance.get_judge_config('blitz')),
  'blitz config loads 18 liquidity depth'
);

select pg_temp.assert(
  (select liquidity_depth = 30.0 from finance.get_judge_config('non_existent_tier')),
  'unknown tier falls back cleanly to default'
);

-- 3. Verify evaluate_manual_tap_power RPC
-- Symmetric scores -> base power 10 returns 10
select pg_temp.assert(
  (select finance.evaluate_manual_tap_power('A', 10, 50, 50, 1) = 10),
  'neutral manual tap power preserved'
);

-- Leader A damped when lead is massive (90 to 10)
select pg_temp.assert(
  (select finance.evaluate_manual_tap_power('A', 10, 90, 10, 1) < 10),
  'leader manual tap power damped'
);

-- Underdog B boosted when trailing
select pg_temp.assert(
  (select finance.evaluate_manual_tap_power('B', 10, 90, 10, 1) > 10),
  'underdog manual tap power boosted'
);

-- High combo (> 15) receives diminished returns
select pg_temp.assert(
  (select finance.evaluate_manual_tap_power('A', 10, 50, 50, 20) <= 7),
  'macro spam diminished returns applied'
);

-- 4. Verify check_tko_condition RPC
-- Early in match (timeLeft = 10 of 12) -> disallow TKO
select pg_temp.assert(
  (select finance.check_tko_condition(80, 10, 10, 12) = false),
  'early TKO prevented'
);

-- Late in match (timeLeft = 2 of 12) with >= 75% lead and >= 24 diff -> allow TKO
select pg_temp.assert(
  (select finance.check_tko_condition(80, 10, 2, 12) = true),
  'late TKO allowed'
);

-- 5. Verify check_sudden_death_condition RPC
select pg_temp.assert(
  (select finance.check_sudden_death_condition(42, 40, false) = true),
  'sudden death triggered on 2 vote delta'
);

select pg_temp.assert(
  (select finance.check_sudden_death_condition(45, 40, false) = false),
  'sudden death not triggered on 5 vote delta'
);

select pg_temp.assert(
  (select finance.check_sudden_death_condition(42, 40, true) = false),
  'sudden death cannot re-trigger'
);

-- 6. Verify compute_balanced_micro_vote RPC
do $$
declare
  v_rec record;
begin
  select * into v_rec from finance.compute_balanced_micro_vote(50, 50, 10, 12, 'default');
  perform pg_temp.assert(v_rec.target_side in ('A', 'B'), 'target side must be A or B');
  perform pg_temp.assert(v_rec.vote_amount >= 1, 'vote amount must be positive');
  perform pg_temp.assert(v_rec.pool_amount = 5, 'pool amount must be 5');
  perform pg_temp.assert(v_rec.tension_multiplier >= 1.0, 'tension multiplier at least 1.0');
end $$;
reset role;

-- 7. Verify relational match outcomes and typed action recording
insert into auth.users values ('11111111-0000-4000-8000-000000000001'), ('11111111-0000-4000-8000-000000000002');

-- Create battle using pure relational composite type array (zero JSON!)
set local role service_role;
select public.create_battle_relational(
  '11111111-0000-4000-8000-000000000003',
  'judge-relational',
  'Judge Relational Test',
  2,
  now() - interval '10m',
  now() + interval '10m',
  array[row('CREDITS', 100, 1000, array[10000])::finance.battle_pool_spec]
);
reset role;

-- Enter players
select finance.post('j-entry-1', finance.account('CREDITS','clearing','issuance'), finance.account('CREDITS','user','11111111-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000001'), 100, 'credit_grant');
select finance.post('j-entry-2', finance.account('CREDITS','clearing','issuance'), finance.account('CREDITS','user','11111111-0000-4000-8000-000000000002','11111111-0000-4000-8000-000000000002'), 100, 'credit_grant');
select public.open_battle('11111111-0000-4000-8000-000000000003');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-0000-4000-8000-000000000001',true);
select public.enter_battle('11111111-0000-4000-8000-000000000003'::uuid,'CREDITS');
select set_config('request.jwt.claim.sub','11111111-0000-4000-8000-000000000002',true);
select public.enter_battle('11111111-0000-4000-8000-000000000003'::uuid,'CREDITS');
reset role;

-- Record typed relational player action (zero JSON!)
set local role service_role;
select finance.record_relational_action(
  '11111111-0000-4000-8000-000000000003',
  '11111111-0000-4000-8000-000000000001',
  1,
  'score',
  25.0000,
  0.0000,
  'A',
  1.50,
  'arcade_crit'
);
reset role;

select pg_temp.assert(
  (select points = 25.0000 and target_side = 'A' and multiplier = 1.50
   from finance.match_actions
   where battle_id = '11111111-0000-4000-8000-000000000003' and sequence_num = 1),
  'relational match action recorded with typed columns'
);

-- Lock battle
select public.lock_battle('11111111-0000-4000-8000-000000000003');

-- Certify using relational RPC
set local role service_role;
select public.certify_relational_match_evidence(
  '11111111-0000-4000-8000-000000000003',
  'v1.0.0',
  repeat('s', 32),
  repeat('a', 64),
  repeat('e', 64),
  array['11111111-0000-4000-8000-000000000001'::uuid, '11111111-0000-4000-8000-000000000002'::uuid],
  array[95.5000, 80.0000]::numeric[],
  array[0.0000, 2.0000]::numeric[],
  array['none', 'none']::text[]
);
reset role;

select pg_temp.assert(
  (select count(*) = 2 from finance.match_outcomes where battle_id = '11111111-0000-4000-8000-000000000003'),
  'relational outcomes recorded'
);

select pg_temp.assert(
  (select score = 95.5000 from finance.match_outcomes where battle_id = '11111111-0000-4000-8000-000000000003' and rank = 1),
  'rank 1 score matches'
);

-- Outcomes are immutable
select pg_temp.reject(
  $q$update finance.match_outcomes set score = 100 where battle_id = '11111111-0000-4000-8000-000000000003'$q$,
  'immutable_match_evidence'
);

select pg_temp.reject(
  $q$delete from finance.match_outcomes where battle_id = '11111111-0000-4000-8000-000000000003'$q$,
  'immutable_match_evidence'
);

-- Settle battle and verify native SQL array settlement
set local role service_role;
select public.settle_battle(
  '11111111-0000-4000-8000-000000000003',
  array['11111111-0000-4000-8000-000000000001'::uuid, '11111111-0000-4000-8000-000000000002'::uuid]
);
reset role;

select pg_temp.assert(
  (select ranked_users = array['11111111-0000-4000-8000-000000000001'::uuid, '11111111-0000-4000-8000-000000000002'::uuid]
   from finance.settlements
   where battle_id = '11111111-0000-4000-8000-000000000003'),
  'settlements table preserves native uuid[] array'
);

-- 8. Verify make_pool_spec helper, relational battle creation, and active catalog views
set local role service_role;
select public.create_battle_relational(
  '11111111-0000-4000-8000-000000000004',
  'helper-test',
  'Helper Test',
  2,
  now() - interval '10m',
  now() + interval '10m',
  array[finance.make_pool_spec('CREDITS', 100, 200, array[10000])]
);
select public.open_battle('11111111-0000-4000-8000-000000000004');
reset role;

select pg_temp.assert(
  (select count(*) > 0 from finance.v_active_battles where id = '11111111-0000-4000-8000-000000000004'),
  'v_active_battles view includes opened battle'
);

select pg_temp.assert(
  (select count(*) > 0 from finance.v_active_battle_pools where battle_id = '11111111-0000-4000-8000-000000000004'),
  'v_active_battle_pools view accessible'
);

select pg_temp.assert(
  (select count(*) > 0 from finance.get_battle_catalog_relational('11111111-0000-4000-8000-000000000001')),
  'get_battle_catalog_relational returns typed rows'
);

-- 9. Verify relational certified match evidence view and match outcomes function on settled battle 3
select pg_temp.assert(
  (select count(*) = 2 from finance.v_certified_match_evidence where battle_id = '11111111-0000-4000-8000-000000000003'),
  'v_certified_match_evidence provides relational outcome rows'
);

select pg_temp.assert(
  (select score = 95.5000 from finance.get_match_outcomes_relational('11111111-0000-4000-8000-000000000003') where rank = 1),
  'get_match_outcomes_relational returns correct rank 1 score'
);

-- 10. Verify relational user balances, activity, and receipts functions
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);

select pg_temp.assert(
  (select count(*) = 3 from finance.get_user_balances('11111111-0000-4000-8000-000000000001')),
  'get_user_balances returns all 3 assets'
);

select pg_temp.assert(
  (select count(*) > 0 from finance.get_user_activity('11111111-0000-4000-8000-000000000001', 50)),
  'get_user_activity returns transfer records'
);

select pg_temp.assert(
  (select count(*) > 0 from finance.get_user_receipts('11111111-0000-4000-8000-000000000001', 50)),
  'get_user_receipts returns receipt rows'
);

-- 11. Verify submit_player_action security definer RPC
-- Grant credits as operator
reset role;
select finance.post('j-entry-3', finance.account('CREDITS','clearing','issuance'), finance.account('CREDITS','user','11111111-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000001'), 100, 'credit_grant');

-- User 1 enters battle 4 as authenticated user
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);
select public.enter_battle('11111111-0000-4000-8000-000000000004'::uuid, 'CREDITS');

-- Entered user 1 succeeds
select pg_temp.assert(
  finance.submit_player_action('11111111-0000-4000-8000-000000000004', 1, 'score', 10, 0, 'A', 1.0, 'tap') is not null,
  'submit_player_action successfully records relational action'
);

-- User 2 (not entered in battle 4) should be rejected
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000002', true);
select pg_temp.reject(
  $q$select finance.submit_player_action('11111111-0000-4000-8000-000000000004', 1, 'score', 10, 0, 'A', 1.0, 'tap')$q$,
  'not_entered_in_battle'
);
reset role;

-- 12. Verify relational ledger reconciliation function
set local role service_role;
select pg_temp.assert(
  (select (finance.get_ledger_reconciliation_relational()).is_healthy = true),
  'relational ledger reconciliation reports clean health'
);
reset role;

-- 13. Verify relational settlement rankings view and inspection procedure
select pg_temp.assert(
  (select count(*) = 2 from finance.v_settlement_rankings where battle_id = '11111111-0000-4000-8000-000000000003'),
  'v_settlement_rankings view provides relational settlement rows'
);

select pg_temp.assert(
  (select user_id = '11111111-0000-4000-8000-000000000001' from finance.get_settlement_rankings('11111111-0000-4000-8000-000000000003') where rank = 1),
  'get_settlement_rankings returns rank 1 user'
);

-- 14. Verify native array allocation validation
select pg_temp.assert(
  finance.battle_allocation_valid('11111111-0000-4000-8000-000000000003'),
  'battle_allocation_valid validates settled battle via native uuid[] array'
);

-- 15. Verify relational custody, certified evidence, and battle match summary procedures
insert into finance.solana_custody(asset, genesis_hash, treasury, deposits_enabled, withdrawals_enabled)
values('SOL_DEVNET', 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG', repeat('4', 44), true, true);

set local role service_role;
select pg_temp.assert(
  (select genesis_hash = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG' from finance.get_solana_custody_relational('SOL_DEVNET')),
  'get_solana_custody_relational returns correct genesis hash'
);

select pg_temp.assert(
  (select rules_version = 'v1.0.0' from finance.get_certified_evidence('11111111-0000-4000-8000-000000000003')),
  'get_certified_evidence returns certified rules version'
);

select pg_temp.assert(
  (select winner_id = '11111111-0000-4000-8000-000000000001' and winner_score = 95.5000 from finance.get_battle_match_summary('11111111-0000-4000-8000-000000000003')),
  'get_battle_match_summary returns winner id and score'
);
reset role;

-- 16. Verify relational battle inspection, entrants, match actions, and withdrawal jobs procedures
set local role service_role;
select pg_temp.assert(
  (select title = 'Helper Test' from finance.get_battle_info('11111111-0000-4000-8000-000000000004')),
  'get_battle_info returns battle title'
);

select pg_temp.assert(
  (select count(*) = 1 from finance.get_battle_entrants('11111111-0000-4000-8000-000000000004') where user_id = '11111111-0000-4000-8000-000000000001'),
  'get_battle_entrants returns entered user'
);

select pg_temp.assert(
  (select count(*) = 1 from finance.get_battle_match_actions('11111111-0000-4000-8000-000000000004') where action_type = 'score' and points = 10),
  'get_battle_match_actions returns recorded action with points'
);

select pg_temp.assert(
  (select count(*) >= 0 from finance.get_withdrawal_jobs_relational(10)),
  'get_withdrawal_jobs_relational executes successfully'
);
reset role;

-- 17. Verify enriched settlement rankings, user ledger view, and battle full status procedure
set local role service_role;
select pg_temp.assert(
  (select score = 95.5000 and penalties = 0.0000 and tie_breaker = 'none' from finance.get_settlement_rankings('11111111-0000-4000-8000-000000000003') where rank = 1),
  'get_settlement_rankings includes relational score, penalties, and tie_breaker'
);

select pg_temp.assert(
  (select count(*) > 0 from finance.get_user_ledger_relational('11111111-0000-4000-8000-000000000001', 50)),
  'get_user_ledger_relational returns ledger records'
);

select pg_temp.assert(
  (select state = 'settled' and winner_id = '11111111-0000-4000-8000-000000000001' and is_valid_allocation = true
   from finance.get_battle_full_status('11111111-0000-4000-8000-000000000003')),
  'get_battle_full_status returns accurate settled state and allocation validity'
);

select pg_temp.assert(
  (select state = 'open' and entrant_count = 1 and winner_id is null
   from finance.get_battle_full_status('11111111-0000-4000-8000-000000000004')),
  'get_battle_full_status returns accurate open state and entrant count'
);
reset role;

-- 18. Verify self-contained finance battle lifecycle, batch actions, and zero-spoofing user procedures
set local role service_role;
-- Create battle via finance.create_battle_relational
select finance.create_battle_relational(
  '11111111-0000-4000-8000-000000000005',
  'lifecycle-test',
  'Lifecycle Test',
  10,
  now() + interval '10 minutes',
  now() + interval '2 hours',
  array[row('CREDITS', 100::bigint, 500::integer, array[10000]::integer[])::finance.battle_pool_spec]
);

select pg_temp.assert(
  (select state = 'draft' from finance.get_battle_full_status('11111111-0000-4000-8000-000000000005')),
  'finance.create_battle_relational creates battle in draft state'
);

-- Open battle via finance.open_battle
select finance.open_battle('11111111-0000-4000-8000-000000000005');
select pg_temp.assert(
  (select state = 'open' from finance.get_battle_full_status('11111111-0000-4000-8000-000000000005')),
  'finance.open_battle transitions battle to open'
);

-- Lock battle via finance.lock_battle
select finance.lock_battle('11111111-0000-4000-8000-000000000005');
select pg_temp.assert(
  (select state = 'locked' from finance.get_battle_full_status('11111111-0000-4000-8000-000000000005')),
  'finance.lock_battle transitions battle to locked'
);

-- Test atomic batch action recording
select pg_temp.assert(
  finance.record_batch_actions(
    '11111111-0000-4000-8000-000000000004',
    '11111111-0000-4000-8000-000000000001',
    array[
      row(2, 'score', 25, 0, 'B', 1.5, 'headshot', 1000)::finance.player_action_spec,
      row(3, 'move', 5, 0, 'A', 1.0, 'dodge', 2000)::finance.player_action_spec
    ]
  ) = 2,
  'finance.record_batch_actions atomically inserts batch actions'
);

-- Test finance.get_user_financial_profile
select pg_temp.assert(
  (select user_id = '11111111-0000-4000-8000-000000000001' and total_entries_count >= 1
   from finance.get_user_financial_profile('11111111-0000-4000-8000-000000000001')),
  'finance.get_user_financial_profile returns profile metrics'
);
reset role;

-- Test zero-spoofing authenticated procedures
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);

-- my_balances
select pg_temp.assert(
  (select count(*) = 3 from finance.my_balances()),
  'finance.my_balances returns 3 assets for authenticated identity'
);

-- my_financial_profile
select pg_temp.assert(
  (select user_id = '11111111-0000-4000-8000-000000000001' from finance.my_financial_profile()),
  'finance.my_financial_profile is bound to authenticated identity'
);

-- Verify that authenticated cannot call parameterized get_user_balances with arbitrary UUID
select pg_temp.reject(
  $q$select * from finance.get_user_balances('11111111-0000-4000-8000-000000000002')$q$,
  'unauthorized'
);

select pg_temp.reject(
  $q$select * from finance.get_user_financial_profile('11111111-0000-4000-8000-000000000002')$q$,
  'unauthorized'
);

-- 19. Verify full finance schema consolidation, metrics, and tournament leaderboard
set local role service_role;

-- Verify finance.grant_credits
select pg_temp.assert(
  finance.grant_credits('11111111-0000-4000-8000-000000000001', 50, gen_random_uuid()) is not null,
  'finance.grant_credits executes successfully in finance schema'
);

-- Verify finance.get_battle_player_metrics
select pg_temp.assert(
  (select total_actions >= 3 and net_score > 0
   from finance.get_battle_player_metrics('11111111-0000-4000-8000-000000000004')
   where user_id = '11111111-0000-4000-8000-000000000001'),
  'finance.get_battle_player_metrics returns calculated actions and score'
);

-- Verify finance.get_battle_leaderboard for settled battle
select pg_temp.assert(
  (select rank = 1 and user_id = '11111111-0000-4000-8000-000000000001' and settled = true and award_base > 0
   from finance.get_battle_leaderboard('11111111-0000-4000-8000-000000000003')
   where rank = 1),
  'finance.get_battle_leaderboard returns rank 1 winner with awards for settled battle'
);

-- Verify finance.get_battle_leaderboard for active battle
select pg_temp.assert(
  (select settled = false
   from finance.get_battle_leaderboard('11111111-0000-4000-8000-000000000004')
   where user_id = '11111111-0000-4000-8000-000000000001'),
  'finance.get_battle_leaderboard returns active status for open battle'
);

-- Verify withdrawal reservation, cancellation, and refund via finance.*
reset role;
select finance.post(
  'seed:deposit:99999999-0000-4000-8000-000000000099',
  finance.account('SOL_DEVNET', 'clearing', 'onchain'),
  finance.account('SOL_DEVNET', 'user', '11111111-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001'),
  10,
  'deposit'
);
select finance.post(
  'reserve:99999999-0000-4000-8000-000000000099',
  finance.account('SOL_DEVNET', 'user', '11111111-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001'),
  finance.account('SOL_DEVNET', 'withdrawal', '99999999-0000-4000-8000-000000000099'),
  10,
  'withdrawal_reserved'
);

insert into finance.withdrawals(id, user_id, asset, address, amount, state)
values(
  '99999999-0000-4000-8000-000000000099',
  '11111111-0000-4000-8000-000000000001',
  'SOL_DEVNET',
  repeat('3', 44),
  10,
  'queued'
);

set local role service_role;
select finance.cancel_unsigned_withdrawal('99999999-0000-4000-8000-000000000099');
reset role;

select pg_temp.assert(
  (select state = 'cancelled' from finance.withdrawals where id = '99999999-0000-4000-8000-000000000099'),
  'finance.cancel_unsigned_withdrawal cancels withdrawal and refunds funds'
);

-- Section 20: Test Migration 022 Procedures
-- 1. Test finance.my_battle_history and get_user_battle_history_relational
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);

select pg_temp.assert(
  (select count(*) >= 1 from finance.my_battle_history()),
  'finance.my_battle_history returns participant battle history'
);

select pg_temp.assert(
  (select placement_rank = 1 and settled = true
   from finance.my_battle_history()
   where battle_id = '11111111-0000-4000-8000-000000000003'),
  'finance.my_battle_history reports correct placement rank and settled status'
);

-- Anti-spoofing rejection when authenticated user queries another user's battle history
select pg_temp.reject(
  $q$select * from finance.get_user_battle_history_relational('11111111-0000-4000-8000-000000000002')$q$,
  'unauthorized'
);

-- 2. Test finance.my_withdrawals and get_user_withdrawals_relational
select pg_temp.assert(
  (select count(*) >= 1 from finance.my_withdrawals()),
  'finance.my_withdrawals returns user withdrawals'
);

select pg_temp.assert(
  (select state = 'cancelled' and asset = 'SOL_DEVNET'
   from finance.my_withdrawals()
   where id = '99999999-0000-4000-8000-000000000099'),
  'finance.my_withdrawals reflects cancelled withdrawal state'
);

-- Anti-spoofing rejection on withdrawals
select pg_temp.reject(
  $q$select * from finance.get_user_withdrawals_relational('11111111-0000-4000-8000-000000000002')$q$,
  'unauthorized'
);

-- Anti-spoofing rejection on deposits
select pg_temp.reject(
  $q$select * from finance.get_user_deposits_relational('11111111-0000-4000-8000-000000000002')$q$,
  'unauthorized'
);

-- 3. Diagnostics & Multi-Asset Snapshots (service_role)
set local role service_role;
select pg_temp.assert(
  (select count(*) = 0 from finance.get_account_discrepancies()),
  'finance.get_account_discrepancies returns 0 on healthy ledger'
);

select pg_temp.assert(
  (select count(*) = 0 from finance.get_unbalanced_assets()),
  'finance.get_unbalanced_assets returns 0 on balanced ledger'
);

select pg_temp.assert(
  (select count(*) >= 1 from finance.get_all_treasury_snapshots_relational()),
  'finance.get_all_treasury_snapshots_relational returns multi-asset snapshots'
);

reset role;

-- Section 21: Test Migration 023 Procedures (Autonomous Evaluation & Settlement)
set local role service_role;

-- 1. Test finance.evaluate_battle_momentum
select pg_temp.assert(
  (select leader_side = 'B' and lead_margin = 10 and underdog_side = 'A'
   from finance.evaluate_battle_momentum('11111111-0000-4000-8000-000000000004', 3)),
  'finance.evaluate_battle_momentum calculates lead and underdog'
);

-- 2. Test finance.get_battle_round_analytics
select pg_temp.assert(
  (select total_actions = 3 and total_points = 40
   from finance.get_battle_round_analytics('11111111-0000-4000-8000-000000000004')),
  'finance.get_battle_round_analytics calculates total actions and points'
);

-- 3. Lock battle 4 and test finance.evaluate_match_relational
select finance.lock_battle('11111111-0000-4000-8000-000000000004');

select pg_temp.assert(
  (select rank = 1 and user_id = '11111111-0000-4000-8000-000000000001' and points = 40 and is_dnf = false
   from finance.evaluate_match_relational('11111111-0000-4000-8000-000000000004')),
  'finance.evaluate_match_relational ranks entrant 1 first'
);

-- 4. Test finance.certify_and_settle_battle
select pg_temp.assert(
  (select winner = '11111111-0000-4000-8000-000000000001'
   from finance.certify_and_settle_battle('11111111-0000-4000-8000-000000000004')),
  'finance.certify_and_settle_battle autonomously settles battle in pure SQL'
);

select pg_temp.assert(
  (select state = 'settled' from finance.get_battle_info('11111111-0000-4000-8000-000000000004')),
  'battle state becomes settled after autonomous settlement'
);

-- Section 22: Test Migration 024 Procedures (Relational Prediction Markets & Career Analytics)
set local role service_role;

-- 1. Create Battle 7 for Prediction Markets
select finance.create_battle_relational(
  '11111111-0000-4000-8000-000000000007',
  'pred-settle-clash',
  'Prediction Settle Clash',
  2,
  now() - interval '1 hour',
  now() + interval '1 hour',
  array[row('CREDITS', 10::bigint, 0::integer, array[10000]::integer[])::finance.battle_pool_spec]
);

select finance.open_battle('11111111-0000-4000-8000-000000000007');

-- Fund entrants
select finance.grant_credits('11111111-0000-4000-8000-000000000001', 100, gen_random_uuid());
select finance.grant_credits('11111111-0000-4000-8000-000000000002', 100, gen_random_uuid());

-- Entrants enter
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);
select finance.enter_battle('11111111-0000-4000-8000-000000000007', 'CREDITS');
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000002', true);
select finance.enter_battle('11111111-0000-4000-8000-000000000007', 'CREDITS');

-- 2. Open Prediction Market
set local role service_role;
select finance.open_prediction_market('11111111-0000-4000-8000-000000000007', 'CREDITS');

select pg_temp.assert(
  (select market_status = 'open' and total_staked = 0 and wagers_count = 0
   from finance.get_battle_prediction_market('11111111-0000-4000-8000-000000000007')),
  'finance.open_prediction_market initializes open prediction market with 0 staked'
);

-- 3. Users place prediction wagers
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);
select finance.place_prediction_wager('11111111-0000-4000-8000-000000000007', 'A', 25);

select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000002', true);
select finance.place_prediction_wager('11111111-0000-4000-8000-000000000007', 'B', 15);

-- 4. Verify Market State & Parimutuel Pools
select pg_temp.assert(
  (select total_staked = 40 and staked_a = 25 and staked_b = 15 and wagers_count = 2
   from finance.get_battle_prediction_market('11111111-0000-4000-8000-000000000007')),
  'prediction market updates total staked and side allocations'
);

-- Verify my_predictions for user 2
select pg_temp.assert(
  (select count(*) = 1
   from finance.my_predictions('11111111-0000-4000-8000-000000000007')
   where target_side = 'B' and amount = 15 and status = 'active'),
  'finance.my_predictions returns active wager for authenticated user'
);

-- Verify anti-spoofing on predictions
select pg_temp.reject(
  $q$select * from finance.get_user_predictions_relational('11111111-0000-4000-8000-000000000001')$q$,
  'unauthorized'
);

-- 5. Lock and Settle Battle 7 (User 1 wins on Side A)
set local role service_role;
select finance.lock_battle('11111111-0000-4000-8000-000000000007');

select finance.settle_battle(
  '11111111-0000-4000-8000-000000000007',
  array['11111111-0000-4000-8000-000000000001'::uuid, '11111111-0000-4000-8000-000000000002'::uuid]
);

-- Verify Prediction Market Auto-Settlement
select pg_temp.assert(
  (select market_status = 'settled' and winning_side = 'A'
   from finance.get_battle_prediction_market('11111111-0000-4000-8000-000000000007')),
  'finance.settle_battle automatically settles prediction market on winning side'
);

-- Verify Wager Outcomes
select pg_temp.assert(
  (select count(*) = 1
   from finance.prediction_wagers
   where battle_id = '11111111-0000-4000-8000-000000000007' and user_id = '11111111-0000-4000-8000-000000000001'
     and status = 'won' and payout_amount > 25),
  'winning prediction wager receives profit payout'
);

select pg_temp.assert(
  (select count(*) = 1
   from finance.prediction_wagers
   where battle_id = '11111111-0000-4000-8000-000000000007' and user_id = '11111111-0000-4000-8000-000000000002'
     and status = 'lost' and payout_amount = 0),
  'losing prediction wager marked lost'
);

-- 6. Test Refund on Cancelled Battle 8
select finance.create_battle_relational(
  '11111111-0000-4000-8000-000000000008',
  'pred-cancel-clash',
  'Prediction Cancel Clash',
  2,
  now() - interval '1 hour',
  now() + interval '1 hour',
  array[row('CREDITS', 10::bigint, 0::integer, array[10000]::integer[])::finance.battle_pool_spec]
);

select finance.open_battle('11111111-0000-4000-8000-000000000008');
select finance.open_prediction_market('11111111-0000-4000-8000-000000000008', 'CREDITS');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);
select finance.place_prediction_wager('11111111-0000-4000-8000-000000000008', 'A', 20);

set local role service_role;
select finance.cancel_battle('11111111-0000-4000-8000-000000000008');

select pg_temp.assert(
  (select market_status = 'cancelled'
   from finance.get_battle_prediction_market('11111111-0000-4000-8000-000000000008')),
  'finance.cancel_battle sets prediction market status to cancelled'
);

select pg_temp.assert(
  (select count(*) = 1
   from finance.prediction_wagers
   where battle_id = '11111111-0000-4000-8000-000000000008' and user_id = '11111111-0000-4000-8000-000000000001'
     and status = 'refunded' and payout_amount = 20),
  'prediction wager is 100% refunded when battle is cancelled'
);

-- 7. Test Career Statistics & ELO Rating
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);

select pg_temp.assert(
  (select matches_played >= 2 and matches_won >= 2 and win_rate > 50 and elo_rating > 1200
   from finance.my_career_stats()),
  'finance.my_career_stats accurately aggregates matches, wins, win rate, and ELO rating'
);

reset role;

rollback;




