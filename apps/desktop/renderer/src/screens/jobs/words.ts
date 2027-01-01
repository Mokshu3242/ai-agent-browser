// Compares two versions of a line, word by word.

export type Piece = { text: string; isSame: boolean };

/** Two versions of a line, cut into what both have and what only one has. */
export function compare(before: string, after: string): { before: Piece[]; after: Piece[] } {
  const [a, b] = [before, after].map((line) => line.split(/\s+/).filter(Boolean));
  // The longest run of words that both have, from the back.
  const most = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) most[i][j] = a[i] === b[j] ? most[i + 1][j + 1] + 1 : Math.max(most[i + 1][j], most[i][j + 1]);
  }
  const pieces = { before: [] as Piece[], after: [] as Piece[] };
  const add = (list: Piece[], text: string, isSame: boolean) => {
    const last = list.at(-1);
    if (last?.isSame === isSame) last.text += ` ${text}`;
    else list.push({ text, isSame });
  };
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      add(pieces.before, a[i++], true);
      add(pieces.after, b[j++], true);
    } else if (j >= b.length || (i < a.length && most[i + 1][j] >= most[i][j + 1])) add(pieces.before, a[i++], false);
    else add(pieces.after, b[j++], false);
  }
  return pieces;
}
