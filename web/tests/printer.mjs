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
