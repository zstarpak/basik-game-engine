/**
 * PLAY music macro language: notes A-G with # + -, lengths and dots, O < >, L, N, P,
 * T, MN ML MS (articulation) and MF MB (foreground / background).
 * Octave 3 starts at middle C, so A in octave 3 is 440 Hz. X and "=var;" need VARPTR$.
 */
import { BasicError, ErrorCode } from '../errors';

export interface PlayState {
  octave: number;
  /** L: note length as a fraction of a whole note (4 = quarter). */
  length: number;
  /** T: quarter notes per minute. */
  tempo: number;
  /** Part of each note that sounds: 7/8 normal, 1 legato, 3/4 staccato. */
  articulation: number;
  background: boolean;
}

export const newPlayState = (): PlayState => ({ octave: 4, length: 4, tempo: 120, articulation: 7 / 8, background: false });

/** freq 0 = rest. */
export interface Note {
  readonly freq: number;
  readonly seconds: number;
}

const SEMITONE: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const fail = (code: number = ErrorCode.IllegalFunctionCall): never => {
  throw new BasicError(code);
};

/** Frequency of note number n (1 = C in octave 0 ... 84 = B in octave 6). */
export function noteFrequency(n: number): number {
  return 440 * 2 ** ((n - 46) / 12);
}

/** Parse a PLAY string into notes, updating `st`. */
export function parsePlay(text: string, st: PlayState): Note[] {
  const s = text.toUpperCase();
  const notes: Note[] = [];
  let i = 0;
  const number = (): number | null => {
    while (s[i] === ' ') i++;
    if (s[i] === '=') fail(ErrorCode.AdvancedFeature);
    let j = i;
    while (j < s.length && s[j]! >= '0' && s[j]! <= '9') j++;
    if (j === i) return null;
    const n = Number(s.slice(i, j));
    i = j;
    return n;
  };
  const dots = (): number => {
    let factor = 1;
    let add = 0.5;
    while (s[i] === '.') {
      factor += add;
      add /= 2;
      i++;
    }
    return factor;
  };
  const duration = (length: number, factor: number) => (60 / st.tempo) * (4 / length) * factor;
  const sound = (noteNumber: number, length: number, factor: number) => {
    const total = duration(length, factor);
    if (noteNumber === 0) {
      notes.push({ freq: 0, seconds: total });
      return;
    }
    const on = total * st.articulation;
    notes.push({ freq: noteFrequency(noteNumber), seconds: on });
    if (total - on > 1e-9) notes.push({ freq: 0, seconds: total - on });
  };

  while (i < s.length) {
    const c = s[i++]!;
    if (c === ' ' || c === ';') continue;
    if (c in SEMITONE) {
      let semi = SEMITONE[c]!;
      if (s[i] === '#' || s[i] === '+') {
        semi++;
        i++;
      } else if (s[i] === '-') {
        semi--;
        i++;
      }
      const len = number();
      if (len !== null && (len < 1 || len > 64)) fail();
      const n = st.octave * 12 + semi + 1;
      if (n < 1 || n > 84) fail();
      sound(n, len ?? st.length, dots());
      continue;
    }
    switch (c) {
      case 'O': {
        const n = number() ?? fail();
        if (n > 6) fail();
        st.octave = n;
        break;
      }
      case '<':
        st.octave = Math.max(0, st.octave - 1);
        break;
      case '>':
        st.octave = Math.min(6, st.octave + 1);
        break;
      case 'L': {
        const n = number() ?? fail();
        if (n < 1 || n > 64) fail();
        st.length = n;
        break;
      }
      case 'T': {
        const n = number() ?? fail();
        if (n < 32 || n > 255) fail();
        st.tempo = n;
        break;
      }
      case 'N': {
        const n = number() ?? fail();
        if (n > 84) fail();
        sound(n, st.length, dots());
        break;
      }
      case 'P': {
        const n = number() ?? fail();
        if (n < 1 || n > 64) fail();
        notes.push({ freq: 0, seconds: duration(n, dots()) });
        break;
      }
      case 'M': {
        const m = s[i++];
        if (m === 'N') st.articulation = 7 / 8;
        else if (m === 'L') st.articulation = 1;
        else if (m === 'S') st.articulation = 3 / 4;
        else if (m === 'F') st.background = false;
        else if (m === 'B') st.background = true;
        else fail();
        break;
      }
      case 'X':
        fail(ErrorCode.AdvancedFeature);
        break;
      default:
        fail();
    }
  }
  return notes;
}
