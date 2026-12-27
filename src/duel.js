export const START=500, STAKE=50
export const canPlay=balance=>balance>=STAKE && balance<=2*START-STAKE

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
