const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const radarCanvas = document.getElementById("radarCanvas");
const rctx = radarCanvas.getContext("2d");

const map = [
  "111111111111111111",
  "100000000000000001",
  "102111101111111101",
  "100100100000001001",
  "111101111011101101",
  "100001000010100001",
  "101111110010111101",
  "100000010000100001",
  "111011011111101101",
  "100010000000001001",
  "101110111011111101",
  "100000100010000001",
  "111110101110111101",
  "100000100000000001",
  "101111111011111101",
  "100000000000000001",
  "111111111111111111"
];

const player = { x: 1.7, y: 1.7, angle: 0, health: 100, energy: 100, shards: 0 };
const keys = {};
const shards = [
  { x: 9.5, y: 1.6, taken: false },
  { x: 10.5, y: 7.5, taken: false },
  { x: 14.5, y: 13.5, taken: false }
];
const enemies = [
  { x: 6.5, y: 3.5, angle: 0, alert: 0, health: 3 },
  { x: 13.5, y: 5.5, angle: 2, alert: 0, health: 3 },
  { x: 3.5, y: 11.5, angle: 1, alert: 0, health: 3 },
  { x: 14.5, y: 15.5, angle: 3, alert: 0, health: 3 }
];

let started = false;
let won = false;
let last = performance.now();
let messageTimer;
let bob = 0;
let firePulse = 0;

function resize() {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
}
addEventListener("resize", resize);
resize();

function isWall(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  return iy < 0 || iy >= map.length || ix < 0 || ix >= map[0].length || map[iy][ix] !== "0";
}

function showMessage(text, duration = 1800) {
  const el = document.getElementById("message");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => el.classList.remove("show"), duration);
}

function castRay(angle) {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  let distance = 0;
  let hitType = "wall";
  let side = 0;
  while (distance < 20) {
    distance += 0.025;
    const x = player.x + cos * distance;
    const y = player.y + sin * distance;
    if (isWall(x, y)) {
      const fx = x - Math.floor(x);
      const fy = y - Math.floor(y);
      side = fx < 0.05 || fx > 0.95 ? 1 : 0;
      hitType = map[Math.floor(y)][Math.floor(x)];
      break;
    }
  }
  return { distance, side, hitType };
}

function drawWorld() {
  const w = canvas.width;
  const h = canvas.height;
  const horizon = h * 0.48 + Math.sin(bob) * 3;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#08131a");
  sky.addColorStop(.55, "#10252a");
  sky.addColorStop(1, "#0a1517");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);

  ctx.fillStyle = "#020607";
  ctx.fillRect(0, horizon, w, h - horizon);

  const floor = ctx.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, "#071012");
  floor.addColorStop(.5, "#061012");
  floor.addColorStop(1, "#020405");
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, w, h - horizon);

  ctx.globalAlpha = .13;
  ctx.strokeStyle = "#70fff1";
  ctx.lineWidth = 1;
  for (let i = 1; i < 15; i++) {
    const y = horizon + ((h - horizon) * i * i) / (15 * 15);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  for (let i = -12; i <= 12; i++) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * 8, horizon);
    ctx.lineTo(w / 2 + i * w * .1, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const fov = Math.PI / 3;
  const strip = Math.ceil(w / 420);
  const zBuffer = new Array(w).fill(20);
  for (let x = 0; x < w; x += strip) {
    const rayAngle = player.angle - fov / 2 + (x / w) * fov;
    const ray = castRay(rayAngle);
    const corrected = ray.distance * Math.cos(rayAngle - player.angle);
    zBuffer[x] = corrected;
    const wallH = Math.min(h * 2, h / corrected);
    const top = horizon - wallH / 2;
    const shade = Math.max(0, 1 - corrected / 18);
    const r = Math.floor(8 + 18 * shade);
    const g = Math.floor(28 + 68 * shade);
    const b = Math.floor(32 + 64 * shade);
    ctx.fillStyle = ray.side ? `rgb(${r},${g},${b})` : `rgb(${r + 8},${g + 18},${b + 18})`;
    ctx.fillRect(x, top, strip + 1, wallH);

    if (ray.distance < 7) {
      ctx.fillStyle = `rgba(112,255,241,${.08 * shade})`;
      ctx.fillRect(x, top + wallH * .2, strip + 1, Math.max(1, wallH * .015));
      ctx.fillRect(x, top + wallH * .78, strip + 1, Math.max(1, wallH * .012));
    }
  }

  drawSprites(zBuffer);
  drawWeapon(w, h);
}

