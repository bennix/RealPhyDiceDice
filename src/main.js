import { init, Throw, resting, DT, SIDE, extent, massProperties, DEFAULT_IMPULSE, SHAKES, HZ } from './physics.js'
import { loadAtmosphere, needsSamples } from './atmosphere.js'
import { createRenderer } from './render.js'
import { download } from './excel.js'
import { START, STAKE, canPlay, settle, outcome, computerPick } from './duel.js'

const $ = selector => document.querySelector(selector)
const byId = id => document.getElementById(id)
const icon = (button,id) => button.querySelector('use').setAttribute('href','#'+id)
const canvas = byId('dice'), atmosphere=byId('atmosphere')
const roll = byId('roll'), repeat = byId('repeat'), altitude=byId('altitude')
const storageKey = 'dice-lab.physical.v2'
let count=6, busy=false, keepGoing=false
let scene, poses, vertical, elapsed, noticeTimer, muted=false, audio, chamber, request
let rounds=[], visibleRows=50
let settled=false
let batchStart=0, resume
let balance=START, picks=['',''], verdict='', previousCount=6
let automatic=true
const seats=document.querySelectorAll('[data-seat]')

function updateDuel() {
  byId('duelMode').textContent=count===2?'退出对局':'双骰对局'
  byId('duelMode').disabled=busy
  byId('duel').hidden=count!==2 || keepGoing
  if (count!==2) return
  byId('mine').textContent='$'+balance
  byId('theirs').textContent='$'+(2*START-balance)
  byId('restart').disabled=busy
  byId('opponent').disabled=busy
  byId('opponent').textContent=automatic?'切换同屏双人':'切换电脑对家'
  byId('duelHint').textContent=automatic?'我方选好后直接投掷，电脑自动选。':'双方各选一次再投掷。'
  byId('rivalName').textContent=automatic?'电脑对家':'对家'
  byId('autoPick').hidden=!automatic
  byId('autoPick').textContent=picks[1]?'押'+picks[1]:'自动选择'
  const selected=picks.filter(Boolean).length
  for(const button of seats) {
    button.hidden=automatic && button.dataset.seat==='1'
    button.disabled=busy || !canPlay(balance)
    button.setAttribute('aria-pressed',String(picks[button.dataset.seat]===button.textContent))
  }
  byId('verdict').textContent=verdict || (!canPlay(balance)?'余额不足，重置后可再对局':
    selected===1 && automatic?'已押'+picks[0]+' · 请投掷':
    selected===1?'请'+(picks[0]?'右侧对家':'左侧我方')+'选择':
    selected===2?'双方已押注 · 各 $'+STAKE:'每方押 $'+STAKE+' · 虚拟美元')
}

function notice(message='',ms=0) {
  clearTimeout(noticeTimer)
  byId('notice').hidden=!message
  byId('notice').textContent=message
  if (ms) noticeTimer=setTimeout(()=>notice(),ms)
}

function history() {
  const n=rounds.length
  byId('rounds').textContent=n+' 轮'
  byId('export').disabled=!n
  byId('clear').disabled=!n || busy
  byId('empty').hidden=!!n
  byId('more').hidden=visibleRows>=n
  const table=$('tbody')
  table.replaceChildren()
  for (let i=n-1; i>=Math.max(n-visibleRows,0); i--) {
    const {time,values,source,cycles,duel}=rounds[i]
    const row=table.insertRow()
    row.insertCell().textContent=String(i+1).padStart(2,'0')
    const date=new Date(time)
    const cell=row.insertCell()
    cell.textContent=date.toTimeString().slice(0,8)
    cell.title=date.toLocaleString()+' · '+(source || '离线')+' · 摇晃 '+(cycles || 0)+' 次'
    const line=document.createElement('div')
    const faces=row.insertCell()
    faces.append(line)
    if (duel) {
      const detail=document.createElement('small')
      detail.textContent='我方押'+duel.picks[0]+'，'+(duel.automatic?'电脑':'对家')+'押'+duel.picks[1]+' · '+outcome(duel)
      faces.append(detail)
    }
    values.forEach((value,j)=>{
      const chip=document.createElement('span')
      chip.textContent=value
      if (value===1 || value===4) chip.className='red'
      chip.title='第 '+(j+1)+' 组'
      line.append(chip)
    })
    row.insertCell().textContent=values.reduce((a,b)=>a+b,0)
  }
}

function save() {
  history()
  try {
    localStorage.setItem(storageKey, JSON.stringify({rounds,balance}))
  } catch {
    notice('无法保存到浏览器，请在关闭前导出 Excel。',5000)
  }
}

