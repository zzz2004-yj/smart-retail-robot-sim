const C = window.SIM_CONFIG;

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;
const M = 70;
const scale = (W - 2 * M) / C.field.width;
const gridN = 60;
const cell = C.field.width / gridN;

let running = false;
let paused = false;
let robot, orders, obstacles, path, currentTarget, activeOrder, carry;
let state = "idle", stateTimer = 0, armPhase = 0;
let totalDistance = 0, replanCount = 0, simScore = 0, lastPos;

function m2p(x, y){ return {x:M + x*scale, y:M + y*scale}; }
function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function dist(a,b){ return Math.hypot(a.x-b.x, a.y-b.y); }
function deepCopy(x){ return JSON.parse(JSON.stringify(x)); }

function formatLocation(o){
  return `SHELF_${o.shelf}_L${o.level}_P${String(o.pos).padStart(2,"0")}`;
}
function formatAruco(o){
  return `Aruco_${o.shelf}${o.level}${o.pos}`;
}

function log(msg, tag="INFO"){
  const el = document.getElementById("log");
  const p = document.createElement("p");
  p.innerHTML = `<span class="tag">${tag}</span>${msg}`;
  el.prepend(p);
}

function reset(){
  const sz = C.startZone;
  robot = {x:sz.x+sz.w/2, y:sz.y+sz.h/2, theta:-Math.PI/2, r:C.robot.radius};
  orders = C.orders.map(o => ({...deepCopy(o), location_id:formatLocation(o), aruco:formatAruco(o), done:false, active:false}));
  obstacles = deepCopy(C.obstacles).map((o,i)=>({...o, id:o.id ?? i+1}));
  path = [];
  currentTarget = null;
  activeOrder = null;
  carry = null;
  state = "idle";
  stateTimer = 0;
  totalDistance = 0;
  replanCount = 0;
  simScore = 0;
  lastPos = {x:robot.x, y:robot.y};
  running = false;
  paused = false;
  document.getElementById("pauseBtn").textContent = "暂停";
  document.getElementById("manualObs").value = JSON.stringify(obstacles.map(({id,x,y,w,h})=>({id,x,y,w,h})), null, 2);
  document.getElementById("stageText").textContent = "状态：等待开始。点击“开始任务”后，机器人将自动执行订单调度、路径规划、定位抓取和送货循环。";
  renderOrders();
  updateMetrics();
  document.getElementById("log").innerHTML = "";
  log(`仿真初始化完成：${C.field.width}m × ${C.field.height}m 场地，${C.shelves.length} 组货架，${orders.length} 个订单。`, "INIT");
}

function shelfByName(name){
  return C.shelves.find(s => s.name === name);
}

function shelfSlot(order){
  const shelf = shelfByName(order.shelf);
  const colGap = shelf.slotColGap ?? 0.92;
  const rowGap = shelf.slotRowGap ?? 0.58;
  const sx = shelf.x + 0.52 + (order.pos - 1) * colGap;
  const sy = shelf.y + shelf.h + 0.55 + (order.level - 1) * rowGap;
  return {
    x:sx,
    y:sy,
    approach:{x:sx, y:shelf.y + shelf.h + 2.35},
    marker:formatAruco(order)
  };
}

function renderOrders(){
  const box = document.getElementById("orders");
  box.innerHTML = "";
  orders.forEach(o=>{
    const d = document.createElement("div");
    d.className = "order" + (o.done ? " done" : "") + (o.active ? " active" : "");
    d.innerHTML = `<div class="num">${o.id}</div><div><h3>${o.icon || "□"} ${o.good_name}</h3><p>${o.location_id} · ${o.aruco}</p></div>`;
    box.appendChild(d);
  });
}

function updateMetrics(){
  const done = orders.filter(o=>o.done).length;
  document.getElementById("doneNum").textContent = `${done}/${orders.length}`;
  document.getElementById("distNum").textContent = `${totalDistance.toFixed(1)}m`;
  document.getElementById("replanNum").textContent = replanCount;
  document.getElementById("scoreNum").textContent = simScore;
  document.getElementById("progressBar").style.width = `${done/orders.length*100}%`;
}

