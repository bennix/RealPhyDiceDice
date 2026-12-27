// Atmospheric samples are consumed once at loading. Never substitute a local
// generator or choose a face when the service is unavailable.
const SIZE=12, BLOCK=SIZE*6*12
const url='https://www.random.org/integers/?num='+BLOCK+
  '&min=0&max=255&col=1&base=10&format=plain&rnd=new'
let pool=new Uint8Array(), previous

function initialState(bytes) {
  const u16=i=>(256*bytes[i]+bytes[i+1]+.5)/65536
  const vector=(offset,max)=>{
    const component=i=>(bytes[offset+i]/127.5-1)*max
    return {x:component(0),y:component(1),z:component(2)}
  }
  // Uniform rotations on SO(3) via three independently sampled fractions.
  const t=u16(0), a=2*Math.PI*u16(2), b=2*Math.PI*u16(4)
  const q={x:Math.sqrt(1-t)*Math.sin(a), y:Math.sqrt(1-t)*Math.cos(a),
    z:Math.sqrt(t)*Math.sin(b), w:Math.sqrt(t)*Math.cos(b)}
  return {q,velocity:vector(6,.18),spin:vector(9,14)}
}

export function needsSamples(n) { return pool.length<n*SIZE }

export async function loadAtmosphere(n,signal) {
  if (needsSamples(n)) {
    const response=await fetch(url,{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'})
    if (!response.ok) throw Error('大气噪声服务暂不可用，本轮未开始。')
    const values=(await response.text()).trim().split(/\s+/)
    if (values.length!==BLOCK || values.some(v=>!/^\d{1,3}$/.test(v) || +v>255))
      throw Error('大气噪声数据不完整，本轮未开始。')
    const bytes=Uint8Array.from(values)
    if (new Set(bytes).size<2 || previous?.every((v,i)=>bytes[i]===v))
      throw Error('大气噪声数据异常，本轮未开始。')
    previous=bytes
    pool=new Uint8Array([...pool,...bytes])
  }
  const states=Array.from({length:n},(_,i)=>initialState(pool.subarray(i*SIZE,(i+1)*SIZE)))
  pool=pool.subarray(n*SIZE)
  return states
}
