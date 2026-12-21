import { MAN } from './config';
import type { ContractProject, Employee, GameState, SesProject } from './types';

export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
export const man = (yen: number) => Math.round(yen / MAN);
export const fmtMan = (yen: number) => `${man(yen).toLocaleString('ja-JP')}万`;
export const getEmp = (s: GameState, id: string | null | undefined) => s.employees.find(e => e.id === id);
export const getProject = (s: GameState, id: string | null | undefined) => s.projects.find(p => p.id === id);
export const sesProjects = (s: GameState) => s.projects.filter((p): p is SesProject => p.kind === 'ses');
export const contractProjects = (s: GameState) => s.projects.filter((p): p is ContractProject => p.kind === 'contract');
export const teamOf = (s: GameState, pid: string) => s.employees.filter(e => e.assign.kind === 'contract' && e.assign.projectId === pid);
export const monthLabel = (m: number, year = 1) => {
  const mm = ((3 + m) % 12) + 1;
  const yy = 2027 + (year - 1) + Math.floor((3 + m) / 12);
  return { y: yy, m: mm, text: `${yy}年${mm}月` };
};
/** 通算の月（1年目4月=0、2年目4月=12…）。入社月はこの値で記録する */
export const absMonth = (s: Pick<GameState, 'month' | 'year'>) => (s.year - 1) * 12 + s.month;
export const note = (s: GameState, icon: string, text: string) => { s.notes.push({ icon, text }); };
export const addCost = (s: GameState, label: string, amount: number) => { if (amount) s.pendingCosts.push({ label, amount }); };
export const isInOffice = (e: Employee) => e.assign.kind !== 'ses';
export const laborCost = (s: GameState) => Math.round(s.employees.reduce((a, e) => a + e.salary, 0) * 1.2);