function chooseNextOrder(){
  const candidates = orders.filter(o=>!o.done);
  if(!candidates.length) return null;
  const strategy = document.getElementById("strategySelect").value;

  if(strategy === "sequence"){
    return candidates.sort((a,b)=>a.id-b.id)[0];
  }

  let best = null, bestCost = Infinity;
  const dpt = {x:C.deliveryPoint.x+C.deliveryPoint.w/2, y:C.deliveryPoint.y+C.deliveryPoint.h/2};

  candidates.forEach(o=>{
    const s = shelfSlot(o).approach;
    let cost;
    if(strategy === "shelfFirst"){
      cost = dist(robot, s);
    }else{
      cost = dist(robot, s) + dist(s, dpt);
    }
    if(cost < bestCost){
      bestCost = cost;
      best = o;
    }
  });
  return best;
}

function rectBlocked(x,y,r,pad=0.05){
  return x > r.x-pad && x < r.x+r.w+pad && y > r.y-pad && y < r.y+r.h+pad;
}

function isBlockedM(x,y){
  if(x < 0.15 || y < 0.15 || x > C.field.width-0.15 || y > C.field.height-0.15) return true;
  for(const s of C.shelves){
    if(rectBlocked(x,y,s,0.18)) return true;
  }
  for(const o of obstacles){
    if(rectBlocked(x,y,o,0.23)) return true;
  }
  return false;
}

function safetyPenalty(x,y){
  if(document.getElementById("pathSelect").value !== "safe") return 0;
  let penalty = 0;
  for(const o of obstacles){
    const cx = clamp(x, o.x, o.x+o.w);
    const cy = clamp(y, o.y, o.y+o.h);
    const d = Math.hypot(x-cx, y-cy);
    if(d < 1.0) penalty += (1.0-d) * 8;
  }
  return penalty;
}

function smoothPath(points){
  if(document.getElementById("pathSelect").value !== "smooth" || points.length < 3) return points;
  const result = [points[0]];
  for(let i=1;i<points.length-1;i++){
    const prev = result[result.length-1];
    const cur = points[i];
    const next = points[i+1];
    const a1 = Math.atan2(cur.y-prev.y, cur.x-prev.x);
    const a2 = Math.atan2(next.y-cur.y, next.x-cur.x);
    if(Math.abs(a1-a2) > 0.16) result.push(cur);
  }
  result.push(points[points.length-1]);
  return result;
}

function astar(start, goal){
  const sx = clamp(Math.round(start.x/cell),0,gridN-1);
  const sy = clamp(Math.round(start.y/cell),0,gridN-1);
  const gx = clamp(Math.round(goal.x/cell),0,gridN-1);
  const gy = clamp(Math.round(goal.y/cell),0,gridN-1);
  const key = (x,y)=>`${x},${y}`;
  const open = new Map(), came = new Map(), gscore = new Map(), fscore = new Map();
  const h = (x,y)=>Math.hypot(x-gx, y-gy);
  open.set(key(sx,sy), {x:sx,y:sy});
  gscore.set(key(sx,sy), 0);
  fscore.set(key(sx,sy), h(sx,sy));
  const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];

  let loops = 0;
  while(open.size && loops++ < 12000){
    let curK = null, cur = null, best = Infinity;
    for(const [k,n] of open){
      const fs = fscore.get(k) ?? Infinity;
      if(fs < best){ best=fs; curK=k; cur=n; }
    }

    if(cur.x === gx && cur.y === gy){
      const pts = [];
      let ck = curK, cn = cur;
      while(ck){
        pts.push({x:cn.x*cell, y:cn.y*cell});
        ck = came.get(ck);
        if(ck){
          const [xx,yy] = ck.split(",").map(Number);
          cn = {x:xx,y:yy};
        }
      }
      return smoothPath(pts.reverse().filter((_,i)=>i%2===0).concat([{x:goal.x,y:goal.y}]));
    }

    open.delete(curK);
    for(const [dx,dy] of dirs){
      const nx = cur.x+dx, ny = cur.y+dy;
      if(nx<0 || ny<0 || nx>=gridN || ny>=gridN) continue;
      const mx = nx*cell, my = ny*cell;
      if(isBlockedM(mx,my)) continue;
      const nk = key(nx,ny);
      const tentative = (gscore.get(curK) ?? Infinity) + Math.hypot(dx,dy) + safetyPenalty(mx,my);
      if(tentative < (gscore.get(nk) ?? Infinity)){
        came.set(nk, curK);
        gscore.set(nk, tentative);
        fscore.set(nk, tentative + h(nx,ny));
        open.set(nk, {x:nx,y:ny});
      }
    }
  }
  return [];
}

