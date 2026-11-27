// Browser preview: there is no share sheet on web.
export function useShare() {
  return { hasShareIntent: false, shareIntent: { text: null, webUrl: null } as { text?: string | null; webUrl?: string | null }, resetShareIntent: () => {} };
}
