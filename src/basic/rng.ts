/**
 * GW-BASIC RND: the 24-bit linear congruential generator from MATH2.ASM,
 * x = (x * 214013 + 2531011) mod 2^24, result x / 2^24.
 * Constants confirmed against $RNDA/$RNDC in the Microsoft source.
 */
const A = 214013;
const C = 2531011;
const M = 2 ** 24;

export class Rng {
  private x: number;

  constructor(seed = 0x50000) {
    this.x = seed % M;
  }

  /** RND / RND(x>0): next number. */
  next(): number {
    // x < 2^24 and A < 2^18, so the product is exact in double precision.
    this.x = (this.x * A + C) % M;
    return this.x / M;
  }

  /** RND(0): the last number again. */
  last(): number {
    return this.x / M;
  }

  /** RND(x<0): restart the sequence from x. Same x, same sequence. */
  reseedFromNumber(x: number): void {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, x);
    this.x = view.getUint32(0) & 0xffffff;
  }

  /** RANDOMIZE n: any number is a valid seed (RANDOMIZE TIMER is the classic idiom). */
  randomize(n: number): void {
    // GW-BASIC mixes the seed's bytes into the generator; any fixed mapping keeps runs repeatable.
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, n);
    this.x = (view.getUint32(0) ^ view.getUint32(4) ^ 0x5a) % M;
  }
}
