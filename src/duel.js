import { Throw, top } from './physics.js'

export const START=500, STAKE=50
export const canPlay=balance=>balance>=STAKE && balance<=2*START-STAKE

// An isolated rigid-body trial, completed before either scoring die is thrown.
// No player selection or scoring result is an input.
export function computerPick(pose,impulse) {
  const trial=new Throw([pose],false,impulse)
  try {
    let values
    while (!values) values=trial.step()
    const face=values[0] ?? top(pose.m)
    return face<=3?'小':'大'
  } finally {trial.free()}
}

// This only sees a completed physical roll. Neither pick affects the solver.
export function settle(balance,picks,values) {
  if (values.length!==2 || picks.length!==2 || !canPlay(balance) ||
      !picks.every(p=>p==='大' || p==='小')) throw Error('本轮无法结算，请检查双方选择和余额。')
  const total=values[0]+values[1]
  const result=total===7?'和':total>7?'大':'小'
  const delta=STAKE*(Number(picks[0]===result)-Number(picks[1]===result))
  return {picks:[...picks],result,delta,balance:balance+delta}
}

export function outcome({result,delta}) {
  return (result==='和'?'和局':result)+' · '+(delta===0?'双方不输赢':
    (delta>0?'我方':'对家')+'赢 $'+STAKE)
}
