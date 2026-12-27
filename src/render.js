import fragment from './die.glsl'
import { RADIUS, tray, boxSize, BOX_HEIGHT, DROP, SIDE } from './physics.js'
import { paintChamber } from './chamber.js'

const vertex = `#version 300 es
uniform vec2 viewport, origin;
uniform float pixel, reach;
out vec2 point;
void main() {
  vec2 v = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.-1.;
  point = v*reach;
  gl_Position = vec4((origin+point)*2./(viewport*pixel),0.,1.);
}`

function projectSideways({x,y,z,m}) {
  return {x:-z,y,z:x,m:[-m[2],m[1],m[0], -m[5],m[4],m[3], -m[8],m[7],m[6]]}
}

export function createRenderer(canvas) {
  // Keep a single visible surface. WebKit can independently composite
  // accelerated 2D and WebGL layers and obscure the dice between panels.
  const output = canvas.getContext('2d')
  const buffer = document.createElement('canvas')
  const gl = buffer.getContext('webgl2', {alpha:true, antialias:false})
  if (!gl) throw Error('无法启动 3D 画面，请在支持 WebGL 2 的浏览器中开启硬件加速。')
  const program = gl.createProgram()
  for (const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader,src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw Error(gl.getShaderInfoLog(shader))
    }
    gl.attachShader(program,shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const u = {}
  for (const name of ['viewport','origin','pixel','reach','shadow','eye','center','axes','radius','count','positions']) {
    u[name] = gl.getUniformLocation(program,name)
  }
  gl.uniform1f(u.radius, RADIUS)
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.enable(gl.BLEND)
  const portrait = () => canvas.clientHeight > canvas.clientWidth
  let w, h, anchors=[]
  function resize() {
    const scale = Math.min(2.5, Math.max(1.6, window.devicePixelRatio))
    canvas.width = buffer.width = w = Math.round(canvas.clientWidth*scale)
    canvas.height = buffer.height = h = Math.round(canvas.clientHeight*scale)
    gl.viewport(0,0,w,h)
    gl.uniform2f(u.viewport,w,h)
  }
  resize()

  const plane = canvas.parentElement.querySelector('.plane')
  const defaultPitch = Math.acos(.54)
  let pitch = defaultPitch, angle = 0
  function rotate(dx,dy) {
    angle += dx * .008
    pitch = Math.min(Math.PI/2,Math.max(.42,pitch+dy*.008))
  }
  function reset(top=false) {
    pitch = top ? Math.PI/2 : defaultPitch
    angle = 0
  }
  function draw(poses,vertical,seconds=2,box=null) {
    const tall = portrait()
    const [width,depth] = tray(tall)
    const blend=Math.max(0,Math.min(1,-seconds/.85))
    const focus=blend*blend*(3-2*blend)
    const yaw=angle+.2*focus*Math.cos(pitch)/.54
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const dice = (tall===vertical ? poses : poses.map(projectSideways)).map(({x,y,z,m}) => {
      const basis = []
      for (const i of [0,3,6]) basis.push(c*m[i]+s*m[i+2],m[i+1],c*m[i+2]-s*m[i])
      return {x:c*x+s*z, y, z:c*z-s*x, m:basis}
    })
    // Bound the descent and first rebound with a smooth camera pull-back.
    // No camera value is used by the solver.
    const t = Math.max(0,Math.min(1,seconds/1.05))
    const lift = DROP/SIDE*(1-t)*(1-t)
    const cos = Math.cos(pitch)/(1+.074*lift*(1-focus)), sin = Math.sqrt(1-cos*cos)
    const across = Math.abs(c)*width + Math.abs(s)*depth
    const deep = Math.abs(c)*depth + Math.abs(s)*width
    const restScale = Math.min(w/width,h/(depth*Math.sin(defaultPitch)+.54))
    const groundScale = Math.min(restScale, w/across, h/(deep*sin+(1+lift)*cos))
    const [bw,bd]=boxSize(tall)
    const boxScale=Math.min(w/(Math.abs(c)*bw+Math.abs(s)*bd+1.9),
      h/((Math.abs(c)*bd+Math.abs(s)*bw)*sin+BOX_HEIGHT*cos+1.5))
    const scale=groundScale*(1-focus)+boxScale*focus
    const up = Math.max(...dice.map(d=>d.y*cos-d.z*sin+.78))
    const down = Math.max(...dice.map(d=>d.z*sin-d.y*cos+.78))
    const pixels = Math.min(scale, h/(up+down))
    const aim=(.5*(1+lift)*(1-focus)+(DROP/SIDE+BOX_HEIGHT/2)*focus)*cos
    const shift = Math.min(h/(2*pixels)-down,Math.max(aim,up-h/(2*pixels)))
    const ratio = pixels/restScale
    const factor = sin / Math.sin(defaultPitch)
    const px = h/canvas.clientHeight
    const a = c*ratio, b = -s*ratio*width/depth*h/w*factor
    const e = s*ratio*depth/width*w/h, f = c*ratio*factor
    const offset = (shift-.5*cos)*pixels/px
    plane.style.transform = 'matrix('+[a,b,e,f,0,offset].join(',')+')'
    anchors=dice.map(({x,y,z})=>({
      x:(w/2+x*pixels)/px,
      y:(h/2+(z*sin-y*cos+shift)*pixels)/px,
      size:pixels/px
    }))
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(u.pixel,1/pixels)
    gl.uniform3f(u.eye,0,sin,cos)
    gl.uniform1i(u.count,dice.length)
    gl.uniform3fv(u.positions,dice.flatMap(d=>[d.x,d.y,d.z]))
    for (const shadow of [true,false]) {
      if (shadow) gl.disable(gl.DEPTH_TEST)
      else gl.enable(gl.DEPTH_TEST)
      gl.uniform1i(u.shadow,shadow?1:0)
      for (const {x,y,z,m} of dice) {
        if (shadow && y>10) continue
        gl.uniform1f(u.reach,shadow ? 1.65+.48*y : .87)
        gl.uniformMatrix3fv(u.axes,false,m)
        gl.uniform3f(u.center,x,y,z)
        gl.uniform2f(u.origin,x,(shadow?0:y*cos)-z*sin-shift)
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
      }
    }
    output.clearRect(0,0,w,h)
    if (box) paintChamber(output,buffer,box,dice,tall,tall!==vertical,{w,h,pixels,shift,c,s,sin,cos})
    else output.drawImage(buffer,0,0)
  }
  return {portrait,resize,draw,rotate,reset,anchors:()=>anchors}
}