function drawSprites(zBuffer) {
  const w = canvas.width;
  const h = canvas.height;
  const horizon = h * 0.48 + Math.sin(bob) * 3;
  const fov = Math.PI / 3;
  const objects = [];
  shards.forEach(s => {
    if (!s.taken) objects.push({ ...s, kind: "shard" });
  });
  enemies.forEach(e => {
    if (e.health > 0) objects.push({ ...e, kind: "enemy" });
  });
  objects.sort((a, b) => distanceTo(a) - distanceTo(b));

  objects.forEach(obj => {
    const dx = obj.x - player.x;
    const dy = obj.y - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    let angle = Math.atan2(dy, dx) - player.angle;
    while (angle < -Math.PI) angle += Math.PI * 2;
    while (angle > Math.PI) angle -= Math.PI * 2;
    if (Math.abs(angle) > fov * .7) return;
    const screenX = (0.5 + angle / fov) * w;
    const size = Math.min(h * 1.5, h / dist);
    const cx = Math.floor(screenX);
    if (zBuffer[Math.max(0, Math.min(w - 1, cx))] < dist) return;

    if (obj.kind === "shard") {
      const pulse = 1 + Math.sin(performance.now() / 180) * .12;
      ctx.save();
      ctx.translate(screenX, horizon - size * .08);
      ctx.rotate(performance.now() / 900);
      ctx.shadowColor = "#70fff1";
      ctx.shadowBlur = 30;
      ctx.fillStyle = "rgba(112,255,241,.9)";
      ctx.beginPath();
      ctx.moveTo(0, -size * .18 * pulse);
      ctx.lineTo(size * .11 * pulse, 0);
      ctx.lineTo(0, size * .22 * pulse);
      ctx.lineTo(-size * .11 * pulse, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#eff";
      ctx.stroke();
      ctx.restore();
    } else {
      const y = horizon - size * .12;
      ctx.save();
      ctx.translate(screenX, y);
      ctx.scale(1, 1);
      ctx.shadowColor = obj.alert > 0 ? "#ff3f75" : "#ff3fd0";
      ctx.shadowBlur = 12;
      ctx.fillStyle = obj.alert > 0 ? "#ff5a77" : "#b82e9d";
      ctx.fillRect(-size * .09, -size * .19, size * .18, size * .24);
      ctx.fillStyle = "#ffb3ef";
      ctx.fillRect(-size * .055, -size * .16, size * .11, size * .035);
      ctx.strokeStyle = "#ffc4ef";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-size * .07, -size * .02); ctx.lineTo(-size * .13, size * .12);
      ctx.moveTo(size * .07, -size * .02); ctx.lineTo(size * .13, size * .12);
      ctx.stroke();
      ctx.restore();
    }
  });
}

function drawWeapon(w, h) {
  ctx.save();
  const pulse = firePulse > 0 ? firePulse * 16 : 0;
  ctx.translate(w / 2 + pulse * .15, h - h * .13 + Math.sin(bob) * 2);
  ctx.fillStyle = "#11191b";
  ctx.strokeStyle = "#70fff1";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-70, 90); ctx.lineTo(-55, 10); ctx.lineTo(-25, -20);
  ctx.lineTo(25, -20); ctx.lineTo(55, 10); ctx.lineTo(70, 90);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#26383a";
  ctx.fillRect(-18, -42, 36, 28);
  ctx.fillStyle = "#70fff1";
  ctx.shadowColor = "#70fff1";
  ctx.shadowBlur = 12;
  ctx.fillRect(-3, -48, 6, 18);
  if (firePulse > 0) {
    ctx.fillStyle = "rgba(220,255,249,.9)";
    ctx.beginPath();
    ctx.moveTo(-5, -52); ctx.lineTo(0, -100 - firePulse * 20); ctx.lineTo(5, -52); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  firePulse *= .78;
  if (firePulse < .02) firePulse = 0;
}

function distanceTo(obj) {
  return (obj.x - player.x) ** 2 + (obj.y - player.y) ** 2;
}

