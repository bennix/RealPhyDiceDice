import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {init,Throw,resting,extent,DT,SIDE,top,massProperties,OPEN_STEP,boxSize,BOX_HEIGHT} from '../src/physics.js'

await init()
const initial=resting(6,false)
const close=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<epsilon, a+' vs '+b)

test('six distinct body-frame centers, equal mass, correct shifted inertia',()=>{
  const sim=new Throw(initial,false)
  try {
    const centers=sim.bodies.map((body,i)=>{
      const com=body.localCom()
      const {mm,inertia}=massProperties(i)
      close(body.mass()*1000,5)
      close(Math.hypot(com.x,com.y,com.z)*1000,mm)
      const principal=body.principalInertia()
      for(const axis of ['x','y','z']) {
        close(com[axis], massProperties(i).com[axis])
        close(principal[axis],inertia[axis],1e-11)
      }
      return [com.x,com.y,com.z].join(',')
    })
    assert.equal(new Set(centers).size,6)
  } finally { sim.free() }
})

test('one closed vessel for exactly 50 complete strokes, then only its floor is removed',()=>{
  const sim=new Throw(initial,false)
  const rigid=sim.bodies.map(b=>b.handle)
  const [w,d]=boxSize(false)
  const state=()=>sim.bodies.map(b=>[b.translation(),b.rotation(),b.linvel(),b.angvel()])
  let snapshot, strokes=0, peak=0, trough=0
  const remove=sim.world.removeCollider.bind(sim.world)
  sim.world.removeCollider=(gate,wake)=>{
    assert.equal(sim.steps,3000)
    snapshot=state()
    remove(gate,wake)
  }
  try {
    for (let i=1;i<=3000;i++) {
      assert.equal(sim.box.numColliders(),6)
      assert.ok(sim.gate)
      assert.equal(sim.step(),undefined)
      const box=sim.chamber()
      peak=Math.max(peak,box.x)
      trough=Math.min(trough,box.x)
      if(i%60===0) {
        close(box.x,0)
        close(box.y*SIDE,1)
        assert.ok(peak>.59 && trough<-.59)
        peak=trough=0
        strokes++
      }
      assert.equal(sim.cycles,strokes)
      for (const p of sim.poses()) {
        assert.ok(Math.abs(p.x-box.x)<w/2 && Math.abs(p.z-box.z)<d/2)
        assert.ok(p.y>box.y && p.y<box.y+BOX_HEIGHT)
      }
    }
    assert.equal(strokes,50)
    assert.equal(sim.fallTime,0)
    assert.equal(sim.box.numColliders(),5)
    assert.equal(sim.gate,null)
    assert.deepEqual(sim.bodies.map(b=>b.handle),rigid)
    assert.deepEqual(state(),snapshot)
    assert.ok(sim.bodies.every(b=>b.isDynamic() && b.angvel().x!==0))
    const start=sim.bodies.map(b=>[b.worldCom().y,b.linvel().y])
    for (let i=0;i<18;i++) sim.step()
    const t=18*DT
    // Bodies clear of contacts have the gravitational change of velocity.
    // Semi-implicit Euler integrates position at the end of each solver substep.
    const substep=DT/sim.world.numSolverIterations
    const free=sim.bodies.filter((b,i)=>{
      const [y,v]=start[i]
      return Math.abs(b.linvel().y-(v-9.81*t))<.00001 &&
        Math.abs(b.worldCom().y-(y+v*t-9.81*t*(t+substep)/2))<.00001
    })
    assert.ok(free.length>0)
  } finally { sim.free() }
})

test('loaded orientation, translation velocity and spin enter the same rigid-body world',()=>{
  const loading=initial.map(({q})=>({q,velocity:{x:.08,y:-.09,z:.03},spin:{x:2,y:3,z:4}}))
  const sim=new Throw(initial,true,0,loading)
  try {
    sim.bodies.forEach((body,i)=>{
      for (const k of ['x','y','z']) {
        close(body.linvel()[k],loading[i].velocity[k])
        close(body.angvel()[k],loading[i].spin[k])
        close(body.rotation()[k],loading[i].q[k])
      }
    })
    for (let i=0;i<OPEN_STEP;i++) sim.step()
    assert.ok(sim.bodies.every(b=>b.translation().y>.98 && b.translation().y<1.15))
    assert.ok(sim.bodies.some((b,i)=>Math.abs(b.rotation().x-loading[i].q.x)>.05))
  } finally {sim.free()}
})

function drop(poses,impulse) {
  const sim=new Throw(poses,false,impulse)
  const touched=[],up=[],rebound=Array(6).fill(0)
  let values
  try {
    while(!values) {
      values=sim.step()
      sim.bodies.forEach((body,i)=>{
        const t=sim.fallTime
        if (t<.1 || t>1) return
        if (!touched[i] && body.translation().y<SIDE && body.linvel().y>-3.5) touched[i]=t
        if (touched[i] && body.linvel().y>0) up[i]=true
        if (up[i]) {
          const {m,y}=sim.poses()[i]
          rebound[i]=Math.max(rebound[i],y*SIDE-extent(m))
        }
      })
    }
    const final=sim.poses()
    if (values.length) {
      assert.ok(sim.quiet*DT>=.24)
      assert.deepEqual(values,final.map(p=>top(p.m)))
      assert.ok(final.every(p=>Math.abs(p.y-.5)<.025))
    }
    return {values,final,touched,rebound}
  } finally { sim.free() }
}

test('first impact and an actual airborne rebound on each of six rigid bodies',()=>{
  const result=drop(initial)
  assert.equal(result.values.length,6)
  for(let i=0;i<6;i++) {
    assert.ok(result.touched[i]>.30 && result.touched[i]<.66)
    assert.ok(result.rebound[i]>.005)
  }
})

test('exact replay without random input, and raised force changes motion',()=>{
  const first=drop(initial)
  assert.deepEqual(drop(initial),first)
  assert.notDeepEqual(drop(initial,2).final,first.final)
  assert.notDeepEqual(drop(first.final).final,first.final)
})

test('upright face mapping and refusal of edge landings',()=>{
  assert.deepEqual(initial.map(p=>top(p.m)),[4,2,6,5,1,3])
  assert.equal(top([0,.707,0,0,.707,0,0,0,0]),null)
})

test('standalone build permits only the optional atmospheric endpoint and has no local random APIs',()=>{
  const app=readFileSync(new URL('../index.html',import.meta.url),'utf8')
  assert.ok(app.includes("connect-src https://www.random.org/integers/;"))
  assert.ok(!/Math\.random|getRandomValues|randomUUID|randomFillSync/.test(app))
})
