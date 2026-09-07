import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAccountWallet} from '../src/lib/account-wallet.ts';
import {walletFixture,accountA} from './wallet-fixture.mjs';
const fixture=()=>({...walletFixture(),accountId:accountA,walletId:accountA,honey:'25',drip:{amount:20,cap:100,welcome:100,nextAt:'2027-01-01T00:00:00Z',verified:true}});
test('account wallet validates ownership independently of connected chain wallets',()=>{
 assert.equal(parseAccountWallet(fixture(),accountA).honey,'25');
 assert.throws(()=>parseAccountWallet(fixture(),'another-account'));
 assert.throws(()=>parseAccountWallet({...fixture(),honey:'pending'},accountA));
 assert.throws(()=>parseAccountWallet({...fixture(),drip:{...fixture().drip,nextAt:'invalid'}},accountA));
});
