// 2Dオフィスの描画。ゲーム状態を読むだけで、変更はしない（ロジックと演出の分離）。
import type { Employee, GameState, Looks } from '../core/types';
import { getProject, sesProjects } from '../core/util';
import { isArriving } from '../core/actions';
import { teamLeader } from '../core/team';
import { contractProjects, teamOf } from '../core/util';

export const W = 400, H = 250;
const SKIN = ['#f6d2b3', '#e8b48c', '#c98d64', '#8d5a3b'];
const HAIR = ['#2b2320', '#5a3a26', '#8a5a2b', '#c9a15a', '#3d3a4a', '#a04a3a'];
const SHIRT = ['#3f7fc4', '#e06a4e', '#4aa37a', '#f0b43a', '#7c5cc4', '#2f9aa8', '#d96a9a', '#56616e'];

export interface Hit { id: string; x: number; y: number; w: number; h: number }
const FONT = '"DotGothic16", "M PLUS 1p", sans-serif';

function px(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); }

/** 社員スプライト（12x18）。pose: sit=座り(手元が隠れる), stand, happy */
export function drawPerson(c: CanvasRenderingContext2D, L: Looks, x: number, y: number, pose: 'sit' | 'stand' | 'happy', t: number, typing = false) {
  const skin = SKIN[L.skin % 4], hair = HAIR[L.hair % 6], shirt = SHIRT[L.shirt % 8];
  const bob = pose === 'happy' ? (Math.floor(t / 4) % 2) : 0;
  y -= bob;
  // 胴体
  px(c, x + 2, y + 10, 8, pose === 'sit' ? 5 : 7, shirt);
  px(c, x + 2, y + 10, 8, 1, 'rgba(255,255,255,.25)');
  // 腕
  const arm = typing ? (Math.floor(t / 2) % 2) : 0;
  if (pose === 'happy') { px(c, x, y + 6, 2, 5, shirt); px(c, x + 10, y + 6, 2, 5, shirt); px(c, x, y + 5, 2, 2, skin); px(c, x + 10, y + 5, 2, 2, skin); }
  else { px(c, x + 1, y + 11 + arm, 2, 4, shirt); px(c, x + 9, y + 11 + (1 - arm) * (typing ? 1 : 0), 2, 4, shirt); }
  if (pose !== 'sit') { px(c, x + 3, y + 17, 2, 2, '#3a3440'); px(c, x + 7, y + 17, 2, 2, '#3a3440'); }
  // 頭
  px(c, x + 2, y + 2, 8, 8, skin);
  px(c, x + 1, y + 4, 1, 3, skin); px(c, x + 10, y + 4, 1, 3, skin);
  // 髪
  px(c, x + 2, y + 1, 8, 3, hair);
  const st = L.hairStyle % 4;
  if (st === 0) { px(c, x + 1, y + 2, 1, 3, hair); px(c, x + 10, y + 2, 1, 3, hair); }
  if (st === 1) { px(c, x + 1, y + 2, 1, 7, hair); px(c, x + 10, y + 2, 1, 7, hair); }
  if (st === 2) { px(c, x + 3, y, 6, 1, hair); px(c, x + 2, y + 4, 3, 1, hair); }
  if (st === 3) { px(c, x + 1, y + 2, 1, 4, hair); px(c, x + 10, y + 2, 1, 4, hair); px(c, x + 9, y, 3, 3, hair); }
  // 目・口
  px(c, x + 4, y + 6, 1, 1, '#2a2226'); px(c, x + 7, y + 6, 1, 1, '#2a2226');
  if (pose === 'happy') px(c, x + 5, y + 8, 2, 1, '#b4473c');
}

/** 小さなアバター画像（DOM用）をキャッシュして返す */
const avatarCache = new Map<string, string>();
export function avatarURL(L: Looks): string {
  const k = `${L.skin}-${L.hair}-${L.hairStyle}-${L.shirt}`;
  const hit = avatarCache.get(k); if (hit) return hit;
  const cv = document.createElement('canvas'); cv.width = 14; cv.height = 14;
  const c = cv.getContext('2d')!;
  drawPerson(c, L, 1, 1, 'stand', 0);
  const url = cv.toDataURL(); avatarCache.set(k, url); return url;
}