function planTo(target, tag="PLAN"){
  path = astar(robot, target);
  currentTarget = target;
  if(tag === "REPLAN") replanCount++;
  if(path.length){
    log(`路径规划完成：目标 (${target.x.toFixed(2)}, ${target.y.toFixed(2)})，路径节点 ${path.length} 个。`, tag);
  }else{
    log("路径规划失败，等待重新规划。", "WARN");
  }
  updateMetrics();
}

function startMission(){
  if(running) return;
  running = true;
  paused = false;
  log("收到订单 list_config 与 delivery_point，启动自主取送任务。", "TASK");
  nextCycle();
}

function nextCycle(){
  orders.forEach(o=>o.active=false);
  activeOrder = chooseNextOrder();

  if(!activeOrder){
    state = "complete";
    path = [];
    simScore += 20;
    document.getElementById("stageText").textContent = "状态：全部订单完成。机器人已完成连续取送循环。";
    log("全部订单完成：任务调度、取货、送货、循环判断流程结束。", "DONE");
    updateMetrics();
    renderOrders();
    return;
  }

  activeOrder.active = true;
  renderOrders();
  const slot = shelfSlot(activeOrder);
  state = "to_shelf";
  carry = null;
  stateTimer = 0;
  planTo(slot.approach, "PLAN");
  document.getElementById("stageText").textContent = `状态：选择订单 ${activeOrder.id}（${activeOrder.good_name}），前往 ${activeOrder.location_id}。`;
  log(`调度选择订单 ${activeOrder.id}：${activeOrder.good_name}，目标 ${activeOrder.location_id}。`, "SCHED");
}

function applyManualObstacles(){
  try{
    const arr = JSON.parse(document.getElementById("manualObs").value);
    obstacles = arr.map((o,i)=>({
      id:o.id ?? i+1,
      x:Number(o.x),
      y:Number(o.y),
      w:Number(o.w ?? 0.5),
      h:Number(o.h ?? 0.5)
    })).filter(o=>Number.isFinite(o.x)&&Number.isFinite(o.y)&&Number.isFinite(o.w)&&Number.isFinite(o.h));
    log(`已应用手动障碍物 ${obstacles.length} 个。`, "OBS");
    if(running && currentTarget) planTo(currentTarget, "REPLAN");
  }catch(e){
    log("手动障碍物 JSON 格式错误，请检查逗号、引号和括号。", "WARN");
  }
}

function randomObstacles(){
  const zone = C.dynamicZone;
  const count = 2 + Math.floor(Math.random()*2);
  obstacles = [];
  for(let i=0;i<count;i++){
    const x = zone.x + Math.random()*(zone.w-0.6);
    const y = zone.y + Math.random()*(zone.h-0.6);
    obstacles.push({id:i+1,x,y,w:0.55,h:0.55});
  }
  document.getElementById("manualObs").value = JSON.stringify(obstacles.map(({id,x,y,w,h})=>({id, x:+x.toFixed(2), y:+y.toFixed(2), w, h})), null, 2);
  log(`动态障碍区随机生成 ${obstacles.length} 个障碍物。`, "OBS");
  if(running && currentTarget) planTo(currentTarget, "REPLAN");
}

