export interface ParseResult {
  fn: ((t: number) => number) | null;
  error: string | null;
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const MELODY_NOTES = [523.25, 659.25, 783.99, 1046.5, 987.77, 783.99, 659.25, 587.33];

function evalPianoMelody(t: number): number {
  const period = 2.0;
  const tMod = ((t % period) + period) % period;
  const noteDur = 0.25;
  const idx = Math.min(MELODY_NOTES.length - 1, Math.floor(tMod / noteDur));
  const localT = tMod - idx * noteDur;
  const freq = MELODY_NOTES[idx];
  const attack = Math.min(1, localT / 0.008);
  const decay = Math.exp(-5.5 * localT);
  const env = attack * decay;
  return (
    env *
    (Math.sin(2 * Math.PI * freq * localT) +
      0.38 * Math.sin(2 * Math.PI * 2 * freq * localT) +
      0.14 * Math.sin(2 * Math.PI * 3 * freq * localT))
  );
}

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  sqrt: (x: number) => (x >= 0 ? Math.sqrt(x) : 0),
  exp: Math.exp,
  log: (x: number) => (x > 0 ? Math.log(x) : 0),
  rect: (x: number) => (Math.sin(x) >= 0 ? 1 : -1),
  tri: (x: number) => (2 / Math.PI) * Math.asin(Math.sin(x)),
  saw: (x: number) => {
    const norm = ((x / (2 * Math.PI)) % 1 + 1) % 1;
    return 2 * norm - 1;
  },
  step: (x: number) => (x >= 0 ? 1 : 0),
  sinc: (x: number) => (Math.abs(x) < 1e-8 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)),
  melody: evalPianoMelody,
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  PI: Math.PI,
  e: Math.E,
};

function normalizeExpression(raw: string): string {
  return raw
    .replace(/π/g, 'pi')
    .replace(/[×·]/g, '*')
    .replace(/[−–]/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
}

function tokenize(input: string): Token[] {
  const raw: Token[] = [];
  let i = 0;
  const s = normalizeExpression(input).trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.eE]/.test(s[i])) {
        if ((s[i] === 'e' || s[i] === 'E') && i + 1 < s.length && (s[i + 1] === '+' || s[i + 1] === '-')) {
          numStr += s[i] + s[i + 1];
          i += 2;
          continue;
        }
        if ((s[i] === 'e' || s[i] === 'E') && !(i + 1 < s.length && /[0-9+-]/.test(s[i + 1]))) {
          break;
        }
        numStr += s[i];
        i++;
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) {
        throw new Error(`Nombre invalide "${numStr}"`);
      }
      raw.push({ type: 'number', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        ident += s[i];
        i++;
      }
      raw.push({ type: 'ident', value: ident });
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      raw.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      raw.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      raw.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      raw.push({ type: 'comma' });
      i++;
      continue;
    }
    throw new Error(`Caractère inattendu "${ch}"`);
  }

  // Insert implicit multiplication (e.g. 2pi, 2(t), )t, 2cos(...))
  const tokens: Token[] = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const curr = raw[idx];
    const prev = tokens[tokens.length - 1];
    if (prev) {
      const prevIsFunction =
        prev.type === 'ident' && prev.value.toLowerCase() in FUNCTIONS;
      const prevIsVal =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !(curr.type === 'lparen' && prevIsFunction));
      const currStartsVal =
        curr.type === 'number' || curr.type === 'ident' || curr.type === 'lparen';
      if (prevIsVal && currStartsVal) {
        tokens.push({ type: 'op', value: '*' });
      }
    }
    tokens.push(curr);
  }

  return tokens;
}

export function parseMathExpression(expression: string): ParseResult {
  if (!expression.trim()) {
    return { fn: null, error: 'Expression vide' };
  }

  try {
    const tokens = tokenize(expression);
    let pos = 0;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpr(): (t: number) => number {
      let left = parseTerm();
      while (
        (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '+') ||
        (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '-')
      ) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseTerm();
        const prevLeft = left;
        left = op === '+' ? (t) => prevLeft(t) + right(t) : (t) => prevLeft(t) - right(t);
      }
      return left;
    }

    function parseTerm(): (t: number) => number {
      let left = parsePower();
      while (
        peek()?.type === 'op' &&
        ((peek() as { type: 'op'; value: string }).value === '*' ||
          (peek() as { type: 'op'; value: string }).value === '/')
      ) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parsePower();
        const prevLeft = left;
        left =
          op === '*'
            ? (t) => prevLeft(t) * right(t)
            : (t) => {
                const denom = right(t);
                return Math.abs(denom) < 1e-12 ? 0 : prevLeft(t) / denom;
              };
      }
      return left;
    }

    function parsePower(): (t: number) => number {
      const base = parseUnary();
      if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
        consume();
        const exponent = parsePower();
        return (t) => Math.pow(base(t), exponent(t));
      }
      return base;
    }

    function parseUnary(): (t: number) => number {
      if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '-') {
        consume();
        const inner = parseUnary();
        return (t) => -inner(t);
      }
      if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '+') {
        consume();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary(): (t: number) => number {
      const tok = peek();
      if (!tok) {
        throw new Error('Fin d’expression inattendue');
      }

      if (tok.type === 'number') {
        consume();
        const v = tok.value;
        return () => v;
      }

      if (tok.type === 'lparen') {
        consume();
        const inner = parseExpr();
        const closing = consume();
        if (!closing || closing.type !== 'rparen') {
          throw new Error('Parenthèse fermante ")" manquante');
        }
        return inner;
      }

      if (tok.type === 'ident') {
        consume();
        const name = tok.value;
        if (name === 't' || name === 'T') {
          return (t) => t;
        }
        if (name in CONSTANTS) {
          const c = CONSTANTS[name];
          return () => c;
        }
        const lower = name.toLowerCase();
        if (lower in FUNCTIONS) {
          const open = consume();
          if (!open || open.type !== 'lparen') {
            throw new Error(`"(" attendue après la fonction ${name}`);
          }
          const arg = parseExpr();
          const close = consume();
          if (!close || close.type !== 'rparen') {
            throw new Error(`")" attendue après ${name}(...)`);
          }
          const fnImpl = FUNCTIONS[lower];
          return (t) => fnImpl(arg(t));
        }
        throw new Error(`Symbole inconnu "${name}"`);
      }

      throw new Error('Jeton inattendu dans l’expression');
    }

    const compiled = parseExpr();
    if (pos < tokens.length) {
      throw new Error('Syntaxe invalide en fin d’expression');
    }

    // Smoke test evaluation at multiple points
    for (const testT of [0, 0.000123, 0.001]) {
      const testVal = compiled(testT);
      if (!Number.isFinite(testVal)) {
        return { fn: null, error: 'L’expression produit des valeurs non finies' };
      }
    }

    return { fn: compiled, error: null };
  } catch (err) {
    return {
      fn: null,
      error: err instanceof Error ? err.message : 'Syntaxe invalide',
    };
  }
}
