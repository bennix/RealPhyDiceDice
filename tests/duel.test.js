import test from 'node:test'
import assert from 'node:assert/strict'
import { START, STAKE, canPlay, settle } from '../src/duel.js'
import { workbook } from '../src/excel.js'
import { unzipSync, strFromU8 } from 'fflate'

test('all 144 pairs of picks and physical dice outcomes conserve the virtual bankroll',()=>{
  for(const me of ['大','小']) for(const them of ['大','小']) {
    for(let a=1;a<=6;a++) for(let b=1;b<=6;b++) {
      const bet=settle(START,[me,them],[a,b])
      const tie=me===them || a+b===7
      const won=me==='大'?a+b>=8:a+b<=6
      assert.equal(bet.delta,tie?0:won?50:-50)
      assert.equal(bet.balance,500+bet.delta)
      assert.equal(settle(START,[them,me],[a,b]).balance+bet.balance,1000)
    }
  }
})
test('last stake can be won and cannot be overdrawn',()=>{
  assert.equal(STAKE,50)
  for(const balance of [0,1000]) {
    assert.equal(canPlay(balance),false)
    assert.throws(()=>settle(balance,['大','小'],[1,1]))
  }
  assert.equal(settle(50,['大','小'],[2,1]).balance,0)
  assert.equal(settle(950,['大','小'],[5,5]).balance,1000)
  assert.throws(()=>settle(500,['大',''],[2,2]))
})
test('mixed workbook retains twelfth die and both balances beyond column Z',()=>{
  const base={time:1,impulse:1.3,cycles:50,hz:6}
  const duel=settle(500,['小','大'],[1,1])
  const xml=strFromU8(unzipSync(workbook([{...base,values:Array(12).fill(4)},
    {...base,values:[1,1],duel}]))['xl/worksheets/sheet1.xml'])
  assert.match(xml,/r="AA3"[^>]*><v>550/)
  assert.match(xml,/r="AB3"[^>]*><v>450/)
  assert.match(xml,/SUM\(D3:O3\)/)
})
