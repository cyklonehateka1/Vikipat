/** Printed size of each DTF piece in inches (width x length along the film). */
export const DTF_PIECES: Record<string, { width: number; length: number }> = {
  A4: { width: 8, length: 11.3 },
  A3: { width: 11.3, length: 16 },
  A2: { width: 16, length: 22.7 },
  A1: { width: 22.7, length: 32.5 },
};

/** Film rolls are 30 cm or 60 cm wide; A4 and A3 go on the narrow one. */
export const DTF_ROLL_WIDTHS_METRES = [0.3, 0.6];
export const DTF_ROLL_LENGTH_METRES = 100;

export const dtfRollWidthMetres = (size: string) => ((DTF_PIECES[size]?.width ?? 0) <= 11.8 ? 0.3 : 0.6);

/** Film length a job takes, in metres, before any wastage. */
export function dtfFilmMetres(size: string, quantity: number): number | null {
  const piece = DTF_PIECES[size];
  if (!piece || !(quantity > 0)) return null;
  return Math.round(piece.length * 0.0254 * quantity * 100) / 100;
}