function controls() {
  updateDuel()
  byId('minus').disabled=busy || count===1
  byId('plus').disabled=busy || count===12
  byId('number').textContent=count
  byId('clear').disabled=busy || !rounds.length
  repeat.checked=keepGoing
  repeat.disabled=busy && !keepGoing || picks.some(Boolean)
  atmosphere.disabled=busy
  roll.disabled=busy && !keepGoing && !request
  icon(roll,keepGoing || request?'stop':'cast')
  roll.querySelector('span').textContent=busy ?
    (keepGoing?'停止连投':request?'取消获取':'投掷中…') : picks[0] && automatic?'确认并投掷':'投掷骰子'
  roll.title=keepGoing?'按空格停止连投':'按住按钮或空格键蓄力，松开投掷'
  byId('progress').hidden=!keepGoing
  byId('progress').textContent='本次已记录 '+(rounds.length-batchStart)+' 轮'
}

function draw() {
  showGroup(-1)
  scene.draw(poses,vertical,elapsed,chamber)
}

function showGroup(i) {
  const tag=byId('tag')
  if (!tag.hidden) $('td span.selected')?.classList.remove('selected')
  tag.hidden=true
  if (!settled || i<0 || !rounds.length) return
  const {x,y,size}=scene.anchors()[i]
  const value=rounds.at(-1).values[i]
  tag.textContent='第 '+(i+1)+' 组 · '+value+' 点'
  tag.style.left=Math.max(58,Math.min(canvas.clientWidth-58,x))+'px'
  const top=y-size*.76-33
  tag.style.top=(top>7 ? top : y+size*.76)+'px'
  tag.hidden=false
  $('tbody tr').querySelectorAll('span')[i].classList.add('selected')
}

function preview(n) {
  picks=['','']
  verdict=''
  settled=false
  count=n
  elapsed=2
  chamber=null
  vertical=scene.portrait()
  poses=resting(count,vertical)
  canvas.setAttribute('aria-label',count+' 组骰子，尚未投掷')
  const params=byId('params')
  params.replaceChildren()
  for (let i=0; i<count; i++) {
    const {mm,face}=massProperties(i)
    const entry=document.createElement('li')
    entry.textContent=(i+1)+' 组 · 向 '+face+' 点面偏 '+mm.toFixed(1)+' mm'
    params.append(entry)
  }
  controls()
  draw()
}

// A short, damped impact excited only by a change in vertical momentum.
function impact(strength) {
  if (!audio || muted || audio.state!=='running') return
  const t=audio.currentTime
  for (const [freq,level] of [[390,.28],[840,.24],[1390,.15],[2040,.11]]) {
    const tone=audio.createOscillator(), gain=audio.createGain()
    tone.frequency.value=freq+strength*7
    gain.gain.setValueAtTime(.001,t)
    gain.gain.exponentialRampToValueAtTime(level*Math.min(1,strength/5),t+.001)
    gain.gain.exponentialRampToValueAtTime(.0001,t+.056)
    tone.connect(gain).connect(audio.destination)
    tone.start(t)
    tone.stop(t+.06)
  }
}

function animate(impulse,loading) {
  settled=false
  vertical=scene.portrait()
  const sim=new Throw(poses,vertical,impulse,loading)
  poses=sim.poses()
  elapsed=sim.fallTime
  chamber=sim.chamber()
  canvas.setAttribute('aria-label','封闭容器内摇晃 50 次')
  const previous=new Float32Array(count)
  return new Promise((resolve,reject)=>{
    let last, pending=0, raf, timer
    function next() {
      if (document.hidden) timer=setTimeout(()=>frame(performance.now()),200)
      else raf=requestAnimationFrame(frame)
    }
    function changeClock() {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      next()
    }
    document.addEventListener('visibilitychange',changeClock)
    function frame(now) {
      try {
        pending+=Math.min(document.hidden?1.5:0.08,(now-(last??now))/1000)
        last=now
        let values, volume=0
        let frameStep=sim.gate?DT:DT/.62
        while(pending>=frameStep && !values) {
          values=sim.step()
          pending-=frameStep
          frameStep=sim.gate?DT:DT/.62
          if (audio && !muted) {
            sim.bodies.forEach((body,i)=>{
              const speed=body.linvel().y
              volume=Math.max(volume,speed-previous[i])
              previous[i]=speed
            })
          }
        }
        if (volume>.45 && !document.hidden) impact(sim.gate?volume*.28:volume)
        poses=sim.poses()
        elapsed=sim.fallTime
        chamber=elapsed<.65 ? sim.chamber() : null
        const height=Math.max(0,...poses.map(p=>p.y*SIDE-extent(p.m)))
        altitude.hidden=elapsed>1.06
        altitude.textContent=sim.gate ? '摇晃 '+sim.cycles+' / '+SHAKES :
          elapsed<.22 ? SHAKES+' / '+SHAKES+' · 开门' : height.toFixed(2)+' m'
        if (!document.hidden || values) draw()
        if (values) {
          document.removeEventListener('visibilitychange',changeClock)
          sim.free()
          resolve({values,cycles:sim.cycles})
        } else next()
      } catch(error) {
        document.removeEventListener('visibilitychange',changeClock)
        sim.free()
        reject(error)
      }
    }
    next()
  })
}

