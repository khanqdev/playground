export type Rng = (max: number) => number;

/** Số nguyên 0..max-1 từ crypto, loại bỏ thiên lệch khi chia lấy dư. */
export const cryptoInt: Rng = (max) => {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % max;
};

export const rollDie = (rng: Rng = cryptoInt) => rng(6) + 1;
