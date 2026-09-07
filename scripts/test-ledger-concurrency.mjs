import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { join } from 'node:path';
const socket = process.env.TEST_PG_SOCKET;
if (!socket?.startsWith('/tmp/dreambees-ledger.')) throw new Error('Use an isolated /tmp/dreambees-ledger.* database socket');
function sql(query) {
  return new Promise(resolve => {
    const child=spawn(process.env.TEST_PG_BIN ? join(process.env.TEST_PG_BIN,'psql') : 'psql',['-X','-h',socket,'-p','55439','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At'],{stdio:['pipe','pipe','pipe']});
    let output='',error=''; child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>error+=data);
    child.on('error',err=>resolve({code:1,output,error:err.message}));
    child.on('close',code=>resolve({code,output,error}));child.stdin.on('error',()=>{});child.stdin.end(query);
  });
}
const user=randomUUID(),one=randomUUID(),two=randomUUID();
const setup=await sql(`
insert into auth.users(id) values('${user}');
select public.grant_credits('${user}',100,'${randomUUID()}');
select public.create_battle('${one}','race-${one}','Race 1',2,now()-interval '1 hour',now()+interval '1 hour','[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
select public.create_battle_relational('${two}','race-${two}','Race 2',2,now()-interval '1 hour',now()+interval '1 hour',array[finance.make_pool_spec('CREDITS',100,0,array[10000])]);
select public.open_battle('${one}'); select public.open_battle('${two}');`);
assert.equal(setup.code,0,setup.error);
const enter=id=>sql(`begin; set local role authenticated; select set_config('request.jwt.claim.sub','${user}',true); select public.enter_battle('${id}','CREDITS'); select pg_sleep(0.1); commit;`);
const results=await Promise.all([enter(one),enter(two)]);
assert.equal(results.filter(result=>result.code===0).length,1,'only one concurrent debit can succeed');
assert.match(results.find(result=>result.code!==0).error,/insufficient_funds/);
const winner=results[0].code===0?one:two;
const retries=await Promise.all([enter(winner),enter(winner)]);
assert.ok(retries.every(result=>result.code===0),'simultaneous retries must succeed without another debit');
const totals=await sql(`select balance from finance.accounts where owner_id='${user}';select count(*) from finance.entries where user_id='${user}';select public.ledger_reconciliation()->>'account_mismatches';`);
assert.equal(totals.output.trim(),'0\n1\n0');
console.log('PASS concurrent overspend prevention, duplicate entry retries, and balance reconciliation');

async function checked(query) {
  const result = await sql(query);
  assert.equal(result.code, 0, result.error);
  return result.output.trim();
}
const players = Array.from({length: 3}, () => randomUUID());
const battle = randomUUID();
await checked(`${players.map(id => `insert into auth.users(id) values('${id}'); select public.grant_credits('${id}',100,'${randomUUID()}');`).join('\n')}
select public.create_battle('${battle}','capacity-${battle}','Capacity',2,now()-interval '1 hour',now()+interval '1 hour','[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
select public.open_battle('${battle}');`);
const capacity = await Promise.all(players.map(id => sql(`begin; set local role authenticated;
select set_config('request.jwt.claim.sub','${id}',true); select public.enter_battle('${battle}','CREDITS'); select pg_sleep(0.1); commit;`)));
assert.equal(capacity.filter(result => result.code === 0).length, 2);
assert.match(capacity.find(result => result.code !== 0).error, /battle_full/);
const entrants = players.filter((_, index) => capacity[index].code === 0);
assert.equal(await checked(`select balance from finance.accounts where owner_id='${players.find((_, index) => capacity[index].code !== 0)}';`), '100');
console.log('PASS concurrent capacity enforcement and rejected entrant retains funds');

