import RAPIER from '@dimforge/rapier3d-compat'

export const init = () => RAPIER.init()
export const SIDE = 0.05, RADIUS = 0.125, DROP = 1, G = 9.81, DT = 1 / 360
export const MASS = .005
export const FACES = [3,4,1,6,2,5]
export const DEFAULT_IMPULSE = 1.3 // mN·s on each side
export const SHAKES=50, HZ=6
export const CYCLE_STEPS=Math.round(1/(HZ*DT))
export const OPEN_STEP=SHAKES*CYCLE_STEPS
export const BOX_HEIGHT=2.65 // die widths
export const boxSize=portrait=>portrait ? [4.8,9.8] : [9.8,4.8]
const core = (0.5 - RADIUS) * SIDE
const wide = 11.8, narrow = 5.8
export const tray = portrait => portrait ? [narrow, wide] : [wide, narrow]

// World-space directions of local +X, +Y and +Z (columns, column-major).
export function axes({x, y, z, w}) {
  return [
    1-2*(y*y+z*z), 2*(x*y+w*z), 2*(x*z-w*y),
    2*(x*y-w*z), 1-2*(x*x+z*z), 2*(y*z+w*x),
    2*(x*z+w*y), 2*(y*z-w*x), 1-2*(x*x+y*y)
  ]
}

export function extent(m) {
  return core * (Math.abs(m[1]) + Math.abs(m[4]) + Math.abs(m[7])) + RADIUS * SIDE
}

// Exactly the same face order as the engraved pips in the renderer.
export function top(m) {
  const dots = [m[4], m[7], m[1], -m[1], -m[7], -m[4]]
  const best = Math.max(...dots)
  return best >= 0.998 ? dots.indexOf(best) + 1 : null
}

// A thin cubic shell and a small solid ballast. Offset in the body's own
// coordinates, not world space. The parallel-axis terms are about the new COM.
export function massProperties(i) {
  const ballast=.001, shell=MASS-ballast
  const mm=(3+i)/10, axis=['x','y','z'][Math.floor(i%6/2)]
  const com={x:0,y:0,z:0}
  com[axis]=(i%2 ? -1 : 1)*mm/1000
  const distance=mm/1000 * MASS/ballast
  const axial=5/18*shell*SIDE**2 + 2/5*ballast*.003**2
  const transverse=axial + shell*ballast/MASS*distance**2
  const inertia={x:transverse,y:transverse,z:transverse}
  inertia[axis]=axial
  return {com,inertia,mm,face:FACES[i%6]}
}

function slots(n, portrait) {
  const cols = Math.min(n, Math.ceil(Math.sqrt(n*1.5)))
  const rows = Math.ceil(n/cols)
  return Array.from({length: n}, (_, i) => {
    const row = Math.floor(i/cols)
    const count = Math.min(n-row*cols, cols)
    const x = (i%cols - (count-1)/2) * Math.min(3.45, (wide-1)/cols)
    const z = (row-(rows-1)/2) * Math.min(2.58, narrow/rows)
    return portrait ? [z,x] : [x,z]
  })
}

// Fixed resting arrangement before the first release.
export function resting(n, portrait) {
  const layout = n === 6 ? [[-3.88,-0.93],[-0.88,-1.46],[2.95,-1.2],
    [-2.92,1.31],[0.91,1.49],[3.88,0.96]].map(([x,z]) => portrait ? [z,x] : [x,z])
    : slots(n, portrait)
  return layout.map(([x,z],i) => {
    const a = [-0.39,0.37,-0.54,0.49,-0.31,0.36][i%6]/2
    const c=Math.cos(a), s=Math.sin(a), k=Math.SQRT1_2
    const [u,v,r,w]=[[0,0,-k,k],[-k,0,0,k],[0,0,1,0],[k,0,0,k],[0,0,0,1],[0,0,k,k]][i%6]
    const q={x:c*u+s*r,y:c*v+s*w,z:c*r-s*u,w:c*w-s*v}
    return {x,y:0.5,z,m:axes(q),q}
  })
}