function tick(dt){
  if(!running || paused) return;
  const speedMul = parseFloat(document.getElementById("speedRange").value);
  armPhase += dt*5;
  if(lastPos) totalDistance += dist(robot, lastPos);
  lastPos = {x:robot.x, y:robot.y};

  if(state === "to_shelf" || state === "to_delivery"){
    if(path.length){
      const target = path[0];
      const speed = C.robot.baseSpeed * speedMul * dt;
      const dx = target.x - robot.x, dy = target.y - robot.y;
      const d = Math.hypot(dx,dy);
      if(d < speed){
        robot.x = target.x;
        robot.y = target.y;
        path.shift();
      }else{
        robot.x += dx/d*speed;
        robot.y += dy/d*speed;
        robot.theta = Math.atan2(dy,dx);
      }
    }else if(currentTarget && dist(robot,currentTarget) < 0.18){
      if(state === "to_shelf"){
        state = "aruco_align";
        stateTimer = 0;
        log(`识别 ${activeOrder.aruco}，进行最终位姿校准。`, "ARUCO");
        document.getElementById("stageText").textContent = `状态：到达货架，识别 ${activeOrder.aruco}，进行视觉伺服微调。`;
      }else{
        state = "place";
        stateTimer = 0;
        log(`抵达 ${C.deliveryPoint.name}，准备交付 ${carry?.good_name || ""}。`, "PLACE");
        document.getElementById("stageText").textContent = `状态：到达顾客接收平台，正在放置 ${carry?.good_name || ""}。`;
      }
    }else if(currentTarget){
      planTo(currentTarget, "REPLAN");
    }
  }else if(state === "aruco_align"){
    stateTimer += dt;
    robot.theta = -Math.PI/2 + Math.sin(stateTimer*5)*0.08;
    if(stateTimer > 1.2){
      state = "grasp";
      stateTimer = 0;
      log(`机械臂根据 ${activeOrder.location_id} 执行抓取动作。`, "GRASP");
      document.getElementById("stageText").textContent = `状态：机械臂抓取 ${activeOrder.good_name}。`;
    }
  }else if(state === "grasp"){
    stateTimer += dt;
    if(stateTimer > 1.0){
      carry = activeOrder;
      const dpt = {x:C.deliveryPoint.x+C.deliveryPoint.w/2, y:C.deliveryPoint.y+C.deliveryPoint.h/2};
      state = "to_delivery";
      stateTimer = 0;
      planTo(dpt, "PLAN");
      log("完成货架抓取，进入“取一件 → 送一件”配送阶段。", "MOVE");
    }
  }else if(state === "place"){
    stateTimer += dt;
    if(stateTimer > 1.0){
      if(carry){
        const o = orders.find(x=>x.id===carry.id);
        o.done = true;
        o.active = false;
        simScore += 12;
        log(`订单 ${o.id} 完成：${o.good_name} 已送达顾客接收平台，模拟加 12 分。`, "SCORE");
      }
      carry = null;
      updateMetrics();
      renderOrders();
      state = "transition";
      setTimeout(()=>{ if(running && state==="transition") nextCycle(); }, 250);
    }
  }
  updateMetrics();
}

