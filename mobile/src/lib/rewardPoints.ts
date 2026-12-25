const keyFor = (userId: string) => 'tahaddi_reward_points_' + userId;
const legacyKeyFor = (userId: string) => 'tahaddi_training_points_' + userId;

export function getRewardPoints(userId: string): number {
  const key = keyFor(userId);
  const current = localStorage.getItem(key);
  if (current !== null) {
    const value = Number(current);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  }
  const legacy = Number(localStorage.getItem(legacyKeyFor(userId)) || '0');
  const migrated = Number.isFinite(legacy) && legacy > 0 ? Math.floor(legacy) : 0;
  localStorage.setItem(key, String(migrated));
  return migrated;
}

export function addRewardPoints(userId: string, amount: number): number {
  const next = getRewardPoints(userId) + Math.max(0, Math.floor(amount));
  localStorage.setItem(keyFor(userId), String(next));
  return next;
}

export function spendRewardPoints(userId: string, amount: number): number | null {
  const cost = Math.max(0, Math.floor(amount));
  const current = getRewardPoints(userId);
  if (current < cost) return null;
  const next = current - cost;
  localStorage.setItem(keyFor(userId), String(next));
  return next;
}
