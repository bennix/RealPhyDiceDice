import { strToU8, zipSync } from 'fflate'
import { DROP, MASS, massProperties } from './physics.js'
import { START, STAKE } from './duel.js'

const sheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageNS = 'http://schemas.openxmlformats.org/package/2006'
const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
const col = i => (i>=26 ? col(Math.floor(i/26)-1) : '')+String.fromCharCode(65+i%26)
const styles = `<styleSheet xmlns="${sheetNS}">
<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/><numFmt numFmtId="165" formatCode="0.00"/></numFmts>
<fonts count="3">
  <font><sz val="11"/><color rgb="FF263C35"/><name val="Arial"/></font>
  <font><b/><sz val="11"/><color rgb="FFFFFCF4"/><name val="Arial"/></font>
  <font><b/><sz val="12"/><color rgb="FF12624C"/><name val="Arial"/></font>
</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
${['195C48','F3F6F2','DCEDE4'].map(color=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}
</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">${[[0,0,0],[1,2,0],[0,3,1],[0,3,164],[2,4,1],[0,3,165],[0,0,1]].map(([font,fill,format])=>
  `<xf xfId="0" fontId="${font}" fillId="${fill}" numFmtId="${format}" borderId="0" applyFont="1" applyFill="1" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="center" vertical="center"/></xf>`).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

function worksheet(rounds) {
  const max = rounds.reduce((n,r)=>Math.max(n,r.values.length),0)
  const headers = ['轮次','投掷时间（本地）','组数',...Array.from({length:max},(_,i)=>'第'+(i+1)+'组'),'合计','释放基准高度（米）','单侧冲量（mN·s）','初始化方式','摇晃次数','频率（Hz）']
  const widths = [10,25,9,...Array(max).fill(10),10,23,22,18,14,15]
  if (rounds.some(r=>r.duel)) {
    headers.push('我方选择','对家选择','结果','每方押注 ($)','我方盈亏 ($)','我方余额 ($)','对家余额 ($)')
    widths.push(14,14,12,16,16,16,16)
  }
  const end = col(headers.length-1)+(rounds.length+1)
  const text = (ref,value,style=0) => `<c r="${ref}" t="inlineStr" s="${style}"><is><t>${value}</t></is></c>`
  const num = (ref,value,style,formula='') => `<c r="${ref}" s="${style}">${formula ? '<f>'+formula+'</f>' : ''}<v>${value}</v></c>`
  const rows = rounds.map(({time,values,impulse,source,cycles,hz,duel},i)=>{
    const row = i+2
    const local = (time-new Date(time).getTimezoneOffset()*60000)/86400000+25569
    const range = 'D'+row+':'+col(max+2)+row
    return `<row r="${row}" ht="23" customHeight="1">`+
      num('A'+row,i+1,2)+num('B'+row,local,3)+num('C'+row,values.length,2,'COUNT('+range+')')+
      values.map((v,j)=>num(col(3+j)+row,v,6)).join('')+
      num(col(3+max)+row,values.reduce((a,b)=>a+b,0),4,'SUM('+range+')')+
      num(col(4+max)+row,DROP,5)+num(col(5+max)+row,impulse,5)+
      text(col(6+max)+row,source==='大气噪声'?'大气噪声':'离线')+
      num(col(7+max)+row,cycles??0,2)+num(col(8+max)+row,hz??0,2)+
      (duel ? [...duel.picks,duel.result].map((v,j)=>text(col(max+9+j)+row,v)).join('')+
        [STAKE,duel.delta,duel.balance,2*START-duel.balance].map((v,j)=>num(col(max+12+j)+row,v,2)).join('') : '')+'</row>'
  })
  return `<worksheet xmlns="${sheetNS}"><dimension ref="A1:${end}"/>
    <sheetViews><sheetView workbookViewId="0"><pane xSplit="3" ySplit="1" topLeftCell="D2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
    <cols>${widths.map((v,i)=>`<col min="${i+1}" max="${i+1}" width="${v}" customWidth="1"/>`).join('')}</cols>
    <sheetData><row r="1" ht="29" customHeight="1">${headers.map((s,i)=>text(col(i)+'1',s,1)).join('')}</row>
    ${rows.join('')}</sheetData><autoFilter ref="A1:${end}"/></worksheet>`
}

function parameters(rounds) {
  const count=rounds.reduce((n,r)=>Math.max(n,r.values.length),0)
  const labels=['组号','质量（g）','重心偏向的点面','偏移量（mm）','局部 X（mm）','局部 Y（mm）','局部 Z（mm）']
  const rows=Array.from({length:count},(_,i)=>{
    const {mm,face,com}=massProperties(i)
    const xyz=[com.x,com.y,com.z].map(v=>Number((v*1000).toFixed(2)))
    const cells=[i+1,MASS*1000,face,mm,...xyz]
    return '<row r="'+(i+2)+'" ht="23" customHeight="1">'+
      cells.map((v,j)=>`<c r="${col(j)}${i+2}" s="${j<3?2:5}"><v>${v}</v></c>`).join('')+'</row>'
  })
  return `<worksheet xmlns="${sheetNS}"><cols><col min="1" max="7" width="21" customWidth="1"/></cols>
    <sheetData><row r="1" ht="29" customHeight="1">${labels.map((label,j)=>
      `<c r="${col(j)}1" t="inlineStr" s="1"><is><t>${label}</t></is></c>`).join('')}</row>
    ${rows.join('')}</sheetData></worksheet>`
}

export function workbook(rounds) {
  const parts = {
    '[Content_Types].xml': `<Types xmlns="${packageNS}/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${type}sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}worksheet+xml"/>
      <Override PartName="/xl/worksheets/sheet2.xml" ContentType="${type}worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${type}styles+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageNS}/relationships">
      <Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${sheetNS}" xmlns:r="${office}"><sheets>
      <sheet name="投掷记录" sheetId="1" r:id="rId1"/>
      <sheet name="骰子参数" sheetId="2" r:id="rId3"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNS}/relationships">
      <Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId3" Type="${office}/worksheet" Target="worksheets/sheet2.xml"/>
      <Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': worksheet(rounds),
    'xl/worksheets/sheet2.xml': parameters(rounds)
  }
  const files = {}
  for (const [path,xml] of Object.entries(parts)) {
    files[path] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+xml)
  }
  return zipSync(files)
}

export function download(rounds) {
  const url = URL.createObjectURL(new Blob([workbook(rounds)],{type:type+'sheet'}))
  const a = document.createElement('a')
  a.href=url
  a.download='物理骰子-'+rounds.length+'轮-'+new Date().toISOString().slice(0,10)+'.xlsx'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