function drawGrid(){
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle = "#07101e";
  ctx.fillRect(M,M,C.field.width*scale,C.field.height*scale);
  ctx.strokeStyle = "rgba(43,140,255,.16)";
  ctx.lineWidth = 1;
  for(let i=0;i<=C.field.width;i++){
    const x = M + i*scale;
    ctx.beginPath(); ctx.moveTo(x,M); ctx.lineTo(x,M+C.field.height*scale); ctx.stroke();
  }
  for(let i=0;i<=C.field.height;i++){
    const y = M + i*scale;
    ctx.beginPath(); ctx.moveTo(M,y); ctx.lineTo(M+C.field.width*scale,y); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(32,215,255,.55)";
  ctx.lineWidth = 2;
  ctx.strokeRect(M,M,C.field.width*scale,C.field.height*scale);
  ctx.fillStyle = "rgba(231,241,255,.78)";
  ctx.font = "bold 20px Microsoft YaHei, SimHei, sans-serif";
  ctx.fillText(`${C.field.width}m × ${C.field.height}m 智慧零售仿真场地`, M+14, M-18);
}

function drawRectM(r, fill, stroke, label){
  const p = m2p(r.x,r.y);
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke || fill;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(p.x,p.y,r.w*scale,r.h*scale,10);
  ctx.fill(); ctx.stroke();
  if(label){
    ctx.fillStyle = "#eaf5ff";
    ctx.font = "bold 20px Microsoft YaHei, SimHei, sans-serif";
    ctx.fillText(label, p.x+14, p.y+32);
  }
  ctx.restore();
}

function drawZones(){
  drawRectM(C.startZone, "rgba(33,209,138,.18)", "rgba(33,209,138,.85)", C.startZone.label);
  drawRectM(C.deliveryPoint, "rgba(155,140,255,.18)", "rgba(155,140,255,.90)", C.deliveryPoint.label);
  drawRectM(C.dynamicZone, "rgba(255,209,102,.05)", "rgba(255,209,102,.50)", C.dynamicZone.label);
  obstacles.forEach(o=>drawRectM(o, "rgba(255,92,122,.44)", "rgba(255,92,122,.95)", `障碍${o.id}`));
}

function drawShelves(){
  C.shelves.forEach(s=>{
    drawRectM(s, "rgba(43,140,255,.16)", "rgba(43,140,255,.85)", `货架 ${s.name}`);

    ctx.save();
    ctx.fillStyle = "rgba(180,210,255,.85)";
    ctx.font = "bold 15px Microsoft YaHei, SimHei, sans-serif";
    ctx.textAlign = "right";
    for(let level=1; level<=s.levels; level++){
      const pLevel = m2p(s.x+0.25, shelfSlot({shelf:s.name,pos:1,level}).y);
      ctx.fillText(`L${level}`, pLevel.x-12, pLevel.y+5);
    }
    ctx.restore();

    for(let level=1; level<=s.levels; level++){
      for(let pos=1; pos<=s.columns; pos++){
        const fake = {shelf:s.name, level, pos};
        const sl = shelfSlot(fake);
        const p = m2p(sl.x, sl.y);
        const order = orders.find(o=>o.shelf===s.name && o.level===level && o.pos===pos && !o.done);

        ctx.save();
        if(order){
          ctx.fillStyle = "rgba(255,209,102,.20)";
          ctx.strokeStyle = "rgba(255,209,102,.95)";
        }else{
          ctx.fillStyle = "rgba(43,140,255,.20)";
          ctx.strokeStyle = "rgba(32,215,255,.65)";
        }
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.x-42, p.y-24, 84, 48, 10);
        ctx.fill(); ctx.stroke();

        ctx.fillStyle = "#eaf8ff";
        ctx.font = "bold 25px Consolas, Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${s.name}${level}${pos}`, p.x, p.y);

        if(order){
          ctx.font = "22px Microsoft YaHei, SimHei, sans-serif";
          ctx.fillText(order.icon || "□", p.x+30, p.y-23);
        }
        ctx.restore();
      }
    }
  });
}