function desk(c: CanvasRenderingContext2D, x: number, y: number, on: boolean, t: number) {
  px(c, x, y + 10, 30, 12, '#b07a4a'); px(c, x, y + 10, 30, 2, '#c99364'); px(c, x + 2, y + 22, 2, 6, '#7a5232'); px(c, x + 26, y + 22, 2, 6, '#7a5232');
  px(c, x + 8, y, 14, 10, '#2c3440'); px(c, x + 9, y + 1, 12, 7, on ? (Math.floor(t / 6) % 3 === 0 ? '#7fd0e8' : '#68c0dc') : '#3b4654');
  if (on) { px(c, x + 10, y + 3, 6, 1, '#e8fbff'); px(c, x + 10, y + 5, 8, 1, '#c2f0ff'); }
  px(c, x + 13, y + 8, 4, 2, '#2c3440');
}

function bubble(c: CanvasRenderingContext2D, x: number, y: number, txt: string, col: string) {
  px(c, x, y, 9, 8, '#fff'); px(c, x + 3, y + 8, 2, 2, '#fff');
  c.fillStyle = col; c.font = `bold 8px ${FONT}`; c.textBaseline = 'top'; c.fillText(txt, x + 2, y);
}

export interface DrawOpts { selected?: string | null; homecoming?: boolean }

