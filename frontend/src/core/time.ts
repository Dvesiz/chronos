export const pad = (n: number): string => String(n).padStart(2, '0');

export const dateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseKey = (k: string): Date => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (d: Date, n: number): Date => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export const todayKey = (): string => dateKey(new Date());

export const nowMin = (): number => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
};

export const hm = (m: number): string => {
  const v = Math.max(0, Math.round(m));
  return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
};

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export const DOW = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
export const DOW_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

export function humanSec(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h && m) return `${h} 小时 ${m} 分`;
  if (h) return `${h} 小时`;
  return `${m} 分钟`;
}

export function clockStr(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(sec / 3600))}:${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`;
}

export const hours = (sec: number): number => sec / 3600;

export function hText(sec: number): string {
  const h = sec / 3600;
  if (h <= 0) return '0h';
  return (h >= 10 ? h.toFixed(0) : h.toFixed(1)) + 'h';
}

export function toMinutes(v: string, fallback: number): number {
  const [h, m] = String(v || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  return clamp(h * 60 + m, 0, 1439);
}

export const SUBJECTS: Record<string, string> = {
  '工作': '#3478f6',
  '学习': '#af52de',
  '阅读': '#34c759',
  '运动': '#ff9f0a',
  '休息': '#8e8e93',
  '其他': '#8e8e93',
};

export const subjectColor = (s: string): string => SUBJECTS[s] || '#8e8e93';

export const BAR_GRADS: ReadonlyArray<readonly [string, string]> = [
  ['#ffb26b', '#ff7a1f'],
  ['#7ec8ff', '#3478f6'],
  ['#b39bff', '#7b52dd'],
  ['#6ee7a8', '#1fae6e'],
  ['#ffd166', '#f59e0b'],
  ['#ff9ec4', '#f43f75'],
  ['#7de0ea', '#1a9ec0'],
  ['#a8d94a', '#65a30d'],
];

export const barGrad = (i: number): readonly [string, string] =>
  BAR_GRADS[((i % BAR_GRADS.length) + BAR_GRADS.length) % BAR_GRADS.length];

export const STATUS_TEXT: Record<string, string> = {
  todo: '待开始',
  doing: '进行中',
  done: '已完成',
  skipped: '已跳过',
};
