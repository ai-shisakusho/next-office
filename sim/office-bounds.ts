import { newGame } from '../src/core/init';
import { drawOffice, W, H } from '../src/ui/office';
// オフィスの描画で、社員が描画範囲の外に出ないか（5・10・15人 × 待機・研修）
let bad = 0;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx: any = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true });
for (const n of [5, 10, 15]) for (const kind of ['idle', 'training'] as const) {
  const s = newGame('T', 1); s.cash = 1e9; s.seats = n <= 6 ? 6 : n <= 10 ? 10 : 15; s.officeLevel = n <= 6 ? 0 : n <= 10 ? 1 : 2;
  while (s.employees.length < n) s.employees.push({ ...s.employees[0], id: 'e' + (100 + s.employees.length), joined: -5 });
  s.projects = []; for (const e of s.employees) e.assign = kind === 'idle' ? { kind: 'idle' } : { kind: 'training', course: 'tech' };
  const hits = drawOffice(ctx, s, 0);
  const out = hits.filter(h => h.x < 0 || h.y < 0 || h.x + h.w > W || h.y + h.h > H);
  if (out.length || hits.length !== n) { bad++; console.log('✗', n, kind, 'はみ出し', out.length); }
}
console.log(bad ? `オフィス描画：${bad}件の失敗` : 'オフィス描画：すべて範囲内');
if (bad) process.exit(1);