function stop() {
  keepGoing=false
  request?.abort()
  controls()
  resume?.()
}

async function cast(impulse,continuous=false) {
  if (busy) return
  const wager=count===2 && !continuous && picks.some(Boolean)
  if (wager && !automatic && !picks.every(Boolean)) {
    controls()
    notice('请双方都选择大小，或再次点击取消选择。',2300)
    return
  }
  verdict=''
  busy=true
  keepGoing=continuous
  batchStart=rounds.length
  controls()
  try {
    if (!muted && window.AudioContext) {
      audio??=new AudioContext()
      audio.resume().catch(()=>{})
    }
    let retry
    do {
      notice()
      let loading=null
      if (atmosphere.checked) {
        if (needsSamples(count)) {
          request=new AbortController()
          notice('正在获取大气噪声…')
          controls()
        }
        loading=await loadAtmosphere(count,request?.signal)
        request=null
        notice()
        controls()
      }
      if (wager && automatic && !picks[1]) {
        picks[1]=computerPick(poses[1],impulse)
        updateDuel()
      }
      const {values,cycles}=await animate(impulse,loading)
      retry=!values.length
      if (retry) {
        if (continuous && !keepGoing) break
        notice('骰子未平放，本轮重新投掷',1000)
      } else {
        const duel=wager ? settle(balance,picks,values) : undefined
        if (duel) {
          duel.automatic=automatic
          balance=duel.balance
          verdict=(automatic?'电脑押'+picks[1]+' · ':'')+(values[0]+values[1])+' 点 · '+outcome(duel)
          picks=['','']
          notice(verdict,3200)
        }
        rounds.push({time:Date.now(),values,impulse,cycles,hz:HZ,source:loading?'大气噪声':'离线',duel})
        settled=true
        canvas.setAttribute('aria-label','各组点数为 '+values.join('、'))
        save()
        controls()
      }
      if (keepGoing || retry) await new Promise(done=>{
        const timer=setTimeout(done,850)
        resume=()=>{clearTimeout(timer);done()}
      })
      resume=undefined
    } while (continuous ? keepGoing : retry)
    if (continuous) notice('连投已停止，已记录 '+(rounds.length-batchStart)+' 轮',2200)
  } catch(error) {
    if (error.name==='AbortError') notice()
    else notice(request && error instanceof TypeError ?
      '无法获取大气噪声，本轮未开始。可关闭大气噪声后离线投掷。' : error.message,7000)
  } finally {
    if (automatic) picks[1]=''
    request=null
    busy=keepGoing=false
    altitude.hidden=true
    controls()
  }
}

function setupRelease() {
  // A visible force control. Holding the button increases impulse linearly
  // by 1 mN·s per second. The clock is never used as a random seed.
  let start, frame
  function strength(ms) {
    return DEFAULT_IMPULSE+Math.min(120,Math.max(0,Math.floor((ms-start)/10)))/100
  }
  function begin(event) {
    if (busy || start!==undefined) return
    start=event.timeStamp
    function meter(now) {
      const j=strength(now)
      roll.querySelector('span').textContent=j.toFixed(2)+' mN·s'
      roll.style.setProperty('--charge',((j-DEFAULT_IMPULSE)/1.2*100)+'%')
      frame=requestAnimationFrame(meter)
    }
    roll.classList.add('charging')
    frame=requestAnimationFrame(meter)
  }
  function release(event, cancel=false) {
    if (start===undefined) return
    const j=Number(strength(event.timeStamp).toFixed(2))
    start=undefined
    cancelAnimationFrame(frame)
    roll.classList.remove('charging')
    if (cancel) controls()
    else cast(j)
  }
  roll.onpointerdown=e=>{
    if (e.button!==0 || !e.isPrimary) return
    if (keepGoing || request) return stop()
    if (busy) return
    roll.setPointerCapture(e.pointerId)
    begin(e)
  }
  roll.onpointerup=e=>{ if(e.isPrimary) release(e) }
  roll.onpointercancel=e=>release(e,true)
  roll.oncontextmenu=e=>e.preventDefault()
  // Pointer and space releases are handled above/below. Support assistive
  // clicks and stopping a running batch without triggering a second throw.
  roll.onclick=e=>{
    if (e.detail===0 && !roll.disabled) keepGoing || request ? stop() : cast(DEFAULT_IMPULSE)
  }
  document.addEventListener('keydown',e=>{
    if (e.code==='Space' && (keepGoing || request) && !$('dialog[open]')) {
      e.preventDefault()
      if (!e.repeat) stop()
      return
    }
    if (e.code!=='Space' || $('dialog[open]') || e.target.closest('input,button:not(#roll),a')) return
    e.preventDefault()
    if (!e.repeat) begin(e)
  })
  document.addEventListener('keyup',e=>{ if(e.code==='Space') release(e) })
  window.addEventListener('blur',e=>release(e,true))
}

