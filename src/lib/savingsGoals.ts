export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate?: string; // YYYY-MM-DD
  note?: string;
  updatedAt: string;
}

const GOALS_KEY = 'jialiushui_savings_goals_v1';

export function loadSavingsGoals(): SavingsGoal[] {
  try {
    const raw = localStorage.getItem(GOALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((g) => g && typeof g.id === 'string' && typeof g.name === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveSavingsGoals(goals: SavingsGoal[]): void {
  try {
    localStorage.setItem(GOALS_KEY, JSON.stringify(goals.slice(0, 30)));
  } catch {
    // ignore storage errors
  }
}

export function calculateGoalProgress(goal: SavingsGoal, todayIso: string): {
  percent: number;
  remaining: number;
  monthsLeft: number | null;
  monthlySuggested: number | null;
  completed: boolean;
} {
  const target = Math.max(0, Number(goal.targetAmount) || 0);
  const current = Math.max(0, Number(goal.currentAmount) || 0);
  const remaining = Math.max(0, Math.round((target - current) * 100) / 100);
  const percent = target > 0 ? Math.min(100, Math.round((current / target) * 1000) / 10) : 0;
  const completed = target > 0 && current >= target;

  let monthsLeft: number | null = null;
  let monthlySuggested: number | null = null;
  if (!completed && goal.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(goal.targetDate)) {
    const [ty, tm] = goal.targetDate.split('-').map(Number);
    const [ny, nm] = todayIso.split('-').map(Number);
    const diff = (ty - ny) * 12 + (tm - nm);
    if (diff >= 1) {
      monthsLeft = diff;
      monthlySuggested = Math.ceil((remaining / diff) * 100) / 100;
    } else if (diff === 0) {
      monthsLeft = 0;
      monthlySuggested = remaining;
    }
  }
  return { percent, remaining, monthsLeft, monthlySuggested, completed };
}