export class Throw {
  constructor(previous, portrait, impulse=DEFAULT_IMPULSE, loading=null) {
    const world = this.world = new RAPIER.World({x:0, y:-G, z:0})
    world.lengthUnit = SIDE
    world.timestep = DT
    world.numSolverIterations = 6
    world.maxCcdSubsteps = 3
    this.steps = this.quiet = 0
    this.portrait=portrait
    const [w,d] = tray(portrait).map(v => v * SIDE / 2)
    const slab = (x,y,z,dx,dy,dz,elasticity) =>
      world.createCollider(RAPIER.ColliderDesc.cuboid(dx,dy,dz)
        .setTranslation(x,y,z).setRestitution(elasticity).setFriction(0.48))
    slab(0,-SIDE,0,w,SIDE,d,0.55)
    for (const s of [-1,1]) {
      slab(s*(w+SIDE),DROP/2,0,SIDE,DROP/2,d+SIDE,0.31)
      slab(0,DROP/2,s*(d+SIDE),w,DROP/2,SIDE,0.31)
    }
    // One driven rigid shaker, six solid panels. Removing just the bottom
    // opens the aperture without changing any die's transform or momentum.
    this.box=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(0,DROP,0))
    const [a,b]=boxSize(portrait).map(v=>v*SIDE/2)
    const h=BOX_HEIGHT*SIDE, lip=.005
    const panel=(x,y,z,dx,dy,dz)=>world.createCollider(
      RAPIER.ColliderDesc.cuboid(dx,dy,dz).setTranslation(x,y,z)
        .setFriction(.52).setRestitution(.38),this.box)
    this.gate=panel(0,-lip,0,a,lip,b)
    panel(0,h+lip,0,a,lip,b)
    for (const s of [-1,1]) {
      panel(s*(a+lip),h/2,0,lip,h/2,b+2*lip)
      panel(0,h/2,s*(b+lip),a,h/2,lip)
    }

    // Spacing exceeds the rounded dice's bounding diameters at all orientations.
    const n=previous.length, cols=Math.min(n,Math.ceil(Math.sqrt(n*1.5)))
    const rows=Math.ceil(n/cols)
    this.bodies = previous.map((pose,i) => {
      const row=Math.floor(i/cols), inRow=Math.min(cols,n-row*cols)
      const u=(i%cols-(inRow-1)/2)*Math.min(3.2,9.8/cols)
      const v=(row-(rows-1)/2)*(4.8/rows)
      const [x,z]=portrait ? [v,u] : [u,v]
      const {q,velocity,spin}=loading ? loading[i] : pose
      const m=axes(q)
      const y=DROP+h/2
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x*SIDE,y,z*SIDE).setRotation(q)
        .setAngularDamping(0.6).setCcdEnabled(true).setCanSleep(false))
      const {com,inertia}=massProperties(i)
      world.createCollider(RAPIER.ColliderDesc.roundCuboid(core,core,core,SIDE*RADIUS)
        .setMassProperties(MASS,com,inertia,{x:0,y:0,z:0,w:1})
        .setFriction(0.36).setRestitution(0.48), body)
      body.recomputeMassPropertiesFromColliders()
      if (loading) {
        body.setLinvel(velocity,true)
        body.setAngvel(spin,true)
      }
      // Apply the user's couple on loading only, before the first stroke.
      const up = [0,3,6].reduce((a,b)=>Math.abs(m[a+1])>=Math.abs(m[b+1]) ? a : b)
      const tangent=(up+3)%9
      const arm=j=>SIDE*(.5*Math.sign(m[up+1])*m[up+j]+.25*m[tangent+j])
      for (const sign of [-1,1]) {
        const J=sign*impulse/1000
        body.applyImpulseAtPoint({x:.8*J,y:0,z:.6*J},
          {x:x*SIDE+sign*arm(0),y:y+sign*arm(1),z:z*SIDE+sign*arm(2)},true)
      }
      return body
    })
  }

  get cycles() { return Math.min(SHAKES,Math.floor(this.steps/CYCLE_STEPS)) }
  get fallTime() { return (this.steps-OPEN_STEP)*DT }

  chamber() {
    const {x,y,z}=this.box.translation()
    return {x:x/SIDE,y:y/SIDE,z:z/SIDE,closed:!!this.gate}
  }

  poses() {
    return this.bodies.map(body => {
      const {x,y,z} = body.translation()
      const q=body.rotation()
      return {x:x/SIDE, y:y/SIDE, z:z/SIDE, m:axes(q),q}
    })
  }

  step() {
    if (this.gate) {
      // One complete orbit returns the bottom to 1 m. The kinematic solver
      // derives wall velocities from successive targets at fixed timestamps.
      const phase=2*Math.PI*((this.steps+1)%CYCLE_STEPS)/CYCLE_STEPS
      const u=.030*Math.sin(phase), v=.007*(1-Math.cos(phase))
      this.box.setNextKinematicTranslation({
        x:this.portrait?v:u,y:DROP+.013*(1-Math.cos(phase)),z:this.portrait?u:v
      })
    }
    this.world.step()
    this.steps++
    if (this.steps===OPEN_STEP) {
      this.world.removeCollider(this.gate,true)
      this.gate=null
    }
    if (this.steps<=OPEN_STEP) return
    const still = this.bodies.every(body => {
      const v = body.linvel(), r = body.angvel()
      return Math.hypot(v.x,v.y,v.z) < 0.008 && Math.hypot(r.x,r.y,r.z) < 0.18
    })
    this.quiet = still ? this.quiet + 1 : 0
    if (this.quiet * DT >= 0.24) {
      const results = this.poses().map(({m,y}) => Math.abs(y-0.5)<0.025 ? top(m) : null)
      return results.every(Boolean) ? results : []
    }
    if (this.fallTime > 10) return []
  }

  free() { this.world.free() }
}