function camera() {
  let drag=null, reset=false, lastTap=0
  function inspect(e) {
    if (!settled) return
    let best=.67, hit=-1
    scene.anchors().forEach(({x,y,size},i)=>{
      const d=Math.hypot(x-e.offsetX,y-e.offsetY)/size
      if (d<best) {best=d;hit=i}
    })
    showGroup(hit)
  }
  const button=byId('view')
  function label(active) {
    reset=active
    button.title=active?'复位视角':'切换俯视图，拖动台面可旋转视角'
    button.setAttribute('aria-label',button.title)
  }
  function change(top) {
    scene.reset(top)
    label(top)
    draw()
  }
  button.onclick=()=>change(!reset)
  canvas.onpointerleave=e=>{ if (e.pointerType==='mouse') showGroup(-1) }
  canvas.onpointerdown=e=>{
    inspect(e)
    canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,travel:0}
  }
  canvas.onpointermove=e=>{
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return inspect(e)
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y
    drag={x:e.clientX,y:e.clientY,travel:drag.travel+Math.abs(dx)+Math.abs(dy)}
    scene.rotate(dx,dy)
    label(true)
    draw()
  }
  canvas.onpointerup=e=>{
    if (drag?.travel<4) {
      if (lastTap && e.timeStamp-lastTap<360) change(false)
      else inspect(e)
      lastTap=e.timeStamp
    }
    drag=null
  }
  canvas.onpointercancel=()=>{drag=null}
  $('tbody').onpointerover=e=>{
    if (e.target.matches('tr:first-child td span')) showGroup([...e.target.parentNode.children].indexOf(e.target))
  }
  $('tbody').onpointerout=()=>showGroup(-1)
  new ResizeObserver(()=>{scene.resize();draw()}).observe(canvas)
}

byId('about').onclick=()=>byId('details').showModal()
byId('sound').onclick=()=>{
  muted=!muted
  const button=byId('sound')
  button.setAttribute('aria-pressed',String(!muted))
  button.title=muted?'开启音效':'关闭音效'
  icon(button,muted?'muted':'speaker')
}
const full=byId('expandView')
full.hidden=!document.fullscreenEnabled
full.onclick=()=>document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
document.onfullscreenchange=()=>{
  icon(full,document.fullscreenElement?'shrink':'expand')
  full.title=document.fullscreenElement?'退出全屏':'全屏'
}
byId('export').onclick=()=>download(rounds)
byId('more').onclick=()=>{visibleRows+=50;history()}
byId('clear').onclick=()=>{
  byId('confirm').returnValue=''
  byId('confirm').showModal()
}
byId('confirm').onclose=()=>{
  if (byId('confirm').returnValue==='clear') {
    settled=false
    showGroup(-1)
    rounds=[]
    save()
  }
}

async function start() {
  try {
    const data=JSON.parse(localStorage.getItem(storageKey) || '[]')
    rounds=Array.isArray(data)?data:data.rounds
    balance=data.balance??START
  } catch {}
  if (location.protocol==='https:' || location.protocol==='http:') {
    const brand=$('.brand')
    const link=document.createElement('a')
    link.className='brand'
    link.href='./'
    link.title='返回首页'
    link.append(...brand.childNodes)
    brand.replaceWith(link)
  }
  history()
  scene=createRenderer(canvas)
  preview(new URLSearchParams(location.search).get('mode')==='duel'?2:count)
  camera()
  await init()
  byId('opponent').onclick=()=>{
    automatic=!automatic
    picks=['','']
    verdict=''
    notice()
    controls()
  }
  byId('duelMode').onclick=()=>{
    if (count!==2) previousCount=count
    preview(count===2?previousCount:2)
  }
  for (const button of seats) button.onclick=()=>{
    const i=button.dataset.seat
    picks[i]=picks[i]===button.textContent?'':button.textContent
    verdict=''
    notice()
    controls()
  }
  const reset=byId('newMatch')
  byId('restart').onclick=()=>{reset.returnValue='';reset.showModal()}
  reset.onclose=()=>{
    if (reset.returnValue!=='clear') return
    balance=START
    picks=['','']
    verdict=''
    notice()
    save()
    controls()
  }
  byId('minus').onclick=()=>preview(count-1)
  byId('plus').onclick=()=>preview(count+1)
  repeat.onchange=()=>repeat.checked ? cast(DEFAULT_IMPULSE,true) : stop()
  setupRelease()

}
start().catch(e=>{roll.disabled=true;console.error(e);notice(e.message)})