export function drawOffice(c: CanvasRenderingContext2D, s: GameState, t: number, o: DrawOpts = {}): Hit[] {
  const hits: Hit[] = [];
  c.imageSmoothingEnabled = false;
  // 壁
  px(c, 0, 0, W, 64, '#e7efe9'); px(c, 0, 60, W, 4, '#c3d3c8');
  // 窓
  for (const wx of [14, 86]) {
    px(c, wx, 10, 60, 38, '#8a9a93'); px(c, wx + 2, 12, 56, 34, '#9fd6f0');
    px(c, wx + 2, 34, 56, 12, '#b7e3f5'); px(c, wx + 29, 12, 2, 34, '#8a9a93');
    px(c, wx + 6 + ((t / 8) % 40), 18, 12, 4, '#fff');
  }
  // 床
  px(c, 0, 64, W, H - 64, '#d9b48a');
  for (let y = 64; y < H; y += 12) px(c, 0, y, W, 1, '#cfa77b');
  for (let y = 64, r = 0; y < H; y += 12, r++) for (let x = (r % 2) * 20; x < W; x += 40) px(c, x, y, 1, 12, '#cfa77b');
  // 客先ボード
  drawClientBoard(c, s, t, hits, o.homecoming);
  // 研修コーナー
  px(c, 284, 74, 104, 64, 'rgba(255,255,255,.28)');
  px(c, 296, 66, 52, 26, '#f7f7f2'); px(c, 296, 66, 52, 2, '#9aa5a0'); px(c, 300, 72, 24, 2, '#3f7fc4'); px(c, 300, 77, 36, 2, '#e06a4e'); px(c, 300, 82, 18, 2, '#4aa37a');
  label(c, '研修', 352, 76);
  // 休憩スペース
  px(c, 284, 168, 104, 70, 'rgba(255,255,255,.22)');
  px(c, 292, 206, 64, 14, '#4aa37a'); px(c, 292, 200, 64, 8, '#5cb98d'); px(c, 290, 200, 4, 20, '#3f8f68'); px(c, 354, 200, 4, 20, '#3f8f68');
  px(c, 368, 186, 14, 22, '#56616e'); px(c, 371, 190, 8, 6, '#2c3440'); px(c, 372, 199, 6, 4, '#c97a4a');
  px(c, 296, 176, 8, 10, '#7a5232'); px(c, 293, 168, 14, 10, '#4aa37a'); px(c, 296, 165, 8, 5, '#5cb98d');
  label(c, '休憩', 340, 176);

  const inOffice = s.employees.filter(e => !isArriving(s, e));
  if (o.homecoming) { drawHomecoming(c, s, t, hits); return hits; }
  drawProps(c, s, t);

  // デスク配置
  const seats = s.seats;
  const cols = seats > 6 ? 5 : 3;
  const desksPos: { x: number; y: number }[] = [];
  for (let i = 0; i < seats; i++) {
    const r = Math.floor(i / cols), col = i % cols;
    desksPos.push({ x: 18 + col * (seats > 6 ? 52 : 80), y: 82 + r * 56 });
  }
  const atDesk = s.employees.filter(e => !isArriving(s, e));
  const deskOwner = (i: number) => atDesk[i];
  const training: Employee[] = [], resting: Employee[] = [];
  const leaders = new Set(contractProjects(s).map(p => teamLeader(teamOf(s, p.id))?.id).filter(Boolean));
  desksPos.forEach((d, i) => {
    const e = deskOwner(i);
    const working = !!e && (e.assign.kind === 'contract' || e.assign.kind === 'internal');
    if (working) drawPerson(c, e.looks, d.x + 9, d.y - 6, 'sit', t + i * 3, true);
    if (working && leaders.has(e.id)) { const cx = d.x + 11, cy = d.y - 10; px(c, cx, cy + 2, 8, 2, '#f2b53a'); px(c, cx, cy, 2, 2, '#f2b53a'); px(c, cx + 3, cy - 1, 2, 3, '#f2b53a'); px(c, cx + 6, cy, 2, 2, '#f2b53a'); }
    desk(c, d.x, d.y, working, t + i * 5);
    if (e && working) { status(c, e, d.x + 9, d.y - 18, t); hits.push({ id: e.id, x: d.x, y: d.y - 18, w: 30, h: 46 }); if (o.selected === e.id) sel(c, d.x + 4, d.y - 9, t); }
    if (e && e.assign.kind === 'ses') { px(c, d.x + 2, d.y + 12, 26, 9, '#3f7fc4'); c.fillStyle = '#fff'; c.font = `7px ${FONT}`; c.textBaseline = 'top'; c.fillText('常駐中', d.x + 4, d.y + 13); hits.push({ id: e.id, x: d.x, y: d.y, w: 30, h: 28 }); }
    if (e && e.assign.kind === 'training') training.push(e);
    if (e && (e.assign.kind === 'rest' || e.assign.kind === 'idle')) resting.push(e);
    if (!e) { px(c, d.x + 10, d.y + 24, 10, 4, '#a7b3ad'); }
  });
  training.forEach((e, i) => {
    const x = 292 + (i % 5) * 18, y = 100 + Math.floor(i / 5) * 20;
    drawPerson(c, e.looks, x, y, 'stand', t + i * 7);
    status(c, e, x, y - 12, t);
    hits.push({ id: e.id, x, y: y - 12, w: 14, h: 32 }); if (o.selected === e.id) sel(c, x - 2, y - 2, t);
  });
  // 休憩スペース：人数が多いときは1列に7人まで並べ、3列（最大21人）で範囲内に収める
  const rCols = resting.length > 8 ? 7 : 4, rTop = resting.length > 8 ? 176 : 186;
  resting.forEach((e, i) => {
    const x = (rCols === 7 ? 288 : 296) + (i % rCols) * 14, y = rTop + Math.floor(i / rCols) * 22;
    drawPerson(c, e.looks, x, y, 'sit', t);
    if (e.assign.kind === 'rest') { c.fillStyle = '#4a6a8a'; c.font = `8px ${FONT}`; c.fillText('Zz', x + 8, y - 6 - (Math.floor(t / 6) % 2)); }
    else status(c, e, x, y - 12, t);
    hits.push({ id: e.id, x, y: y - 10, w: 14, h: 30 }); if (o.selected === e.id) sel(c, x - 2, y - 2, t);
  });
  // メンター線
  for (const m of inOffice) {
    if (!m.mentorOf) continue;
    const a = hits.find(h => h.id === m.id), b = hits.find(h => h.id === m.mentorOf);
    if (!a || !b || m.assign.kind === 'ses') continue;
    c.strokeStyle = 'rgba(224,106,78,.7)'; c.setLineDash([2, 2]); c.beginPath(); c.moveTo(a.x + a.w / 2, a.y + 6); c.lineTo(b.x + b.w / 2, b.y + 6); c.stroke(); c.setLineDash([]);
  }
  return hits;
}

