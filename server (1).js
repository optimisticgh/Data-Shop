
const http=require('http');const crypto=require('crypto');
const PAYSTACK_SECRET=process.env.PAYSTACK_SECRET_KEY;
const GH_TOKEN=process.env.GHDATACONNECT_API_TOKEN;
const PRICES={mtn:{1:4.70,2:9.40,3:14,5:23,10:45,20:88,30:130,50:215},telecel:{5:19.5,10:38,20:75,30:110,50:180,100:341},airteltigo:{1:3.95,2:7.9,5:19,10:37,20:72,25:95,50:185}};
const HTML=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Data Bundle Shop</title>
<style>body{font-family:system-ui;margin:0;background:#f6f7fb}main{max-width:520px;margin:auto;padding:20px}
.card{background:#fff;border-radius:16px;padding:18px;margin:12px 0}button{background:#111;color:#fff;border:0;padding:14px;border-radius:12px;width:100%;font-size:16px}
select,input{width:100%;padding:13px;margin:8px 0;border:1px solid #ddd;border-radius:12px;box-sizing:border-box}</style>
<main><h1>Buy Data Bundle</h1><p>Pay with MoMo, data delivers automatically.</p>
<div class="card">
<label>Network</label><select id="network"><option value="mtn">MTN</option><option value="telecel">Telecel</option><option value="airteltigo">AirtelTigo</option></select>
<label>Bundle</label><select id="capacity"></select>
<label>Number to receive data</label><input id="msisdn" placeholder="0241234567" inputmode="numeric">
<label>Your name</label><input id="name" placeholder="Name">
<button onclick="buy()">Pay Now</button><p id="msg"></p></div></main>
<script>
let PRICES={};
async function load(){PRICES=await(await fetch('/api/prices')).json();fill()}
function fill(){let n=network.value;capacity.innerHTML=Object.entries(PRICES[n]||{}).map(([gb,p])=>\`<option value="\${gb}">\${gb}GB - GH₵\${p.toFixed(2)}</option>\`).join('')}
network.onchange=fill;load();
async function buy(){msg.textContent='Opening payment...';
 let r=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({network:network.value,capacity:Number(capacity.value),msisdn:msisdn.value.trim(),name:name.value})});
 let j=await r.json(); if(j.authorization_url) location.href=j.authorization_url; else msg.textContent=j.error||'Error';}
</script>`;
let done={};
function send(res,code,type,body){res.writeHead(code,{'Content-Type':type});res.end(body)}
function json(res,code,obj){send(res,code,'application/json',JSON.stringify(obj))}
function readBody(req){return new Promise(r=>{let d=[];req.on('data',c=>d.push(c));req.on('end',()=>r(Buffer.concat(d)))})}
async function deliver(reference,meta){if(done[reference])return done[reference];
 const r=await fetch('https://ghdataconnect.com/api/v1/purchaseBundle',{method:'POST',headers:{Authorization:'Bearer '+GH_TOKEN,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({network:meta.network,msisdn:meta.msisdn,capacity:Number(meta.capacity),reference})});
 const j=await r.json().catch(()=>({}));done[reference]={meta,result:j};return done[reference]}
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/'&&req.method==='GET')return send(res,200,'text/html',HTML);
  if(req.url==='/api/prices')return json(res,200,PRICES);
  if(req.url==='/api/checkout'&&req.method==='POST'){
   const b=JSON.parse((await readBody(req)).toString()||'{}');
   const price=PRICES[b.network]&&PRICES[b.network][b.capacity];
   if(!price)return json(res,400,{error:'Bundle not available'});
   if(!/^0\d{9}$/.test(b.msisdn||''))return json(res,400,{error:'Enter correct 10-digit number'});
   const reference='ORDER-'+Date.now();
   const r=await fetch('https://api.paystack.co/transaction/initialize',{method:'POST',headers:{Authorization:'Bearer '+PAYSTACK_SECRET,'Content-Type':'application/json'},body:JSON.stringify({email:b.msisdn+'@customer.local',amount:Math.round(price*100),currency:'GHS',reference,channels:['mobile_money','card'],metadata:{network:b.network,capacity:b.capacity,msisdn:b.msisdn,name:b.name||''}})});
   const j=await r.json(); if(!j.status)return json(res,502,{error:j.message||'Paystack error'});
   return json(res,200,{authorization_url:j.data.authorization_url,reference});
  }
  if(req.url==='/webhook/paystack'&&req.method==='POST'){
   const raw=await readBody(req);
   const hash=crypto.createHmac('sha512',PAYSTACK_SECRET).update(raw).digest('hex');
   if(hash!==req.headers['x-paystack-signature'])return send(res,401,'text/plain','bad signature');
   const event=JSON.parse(raw.toString());send(res,200,'text/plain','ok');
   if(event.event==='charge.success')await deliver(event.data.reference,event.data.metadata||{});
   return;
  }
  send(res,404,'text/plain','Not found');
 }catch(e){json(res,500,{error:String(e)})}
});
server.listen(process.env.PORT||3000,()=>console.log('Running'));
