export function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export function guestIdFromRequest(req: Request): string {
  return clip(req.headers.get('x-weblens-guest'), 80);
}

export function sameGuest(analysisGuest: unknown, requestGuest: string): boolean {
  return Boolean(requestGuest) && typeof analysisGuest === 'string' && analysisGuest === requestGuest;
}