function update(dt) {
  if (!started || won) return;
  bob += dt * (keys.w || keys.s ? 7 : 2);

  let moveX = 0;
  let moveY = 0;
  const sprint = keys.Shift && player.energy > 1;
  const speed = (sprint ? 3.5 : 2.25) * dt;
  if (keys.w) { moveX += Math.cos(player.angle) * speed; moveY += Math.sin(player.angle) * speed; }
  if (keys.s) { moveX -= Math.cos(player.angle) * speed; moveY -= Math.sin(player.angle) * speed; }
  if (keys.a) { moveX += Math.cos(player.angle - Math.PI / 2) * speed; moveY += Math.sin(player.angle - Math.PI / 2) * speed; }
  if (keys.d) { moveX += Math.cos(player.angle + Math.PI / 2) * speed; moveY += Math.sin(player.angle + Math.PI / 2) * speed; }

  if (!isWall(player.x + moveX * 1.1, player.y)) player.x += moveX;
  if (!isWall(player.x, player.y + moveY * 1.1)) player.y += moveY;
  player.energy = Math.max(0, Math.min(100, player.energy + (sprint ? -25 : 13) * dt));

  if (keys.ArrowLeft) player.angle -= 1.8 * dt;
  if (keys.ArrowRight) player.angle += 1.8 * dt;

  let nearby = false;
  shards.forEach(s => {
    if (!s.taken && Math.hypot(s.x - player.x, s.y - player.y) < .55) {
      nearby = true;
    }
  });
  document.getElementById("interaction").style.display = nearby ? "block" : "none";

  enemies.forEach(enemy => {
    if (enemy.health <= 0) return;
    const dist = Math.hypot(enemy.x - player.x, enemy.y - player.y);
    if (dist < 7) {
      const angleTo = Math.atan2(player.y - enemy.y, player.x - enemy.x);
      let diff = angleTo - enemy.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      enemy.angle += diff * dt * 2;
      enemy.alert += dt;
      if (dist > 1.1) {
        const ex = enemy.x + Math.cos(enemy.angle) * dt * .45;
        const ey = enemy.y + Math.sin(enemy.angle) * dt * .45;
        if (!isWall(ex, enemy.y)) enemy.x = ex;
        if (!isWall(enemy.x, ey)) enemy.y = ey;
      }
      if (enemy.alert > 1.2 && dist < 4) {
        player.health -= dt * 5;
        document.getElementById("damage").style.opacity = .65;
        setTimeout(() => document.getElementById("damage").style.opacity = 0, 60);
      }
    } else {
      enemy.alert = Math.max(0, enemy.alert - dt);
      enemy.angle += Math.sin(performance.now() / 1500 + enemy.x) * dt * .2;
    }
  });

  if (player.health <= 0) {
    player.health = 100;
    player.x = 1.7; player.y = 1.7;
    showMessage("SYSTEM RESTORE // TRACING FAILED", 2200);
  }

  updateHUD();
}

function updateHUD() {
  document.getElementById("healthText").textContent = Math.ceil(player.health);
  document.getElementById("healthBar").style.width = player.health + "%";
  document.getElementById("energyText").textContent = Math.ceil(player.energy);
  document.getElementById("energyBar").style.width = player.energy + "%";
  document.getElementById("shardCount").textContent = player.shards + " / 3";
  document.getElementById("shardProgress").style.width = (player.shards / 3 * 100) + "%";
}

function interact() {
  if (!started) return;
  shards.forEach(s => {
    if (!s.taken && Math.hypot(s.x - player.x, s.y - player.y) < .55) {
      s.taken = true;
      player.shards++;
      showMessage(player.shards === 3 ? "ALL SHARDS RESTORED // EXIT LOCATED" : "CORE SHARD ACQUIRED // " + (3 - player.shards) + " REMAIN");
    }
  });
  if (player.shards === 3 && Math.hypot(player.x - 16, player.y - 15) < 1.2) {
    win();
  }
}

function fire() {
  if (!started || won) return;
  firePulse = 1;
  let target = null;
  let bestAngle = .18;
  enemies.forEach(enemy => {
    if (enemy.health <= 0) return;
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const dist = Math.hypot(dx, dy);
    let angle = Math.atan2(dy, dx) - player.angle;
    while (angle > Math.PI) angle -= Math.PI * 2;
    while (angle < -Math.PI) angle += Math.PI * 2;
    if (Math.abs(angle) < bestAngle && dist < 8) {
      const ray = castRay(player.angle + angle);
      if (ray.distance >= dist - .3) { target = enemy; bestAngle = Math.abs(angle); }
    }
  });
  if (target) {
    target.health--;
    target.alert = 3;
    if (target.health <= 0) showMessage("HOSTILE ENTITY PURGED");
  }
}