function drawPath(){
  if(!path || path.length < 2) return;
  ctx.save();
  ctx.strokeStyle = "rgba(255,209,102,.95)";
  ctx.lineWidth = 4;
  ctx.setLineDash([8,6]);
  ctx.beginPath();
  const rp = m2p(robot.x, robot.y);
  ctx.moveTo(rp.x, rp.y);
  path.forEach(pt=>{
    const p = m2p(pt.x, pt.y);
    ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.restore();
}

function drawArucoEffect(){
  if(state === "aruco_align" && activeOrder){
    const sl = shelfSlot(activeOrder);
    const p = m2p(sl.x, sl.y);
    ctx.save();
    ctx.strokeStyle = "rgba(32,215,255,.95)";
    ctx.lineWidth = 3;
    const r = 28 + Math.sin(Date.now()/90)*7;
    ctx.beginPath(); ctx.arc(p.x,p.y,r,0,Math.PI*2); ctx.stroke();
    ctx.fillStyle = "rgba(32,215,255,.95)";
    ctx.font = "bold 18px Microsoft YaHei, SimHei, sans-serif";
    ctx.fillText("Aruco视觉校准", p.x+36, p.y-8);
    ctx.restore();
  }
  if(state === "grasp" && activeOrder){
    const sl = shelfSlot(activeOrder);
    const p = m2p(sl.x, sl.y);
    const rp = m2p(robot.x, robot.y);
    ctx.save();
    ctx.strokeStyle = "rgba(255,209,102,.95)";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(rp.x,rp.y); ctx.lineTo(p.x,p.y); ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 18px Microsoft YaHei, SimHei, sans-serif";
    ctx.fillText("机械臂抓取中", p.x+36, p.y+18);
    ctx.restore();
  }
}

function drawRobot(){
  const p = m2p(robot.x, robot.y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(robot.theta);
  ctx.shadowColor = "rgba(32,215,255,.65)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#0f2743";
  ctx.strokeStyle = "#20d7ff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-25,-18,50,36,10);
  ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#21d18a";
  ctx.fillRect(7,-7,18,14);

  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 5;
  const armLen = 30 + Math.sin(armPhase)*4;
  ctx.beginPath();
  ctx.moveTo(6,0); ctx.lineTo(6+armLen,0); ctx.stroke();

  if(carry){
    ctx.font = "26px Microsoft YaHei, SimHei, sans-serif";
    ctx.fillText(carry.icon || "□", -9, -34);
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "#eaf5ff";
  ctx.font = "bold 18px Microsoft YaHei, SimHei, sans-serif";
  ctx.fillText("Robot", p.x-28, p.y-42);
  ctx.restore();
}

function draw(){
  drawGrid();
  drawZones();
  drawShelves();
  drawPath();
  drawArucoEffect();
  drawRobot();
  requestAnimationFrame(draw);
}

let last = performance.now();
function loop(now){
  const dt = Math.min(0.05, (now-last)/1000);
  last = now;
  tick(dt);
  requestAnimationFrame(loop);
}

document.getElementById("startBtn").onclick = startMission;
document.getElementById("pauseBtn").onclick = ()=>{
  paused = !paused;
  document.getElementById("pauseBtn").textContent = paused ? "继续" : "暂停";
  log(paused ? "任务暂停。" : "任务继续。", paused ? "PAUSE" : "RUN");
};
document.getElementById("resetBtn").onclick = reset;
document.getElementById("applyObsBtn").onclick = applyManualObstacles;
document.getElementById("randomObsBtn").onclick = randomObstacles;
document.getElementById("pathSelect").onchange = ()=>{
  if(running && currentTarget) planTo(currentTarget, "REPLAN");
  log("路径优化策略已切换。", "CFG");
};
document.getElementById("strategySelect").onchange = ()=>{
  log("订单调度策略已切换，下一轮订单选择将按新策略执行。", "CFG");
};

CanvasRenderingContext2D.prototype.roundRect = CanvasRenderingContext2D.prototype.roundRect || function(x,y,w,h,r){
  if(w < 2*r) r = w/2;
  if(h < 2*r) r = h/2;
  this.beginPath();
  this.moveTo(x+r,y);
  this.arcTo(x+w,y,x+w,y+h,r);
  this.arcTo(x+w,y+h,x,y+h,r);
  this.arcTo(x,y+h,x,y,r);
  this.arcTo(x,y,x+w,y,r);
  this.closePath();
  return this;
};

reset();
draw();
requestAnimationFrame(loop);
