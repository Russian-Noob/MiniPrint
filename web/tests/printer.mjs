import assert from 'node:assert/strict'
import {Printer} from '../public/printer.js'
const p=new Printer(),ops=[]
let count=0,waiting=false,acks=0
const delay=setTimeout
globalThis.setTimeout=(f,n)=>delay(f,n===30||n===350?0:n)
p.cmd={async writeValueWithoutResponse(packet){
 const op=packet[2]
 ops.push(op)
 assert.equal(waiting,false)
 if(op===161)p.receive(Uint8Array.of(34,33,161,0,7,0,0,0,0,80,30,0,0))
 if(op===169){
  assert.equal(Buffer.from(packet).toString('hex'),'2221a9000400780030000000')
  p.receive(Uint8Array.of(34,33,169,0,1,0,0))
 }
 if(op===173){
  assert.equal(count,5760);count=0;waiting=true
  delay(()=>{waiting=false;acks++;p.receive(Uint8Array.of(34,33,170,0,0,0))},20)
 }
}}
p.data={async writeValueWithoutResponse(chunk){count+=chunk.length}}
for(let i=0;i<3;i++)await p.send(new Uint8Array(5760),100)
assert.equal(acks,3)
assert.deepEqual(ops,Array(3).fill([161,162,169,173]).flat())
p.cmd.writeValueWithoutResponse=async()=>p.receive(Uint8Array.of(34,33,161,0,8,0,0,0,0,80,30,0,1,1))
await assert.rejects(p.check(),/бумаги/)
console.log('PASS 3 copies + no paper')

// Verify the actual wire bytes, including the high byte of A9 and short tails.
for(const rows of [120,121,255,256,544,1024]){
 const link=new Printer()
 const input=Uint8Array.from({length:48*rows},(_,i)=>(i*31+17)&255)
 const output=[]
 let sent=0,ended=false,paused=false
 link.cmd={async writeValueWithoutResponse(packet){
  if(packet[2]===161)link.receive(Uint8Array.of(34,33,161,0,7,0,0,0,0,80,30,0,0))
  if(packet[2]===169){
   assert.equal(packet[6]+256*packet[7],rows)
   assert.equal(packet[8],48)
   link.receive(Uint8Array.of(34,33,169,0,1,0,0))
  }
  if(packet[2]===173){
   assert.deepEqual(Uint8Array.from(output),input)
   assert.equal(sent,input.length)
   ended=true
   link.receive(Uint8Array.of(34,33,170,0,0,0))
  }
 }}
 link.data={async writeValueWithoutResponse(chunk){
  assert.ok(chunk.length>0&&chunk.length<=20&&!paused)
  output.push(...chunk)
  if(output.length===100){
   paused=true
   link.receive(Uint8Array.of(170,1))
   delay(()=>{paused=false;link.receive(Uint8Array.of(170,0))},5)
  }
 }}
 await link.send(input,100,n=>{sent=n})
 assert.ok(ended)
}
const stalled=new Printer()
stalled.cmd={async writeValueWithoutResponse(){return new Promise(()=>{})}}
globalThis.setTimeout=(f,n)=>delay(f,n===7000?1:n)
await assert.rejects(stalled.check(),/Bluetooth/)
console.log('PASS all rows, pause/resume and write timeout')