/** 生活感の小物（空いている床を埋める）。席数で空いている場所が変わる */
function drawProps(c: CanvasRenderingContext2D, s: GameState, t: number) {
  const rows = Math.ceil(s.seats / (s.seats > 6 ? 5 : 3));
  // 観葉植物（右端）
  const plant = (x: number, y: number) => { px(c, x + 2, y + 10, 8, 8, '#b5643c'); px(c, x + 2, y + 10, 8, 2, '#c97a4a'); px(c, x, y + 2, 12, 9, '#3f8f68'); px(c, x + 2, y, 8, 4, '#5cb98d'); px(c, x + 4, y + 4, 3, 3, '#6fcf9d'); };
  plant(266, 72);
  // 本棚（右端）
  px(c, 264, 100, 16, 34, '#8a5a35'); px(c, 265, 101, 14, 32, '#a8744a');
  const books = ['#3f7fc4', '#e06a4e', '#f0b43a', '#4aa37a', '#7c5cc4', '#2f9aa8'];
  for (let r = 0; r < 3; r++) { px(c, 265, 111 + r * 10, 14, 1, '#6b4426'); for (let k = 0; k < 4; k++) px(c, 266 + k * 3, 103 + r * 10, 2, 8, books[(k + r * 2) % books.length]); }
  // 壁の時計
  px(c, 152, 22, 10, 10, '#f7f7f2'); px(c, 152, 22, 10, 1, '#56616e'); px(c, 156, 24, 1, 4, '#2c3440'); px(c, 156, 27, 3, 1, '#e06a4e');
  if (rows <= 2) {
    const y0 = 82 + rows * 56 - 12; // デスクの下の空いた床
    // ラグと打ち合わせテーブル
    px(c, 40, y0 + 6, 150, 46, '#cfe3d7'); px(c, 40, y0 + 6, 150, 2, '#b8d3c3');
    px(c, 78, y0 + 18, 74, 18, '#b07a4a'); px(c, 78, y0 + 18, 74, 3, '#c99364');
    for (const cx of [84, 104, 124, 140]) { px(c, cx, y0 + 12, 8, 6, '#56616e'); px(c, cx, y0 + 38, 8, 6, '#56616e'); }
    px(c, 96, y0 + 22, 10, 6, '#f7f7f2'); px(c, 118, y0 + 24, 6, 5, '#fff'); px(c, 119, y0 + 22, 4, 2, '#c97a4a'); // 資料とマグ
    // 複合機
    px(c, 206, y0 + 10, 26, 22, '#d5dbd8'); px(c, 206, y0 + 10, 26, 4, '#aeb8b3'); px(c, 210, y0 + 16, 18, 3, '#56616e');
    px(c, 224, y0 + 22, 5, 3, Math.floor(t / 10) % 2 ? '#4aa37a' : '#7fd0a8');
    plant(16, y0 + 34);
  }
}

function label(c: CanvasRenderingContext2D, txt: string, x: number, y: number) {
  c.fillStyle = 'rgba(60,50,40,.55)'; c.font = `9px ${FONT}`; c.textBaseline = 'top'; c.fillText(txt, x, y);
}
function sel(c: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const dy = Math.floor(t / 4) % 2;
  px(c, x + 5, y - 14 - dy, 6, 2, '#e06a4e'); px(c, x + 6, y - 12 - dy, 4, 2, '#e06a4e'); px(c, x + 7, y - 10 - dy, 2, 2, '#e06a4e');
}
function status(c: CanvasRenderingContext2D, e: Employee, x: number, y: number, t: number) {
  if (e.titles?.length) { const tw = Math.floor(t / 3) % 4 === 0; px(c, x - 1, y + 6, 3, 1, tw ? '#fff' : '#f2b53a'); px(c, x, y + 5, 1, 3, tw ? '#fff' : '#f2b53a'); }
  if (e.warned) bubble(c, x + 8, y - 2, '!', '#e0433a');
  else if (e.fatigue >= 65) { const d = Math.floor(t / 5) % 3; px(c, x + 11, y + 4 + d, 2, 3, '#58a8e8'); px(c, x + 11, y + 3 + d, 1, 1, '#58a8e8'); }
  else if (e.sat >= 80) bubble(c, x + 8, y - 2, '♪', '#e06a4e');
}