// Exercise both lock orderings. The first transaction holds the battle row
// until the second backend is observed waiting on that lock.
for (const first of ['settle', 'cancel']) {
  const id = randomUUID();
  await checked(`select public.create_battle_relational('${id}','terminal-${id}','Terminal race',2,now()-interval '1 hour',now()+interval '1 hour',array[finance.make_pool_spec('CREDITS',100,0,array[10000])]);
select public.open_battle('${id}');
${entrants.map(user => `select public.grant_credits('${user}',100,'${randomUUID()}'); select set_config('request.jwt.claim.sub','${user}',false); select public.enter_battle('${id}','CREDITS');`).join('\n')}
select public.lock_battle('${id}');`);
  const settle = `select public.settle_battle('${id}',array[${entrants.map(user => `'${user}'`).join(',')}]::uuid[]);`;
  const cancel = `select public.cancel_battle('${id}');`;
  const leaderName = `leader-${id}`, followerName = `follower-${id}`;
  const leader = sql(`begin; set local application_name='${leaderName}'; ${first === 'settle' ? settle : cancel}
do $$ declare deadline timestamptz := clock_timestamp()+interval '10 seconds'; begin
 loop
  perform pg_stat_clear_snapshot();
  exit when exists(select 1 from pg_stat_activity where application_name='${followerName}' and wait_event_type='Lock');
  if clock_timestamp()>deadline then raise exception 'race barrier timed out'; end if;
  perform pg_sleep(0.02);
 end loop;
end $$; commit;`);
  // Wait for the leader to acquire the row, rather than relying on process launch order.
  const deadline = Date.now() + 10000;
  while (await checked(`select count(*) from pg_stat_activity where application_name='${leaderName}' and wait_event='PgSleep';`) !== '1') {
    assert.ok(Date.now() < deadline, 'leader did not reach race barrier');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const follower = sql(`set application_name='${followerName}'; ${first === 'settle' ? cancel : settle}`);
  const [won, lost] = await Promise.all([leader, follower]);
  assert.equal(won.code, 0, won.error);
  assert.notEqual(lost.code, 0);
  assert.match(lost.error, first === 'settle' ? /already_settled/ : /battle_not_locked/);
  await checked(first === 'settle' ? settle : cancel);
  assert.equal(await checked(`select state from finance.battles where id='${id}';
select count(*) from finance.settlements where battle_id='${id}';
select count(*) from finance.transfers where kind='refund' and debit_account in (select pool_account from finance.battle_pools where battle_id='${id}');
select count(*) from finance.accounts where reference='${id}' and purpose in ('pool','bonus') and balance<>0;`), first === 'settle' ? 'settled\n1\n0\n0' : 'cancelled\n0\n2\n0');
}
assert.equal(await checked(`select public.ledger_reconciliation()->>'account_mismatches'; select public.ledger_reconciliation()->>'unbalanced_assets'; select public.ledger_reconciliation()->>'receipt_mismatches';`), '0\n0\n0');
console.log('PASS settle/cancel races in both lock orders, terminal retries and recipient allocation reconciliation');

const walletUser=randomUUID(), sender='3'.repeat(44), treasury='4'.repeat(44), signature='2'.repeat(88);
await checked(`insert into auth.users(id) values('${walletUser}');
insert into auth.identities(user_id,provider,provider_id) values('${walletUser}','web3','web3:solana:${sender}');
insert into finance.solana_custody(asset,genesis_hash,treasury,deposits_enabled,withdrawals_enabled)
values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG','${treasury}',true,true);`);
const deposit = () => sql(`begin; set local role service_role;
select public.record_sol_deposit('${signature}','SOL_DEVNET','${walletUser}','${sender}','${treasury}',1000,123);
select pg_sleep(0.1); commit;`);
const deposits=await Promise.all([deposit(),deposit()]);
assert.ok(deposits.every(result=>result.code===0),JSON.stringify(deposits));
assert.equal(await checked(`select count(*) from finance.solana_deposits;
select balance from finance.accounts where owner_id='${walletUser}' and asset='SOL_DEVNET';`),'1\n1000');
const request=(id,amount)=>`set local role authenticated; select set_config('request.jwt.claim.sub','${walletUser}',true);
select public.request_sol_withdrawal('${id}','SOL_DEVNET','${sender}',${amount}); reset role;`;
const withdrawalIds=[randomUUID(),randomUUID()];
const withdrawals=await Promise.all(withdrawalIds.map(id=>sql(`begin; ${request(id,700)} select pg_sleep(0.1); commit;`)));
assert.equal(withdrawals.filter(result=>result.code===0).length,1);
assert.match(withdrawals.find(result=>result.code!==0).error,/insufficient_funds/);
const withdrawalId=withdrawalIds[withdrawals.findIndex(result=>result.code===0)];
const withdrawalRetries=await Promise.all([sql(`begin; ${request(withdrawalId,700)} commit;`),sql(`begin; ${request(withdrawalId,700)} commit;`)]);
assert.ok(withdrawalRetries.every(result=>result.code===0));
assert.equal(await checked(`select count(*) from finance.withdrawals; select balance from finance.accounts where owner_id='${walletUser}' and asset='SOL_DEVNET';`),'1\n300');
console.log('PASS concurrent deposit replay, withdrawal overspend and withdrawal retries');

// Prove the control and identity locks with observed database waiters, rather
// than relying on which process happens to start first.
async function orderedCustodyRace(leaderQuery,followerQuery,followerError,afterWait='') {
  const name=randomUUID(), leaderName=`custody-leader-${name}`, followerName=`custody-follower-${name}`;
  const leader=sql(`begin; set local application_name='${leaderName}'; ${leaderQuery}
do $$ declare deadline timestamptz:=clock_timestamp()+interval '10 seconds'; begin
 loop
  perform pg_stat_clear_snapshot();
  exit when exists(select 1 from pg_stat_activity where application_name='${followerName}' and wait_event_type='Lock');
  if clock_timestamp()>deadline then raise exception 'custody race barrier timed out'; end if;
  perform pg_sleep(0.02);
 end loop;
end $$; ${afterWait} commit;`);
  const deadline=Date.now()+10000;
  while(await checked(`select count(*) from pg_stat_activity where application_name='${leaderName}' and wait_event='PgSleep';`)!=='1') {
    assert.ok(Date.now()<deadline,'custody leader did not reach barrier');
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  const follower=sql(`begin; set local application_name='${followerName}'; ${followerQuery} commit;`);
  const [first,second]=await Promise.all([leader,follower]);
  assert.equal(first.code,0,first.error);
  if(followerError) { assert.notEqual(second.code,0); assert.match(second.error,followerError); }
  else assert.equal(second.code,0,second.error);
}
const pause="update finance.solana_custody set withdrawals_enabled=false where asset='SOL_DEVNET';";
await orderedCustodyRace(pause,request(randomUUID(),1),/withdrawals_disabled/);
await checked("update finance.solana_custody set withdrawals_enabled=true where asset='SOL_DEVNET';");
await orderedCustodyRace(request(randomUUID(),1),pause);
await checked("update finance.solana_custody set withdrawals_enabled=true where asset='SOL_DEVNET';");
const unlink=`delete from auth.identities where user_id='${walletUser}' and provider='web3';`;
await orderedCustodyRace(unlink,request(randomUUID(),1),/unverified_wallet/);
await checked(`insert into auth.identities(user_id,provider,provider_id) values('${walletUser}','web3','web3:solana:${sender}');`);
await orderedCustodyRace(request(randomUUID(),1),unlink);
assert.equal(await checked(`select count(*) from finance.withdrawals; select balance from finance.accounts where owner_id='${walletUser}' and asset='SOL_DEVNET';`),'3\n298');
assert.equal(await checked(`select public.ledger_reconciliation()->>'account_mismatches'; select public.ledger_reconciliation()->>'unbalanced_assets';`),'0\n0');
console.log('PASS withdrawal/pause and withdrawal/identity-unlink races in both lock orders; balances reconcile');

// An entry can wait on the battle OR a money-account lock. In both cases the
// deadline must be checked after that wait; a pre-post clock check is insufficient.
for(const blockedOn of ['battle','account']) {
  const id=randomUUID(), player=randomUUID();
  await checked(`insert into auth.users(id) values('${player}'); select public.grant_credits('${player}',100,'${randomUUID()}');
select public.create_battle('${id}','deadline-${id}','Lock deadline',2,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '2 seconds',
'[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]'); select public.open_battle('${id}');`);
  const lock=blockedOn==='battle'
    ? `select id from finance.battles where id='${id}' for update;`
    : `select id from finance.accounts where owner_id='${player}' for update;`;
  const entry=`set local role authenticated; select set_config('request.jwt.claim.sub','${player}',true); select public.enter_battle('${id}','CREDITS');`;
  await orderedCustodyRace(lock,entry,/entry_closed/,
    `select pg_sleep_until((select closes_at+interval '10 milliseconds' from finance.battles where id='${id}'));`);
  assert.equal(await checked(`select count(*) from finance.entries where battle_id='${id}';
select balance from finance.accounts where owner_id='${player}';
select count(*) from finance.transfers where operation_key='entry:${id}:${player}';`),'0\n100\n0');
}
// Asset pause shares the same serialization contract as custody controls.
const pausedBattle=randomUUID(), pausedUser=randomUUID();
await checked(`insert into auth.users(id) values('${pausedUser}'); select public.grant_credits('${pausedUser}',100,'${randomUUID()}');
select public.create_battle('${pausedBattle}','pause-${pausedBattle}','Entry pause',2,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',
'[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]'); select public.open_battle('${pausedBattle}');`);
const pausedEntry=`set local role authenticated; select set_config('request.jwt.claim.sub','${pausedUser}',true); select public.enter_battle('${pausedBattle}','CREDITS'); reset role;`;
const entryPause="update finance.assets set entry_enabled=false where code='CREDITS';";
await orderedCustodyRace(entryPause,pausedEntry,/asset_not_enabled/);
await checked("update finance.assets set entry_enabled=true where code='CREDITS';");
await orderedCustodyRace(pausedEntry,entryPause);
await checked(`begin; ${pausedEntry} commit;`); // Original success remains retryable while paused.
assert.equal(await checked(`select count(*) from finance.entries where battle_id='${pausedBattle}'; select balance from finance.accounts where owner_id='${pausedUser}';`),'1\n0');
assert.equal(await checked(`select public.ledger_reconciliation()->>'account_mismatches'; select public.ledger_reconciliation()->>'receipt_mismatches'; select public.ledger_reconciliation()->>'pool_mismatches';`),'0\n0\n0');
console.log('PASS entry deadline after battle/account waits, entry/pause in both orders, and complete financial reconciliation');

// Concurrent workers atomically claim different intents. The fixtures above
// leave exactly three queued withdrawals, all belonging to this synthetic user.
await checked("update finance.solana_custody set processing_enabled=true where asset='SOL_DEVNET';");
const claims=await Promise.all(Array.from({length:3},()=>checked(`set role service_role;
select public.claim_sol_withdrawals('SOL_DEVNET','${randomUUID()}');`)));
const jobs=claims.map(output=>JSON.parse(output.split('\n').at(-1))[0]);
assert.ok(jobs.every(job=>job && !Object.hasOwn(job,'user_id')));
assert.equal(new Set(jobs.map(job=>job.id)).size,3,'each concurrent worker gets a distinct intent');
assert.equal(await checked(`select public.claim_sol_withdrawals('SOL_DEVNET','${randomUUID()}');`),'[]');
const leased=jobs.find(job=>job.id===withdrawalId);
const persist=`set local role service_role; select public.save_leased_sol_withdrawal('${leased.id}','${leased.lease_token}','${'6'.repeat(88)}',test_support.wire(repeat('6',88)),999); reset role;`;
const processingPause="update finance.solana_custody set processing_enabled=false where asset='SOL_DEVNET';";
await orderedCustodyRace(processingPause,persist,/withdrawal_processing_disabled/);
await checked("update finance.solana_custody set processing_enabled=true where asset='SOL_DEVNET';");
await orderedCustodyRace(persist,processingPause);
assert.equal(await checked(`select state from finance.withdrawals where id='${leased.id}';`),'signed');

// Expiry during the terminal money-account wait must roll confirmation back.
await checked(`update finance.withdrawals set lease_until=clock_timestamp()+interval '2 seconds' where id='${leased.id}';`);
const confirm=`set local role service_role; select public.confirm_leased_sol_withdrawal('${leased.id}','${leased.lease_token}','${'6'.repeat(88)}'); reset role;`;
await orderedCustodyRace(`select id from finance.accounts where purpose='withdrawal' and reference='${leased.id}' for update;`,confirm,/withdrawal_lease_lost/,
  `select pg_sleep_until((select lease_until+interval '10 milliseconds' from finance.withdrawals where id='${leased.id}'));`);
assert.equal(await checked(`select state from finance.withdrawals where id='${leased.id}';
select count(*) from finance.transfers where operation_key='withdrawn:${leased.id}';
select balance from finance.accounts where purpose='withdrawal' and reference='${leased.id}';`),'signed\n0\n700');
const reclaimed=JSON.parse(await checked(`select public.claim_sol_withdrawals('SOL_DEVNET','${randomUUID()}');`))[0];
assert.equal(reclaimed.id,leased.id);
assert.notEqual(reclaimed.lease_token,leased.lease_token);
assert.equal(reclaimed.signed_transaction,await checked("select test_support.wire(repeat('6',88));"));
const stale=await sql(confirm);
assert.notEqual(stale.code,0); assert.match(stale.error,/withdrawal_lease_lost/);
await checked(`set role service_role; select public.confirm_leased_sol_withdrawal('${reclaimed.id}','${reclaimed.lease_token}','${'6'.repeat(88)}');`);
assert.equal(await checked(`select public.ledger_reconciliation()->>'receipt_mismatches'; select public.ledger_reconciliation()->>'account_mismatches';`),'0\n0');
console.log('PASS concurrent distinct claims, signing/pause in both orders, expiry during confirmation, and fenced recovery with unchanged bytes');

// Play admission: simultaneous different keys still produce exactly one paid visit.
const playUser=randomUUID();
await checked(`insert into auth.users(id) values('${playUser}');select public.grant_credits('${playUser}',100,'${randomUUID()}');select public.play_configure(40,25,true);select public.play_worker_heartbeat(true);`);
const getPlayQuote=await checked(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${playUser}',true);select public.play_snapshot('hive')->'quote'->>'id';commit;`);
const quote=getPlayQuote.split('\n').find(s=>/^[0-9a-f-]{36}$/.test(s)&&s!==playUser);
assert.ok(quote);
const enterHive=request=>sql(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${playUser}',true);select public.play_command('hive','${JSON.stringify({id:request,expectedVersion:0,type:'enter',quoteId:quote})}'::jsonb)->>'status';select pg_sleep(0.05);commit;`);
const playRace=await Promise.all([enterHive(randomUUID()),enterHive(randomUUID())]);
assert.ok(playRace.every(r=>r.code===0),playRace.map(r=>r.error).join('\n'));
assert.equal(playRace.filter(r=>r.output.includes('accepted')).length,1);
assert.equal(await checked(`select count(*) from play.hive_sessions where account_id='${playUser}';select play.credits('${playUser}');`),'1\n60');
// Receipt tombstone and a late POST serialize; either one accepted entry or a definitive no-op.
const receiptUser=randomUUID(),requestId=randomUUID();
await checked(`insert into auth.users(id) values('${receiptUser}');select public.grant_credits('${receiptUser}',100,'${randomUUID()}');`);
const receiptQuote=(await checked(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${receiptUser}',true);select public.play_snapshot('hive')->'quote'->>'id';commit;`)).split('\n').find(s=>/^[0-9a-f-]{36}$/.test(s)&&s!==receiptUser);
const receiptRace=await Promise.all([
 sql(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${receiptUser}',true);select public.play_receipt('hive','${requestId}')->>'status';commit;`),
 sql(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${receiptUser}',true);select public.play_command('hive','${JSON.stringify({id:requestId,expectedVersion:0,type:'enter',quoteId:receiptQuote})}'::jsonb)->>'status';commit;`)
]);
assert.ok(receiptRace.every(r=>r.code===0));
assert.equal(await checked(`select count(*)<=1 from play.hive_sessions where account_id='${receiptUser}';select play.credits('${receiptUser}') in (60,100);`),'t\nt');
console.log('PASS concurrent Hive admission, exactly-one debit and receipt/late-command fencing');

const dripUser=randomUUID();
await checked(`insert into auth.users(id,email_confirmed_at) values('${dripUser}',now());
select finance.post('drip-race-spend',finance.account('CREDITS','user','${dripUser}','${dripUser}'),finance.account('CREDITS','clearing','test'),40,'test');
update finance.credit_drips set next_at=now()-interval '1 day' where user_id='${dripUser}';`);
const drips=await Promise.all(Array.from({length:6},()=>sql(`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${dripUser}',true);select public.account_credits();commit;`)));
assert.ok(drips.every(r=>r.code===0),JSON.stringify(drips));
assert.equal(await checked(`select play.credits('${dripUser}');select count(*) from finance.transfers where operation_key like 'credit-drip:${dripUser}:%';`),'80\n1');
console.log('PASS concurrent daily drip grants exactly once');