function win() {
  won = true;
  const title = document.getElementById("title");
  title.style.display = "grid";
  title.querySelector(".eyebrow").innerHTML = "<i></i> GRID RESTORE // SUCCESS";
  title.querySelector("h1").innerHTML = "GRID<span>//</span>SAVED";
  title.querySelector("p").textContent = "ALL SYSTEMS RESTORED";
  title.querySelector("button").innerHTML = "ENTER AGAIN <b>↻</b>";
  document.getElementById("hud").classList.add("hidden");
}

function drawRadar() {
  const size = radarCanvas.width;
  rctx.clearRect(0, 0, size, size);
  rctx.save();
  rctx.translate(size / 2, size / 2);
  rctx.strokeStyle = "rgba(112,255,241,.18)";
  rctx.lineWidth = 1;
  [30, 60, 80].forEach(r => { rctx.beginPath(); rctx.arc(0, 0, r, 0, Math.PI * 2); rctx.stroke(); });
  rctx.beginPath(); rctx.moveTo(-80, 0); rctx.lineTo(80, 0); rctx.moveTo(0, -80); rctx.lineTo(0, 80); rctx.stroke();

  const scale = 8;
  shards.forEach(s => {
    if (s.taken) return;
    const x = (s.x - player.x) * scale;
    const y = (s.y - player.y) * scale;
    rctx.rotate(-player.angle);
    rctx.fillStyle = "#70fff1";
    rctx.fillRect(x - 2, y - 2, 4, 4);
    rctx.rotate(player.angle);
  });
  enemies.forEach(e => {
    if (e.health <= 0) return;
    let x = (e.x - player.x) * scale;
    let y = (e.y - player.y) * scale;
    rctx.fillStyle = e.alert > 0 ? "#ff5577" : "#ff8cdb";
    rctx.beginPath(); rctx.arc(x, y, 2.5, 0, Math.PI * 2); rctx.fill();
  });
  rctx.rotate(-player.angle);
  rctx.fillStyle = "#eff";
  rctx.beginPath(); rctx.moveTo(0, -7); rctx.lineTo(5, 6); rctx.lineTo(-5, 6); rctx.closePath(); rctx.fill();
  rctx.restore();
}

function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  update(dt);
  drawWorld();
  drawRadar();
  requestAnimationFrame(loop);
}

addEventListener("keydown", e => {
  keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = true;
  if (e.key.toLowerCase() === "e") interact();
  if (e.code === "Space") fire();
});
addEventListener("keyup", e => {
  keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false;
});
canvas.addEventListener("click", () => {
  if (started && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
});
document.addEventListener("mousemove", e => {
  if (document.pointerLockElement === canvas) player.angle += e.movementX * .0022;
});
canvas.addEventListener("mousedown", fire);

document.getElementById("startButton").addEventListener("click", () => {
  if (won) location.reload();
  started = true;
  document.getElementById("title").style.display = "none";
  document.getElementById("hud").classList.remove("hidden");
  canvas.requestPointerLock?.();
  showMessage("OBJECTIVE // RESTORE CORE SHARDS", 2500);
});

const joystick = document.getElementById("joystick");
let joystickActive = false;
joystick.addEventListener("pointerdown", e => { joystickActive = true; joystick.setPointerCapture(e.pointerId); });
joystick.addEventListener("pointermove", e => {
  if (!joystickActive) return;
  const r = joystick.getBoundingClientRect();
  const x = e.clientX - (r.left + r.width / 2);
  const y = e.clientY - (r.top + r.height / 2);
  keys.w = y < -15; keys.s = y > 15; keys.a = x < -15; keys.d = x > 15;
  joystick.querySelector("i").style.transform = `translate(${Math.max(-20, Math.min(20, x))}px,${Math.max(-20, Math.min(20, y))}px)`;
});
joystick.addEventListener("pointerup", () => {
  joystickActive = false; keys.w = keys.s = keys.a = keys.d = false;
  joystick.querySelector("i").style.transform = "";
});
document.getElementById("touchAction").addEventListener("pointerdown", interact);

requestAnimationFrame(loop);
