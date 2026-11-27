// Pure helper (no DB import) so it can be unit tested on its own.
export function isPremium(user, now = Date.now()) {
  return !!user && user.premium === 1 && (!user.premium_expires_at || user.premium_expires_at > now);
}