function drawClientBoard(c: CanvasRenderingContext2D, s: GameState, t: number, hits: Hit[], homecoming?: boolean) {
  const bx = 162, by = 6, bw = 232, bh = 52;
  px(c, bx, by, bw, bh, '#8a5a34'); px(c, bx + 2, by + 2, bw - 4, bh - 4, '#c9965c');
  for (let i = 0; i < 40; i++) px(c, bx + 4 + ((i * 37) % (bw - 8)), by + 4 + ((i * 17) % (bh - 8)), 1, 1, '#b8854c');
  c.fillStyle = '#fff8e8'; c.font = `9px ${FONT}`; c.textBaseline = 'top'; c.fillText('客先ボード', bx + 6, by + 3);
  const list = sesProjects(s);
  list.slice(0, 6).forEach((p, i) => {
    const x = bx + 6 + (i % 3) * 75, y = by + 14 + Math.floor(i / 3) * 19;
    px(c, x, y, 72, 17, '#fffdf6'); px(c, x + 33, y - 1, 4, 3, '#e06a4e');
    const e = s.employees.find(x2 => x2.id === p.assignee);
    if (e && !homecoming) { drawFace(c, e.looks, x + 2, y + 2); hits.push({ id: e.id, x, y, w: 72, h: 17 }); }
    c.fillStyle = '#3a3030'; c.font = `8px ${FONT}`;
    c.fillText(p.client.slice(0, 6), x + 16, y + 1);
    const sat = p.clientSat;
    px(c, x + 16, y + 12, 52, 2, '#e5ddd0'); px(c, x + 16, y + 12, Math.round(52 * sat / 100), 2, sat >= 70 ? '#4aa37a' : sat >= 45 ? '#f0b43a' : '#e0433a');
  });
  if (!list.length) { c.fillStyle = '#fff8e8'; c.font = `8px ${FONT}`; c.fillText('常駐中の社員はいません', bx + 60, by + 26); }
  if (list.length > 6) { c.fillStyle = '#fff8e8'; c.font = `8px ${FONT}`; c.fillText(`ほか${list.length - 6}件`, bx + bw - 40, by + 3); }
  void t; void getProject;
}

function drawFace(c: CanvasRenderingContext2D, L: Looks, x: number, y: number) {
  px(c, x, y, 12, 12, '#eaf4ff');
  px(c, x + 2, y + 3, 8, 8, SKIN[L.skin % 4]); px(c, x + 2, y + 2, 8, 3, HAIR[L.hair % 6]);
  px(c, x + 4, y + 7, 1, 1, '#2a2226'); px(c, x + 7, y + 7, 1, 1, '#2a2226');
}

/** 帰社日：全員がオフィスの中央に集まる */
function drawHomecoming(c: CanvasRenderingContext2D, s: GameState, t: number, hits: Hit[]) {
  const people = s.employees.filter(e => !isArriving(s, e));
  px(c, 60, 88, 200, 50, '#b07a4a'); px(c, 60, 88, 200, 3, '#c99364');
  for (let i = 0; i < 6; i++) px(c, 76 + i * 32, 80, 8, 10, ['#e06a4e', '#f0b43a', '#4aa37a', '#3f7fc4', '#7c5cc4', '#d96a9a'][i]);
  const n = people.length; const gap = Math.min(30, 300 / Math.max(1, n));
  people.forEach((e, i) => {
    const x = 200 - (n * gap) / 2 + i * gap, y = 156 + (i % 2) * 10;
    drawPerson(c, e.looks, x, y, 'happy', t + i * 2);
    hits.push({ id: e.id, x, y, w: 14, h: 22 });
  });
  for (let i = 0; i < 26; i++) {
    const x = (i * 53 + t * (1 + (i % 3))) % W, y = (i * 29 + t * 2) % (H - 70) + 64;
    px(c, x, y, 2, 2, ['#e06a4e', '#f0b43a', '#4aa37a', '#3f7fc4'][i % 4]);
  }
  c.fillStyle = '#3a3030'; c.font = `12px ${FONT}`; c.textBaseline = 'top';
  c.fillText('帰社日　今月もおつかれさま！', 110, 214);
}

export function startOffice(cv: HTMLCanvasElement, getState: () => GameState | null, opts: () => DrawOpts, onPick?: (id: string) => void) {
  cv.width = W * 2; cv.height = H * 2;
  const c = cv.getContext('2d')!;
  c.setTransform(2, 0, 0, 2, 0, 0);
  let hits: Hit[] = []; let t = 0; let raf = 0; let last = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const loop = (now: number) => {
    if (now - last > 110) {
      last = now; if (!reduce) t++;
      const s = getState(); if (s) hits = drawOffice(c, s, t, opts());
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  if (onPick) cv.addEventListener('click', ev => {
    const r = cv.getBoundingClientRect();
    const x = (ev.clientX - r.left) * W / r.width, y = (ev.clientY - r.top) * H / r.height;
    const h = [...hits].reverse().find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    if (h) onPick(h.id);
  });
  return () => cancelAnimationFrame(raf);
}
