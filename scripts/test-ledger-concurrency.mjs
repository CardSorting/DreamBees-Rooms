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
select public.create_battle('${two}','race-${two}','Race 2',2,now()-interval '1 hour',now()+interval '1 hour','[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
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
  await checked(`select public.create_battle('${id}','terminal-${id}','Terminal race',2,now()-interval '1 hour',now()+interval '1 hour','[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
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
assert.equal(await checked(`select public.ledger_reconciliation()->>'account_mismatches'; select public.ledger_reconciliation()->>'unbalanced_assets';`), '0\n0');
console.log('PASS settle/cancel races in both lock orders, terminal retries and reconciliation');
