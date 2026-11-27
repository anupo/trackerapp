// Browser preview: no in-app purchases on web.
export type Plans = { monthly: null; annual: null };
export async function initPurchases() {}
export async function getPlans(): Promise<Plans> { return { monthly: null, annual: null }; }
export function hasFreeTrial(): boolean { return false; }
export async function buy(): Promise<boolean> { return false; }
export async function restore(): Promise<boolean> { return false; }
export async function switchUser(_userId: string) {}
