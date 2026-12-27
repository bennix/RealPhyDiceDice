import { BOX_HEIGHT, boxSize } from './physics.js'

// Draw the back, the live WebGL buffer, then the near walls in one frame.
export function paintChamber(ctx,buffer,box,dice,tall,turn,view) {
  const {w,h,pixels,shift,c,s,sin,cos}=view
  const [a,b]=boxSize(tall).map(length=>length/2)
  const x=turn?-box.z:box.x, z=turn?box.x:box.z
  const project=(u,v,lift=0)=>[
    w/2+pixels*(c*(x+u)+s*(z+v)),
    h/2+pixels*(shift+sin*(c*(z+v)-s*(x+u))-cos*(box.y+lift))
  ]
  const corners=[[-a,-b],[a,-b],[a,b],[-a,b]]
  const floor=corners.map(([u,v])=>project(u,v))
  const lid=corners.map(([u,v])=>project(u,v,BOX_HEIGHT))
  function path(ctx,points,fill,stroke,width) {
    ctx.beginPath()
    points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
    if (points.length>2) ctx.closePath()
    if (fill) {
      ctx.fillStyle=fill
      ctx.fill()
    }
    if (stroke) {
      ctx.strokeStyle=stroke
      ctx.lineWidth=Math.max(1,pixels*width)
      ctx.lineJoin='round'
      ctx.stroke()
    }
  }
  if (box.closed) {
    ctx.save()
    ctx.shadowColor='#021d19b0'
    ctx.shadowBlur=pixels*.45
    ctx.shadowOffsetY=pixels*.22
    path(ctx,floor,'#246c5c','#142f29',.135)
    ctx.restore()
    ctx.save()
    ctx.clip()
    // A split base, inset edges and soft shadows under the moving bodies.
    for (const k of [-.035,.035]) {
      const seam=tall ? [project(-a,k),project(a,k)] : [project(k,-b),project(k,b)]
      path(ctx,seam,null,k<0?'#104034':'#8fbb9e',.035)
    }
    for (const die of dice) {
      const gap=Math.max(0,die.y-box.y-.5)
      const r=pixels*(.83+.32*gap)
      const cx=w/2+pixels*(die.x+.09), cy=h/2+pixels*(shift+sin*die.z-cos*box.y)
      const shadow=ctx.createRadialGradient(cx,cy,0,cx,cy,r)
      shadow.addColorStop(0,'rgba(1,24,18,'+(.78/(1+gap))+')')
      shadow.addColorStop(1,'rgba(1,24,18,0)')
      ctx.fillStyle=shadow
      ctx.fillRect(cx-r,cy-r,2*r,2*r)
    }
    ctx.restore()
  }
  const facing=[-c,-s,c,s]
  function wallPanel(i,near) {
    const j=(i+1)%4
    const wall=[floor[i],floor[j],lid[j],lid[i]]
    path(ctx,wall,near?'#ddfff51b':'#aad1bd52','#ceece18c',.02)
    path(ctx,[floor[i],floor[j]],null,'#15443b',.09)
    path(ctx,[floor[i],floor[j]],null,'#d4b478',.033)
    path(ctx,[floor[i],lid[i]],null,'#e8f5deac',.055)
  }
  for (let i=0;i<4;i++) if (facing[i]<=0) wallPanel(i,false)
  ctx.drawImage(buffer,0,0)
  for (let i=0;i<4;i++) if (facing[i]>0) wallPanel(i,true)
  path(ctx,lid,'#d0fff507','#143c34',.14)
  path(ctx,lid,null,'#c9a462',.09)
  path(ctx,lid,null,'#f7dea3',.027)
  for (const [x,y] of lid) {
    ctx.beginPath()
    ctx.arc(x,y,pixels*.087,0,Math.PI*2)
    ctx.fillStyle='#ffedbb'
    ctx.fill()
    ctx.lineWidth=pixels*.03
    ctx.strokeStyle='#87623a'
    ctx.stroke()
  }
}
