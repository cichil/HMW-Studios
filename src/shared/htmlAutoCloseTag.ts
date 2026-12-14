const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'command',
  'embed',
  'hr',
  'img',
  'input',
  'keygen',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr'
]);

/**
 * Mendeteksi apakah karakter `>` yang baru saja diketik merupakan penutup dari tag pembuka HTML/XML
 * (seperti `<td>`, `<tr class="row">`, `<div>`, `<span>`, baik di HTML langsung maupun di dalam string `echo "<td>"` PHP),
 * dan mengembalikan nama tag penutupnya (mis. `'td'` -> `</td>`), atau `null` jika bukan tag pembuka HTML yang perlu ditutup.
 *
 * Aman dari false-positive:
 * - Mengabaikan operator PHP `->`, `=>`, `?>`, `<=>`, `>=`, `>>`, perbandingan `$a < $b && $c > $d`
 * - Mengabaikan void tag HTML5 (`<br>`, `<hr>`, `<img>`, `<input>`, `<meta>`, `<link>`, dll.)
 * - Mengabaikan self-closing tag (`<div />`), komentar (`<!-- -->`), deklarasi (`<!DOCTYPE>`), & tag penutup (`</td>`)
 * - Mengabaikan komentar baris PHP/JS (`// ...`, `# ...`, `* @return array<string>`)
 * - Mengabaikan jika tag penutup `</tag>` yang sama sudah langsung ada di sebelah kanan kursor
 */
export function detectAutoCloseHtmlTag(
  textBeforeCursorIncludingGt: string,
  textAfterCursor: string
): string | null {
  if (!textBeforeCursorIncludingGt.endsWith('>')) {
    return null;
  }

  const len = textBeforeCursorIncludingGt.length;
  const charBeforeGt = len >= 2 ? textBeforeCursorIncludingGt[len - 2] : '';

  // Tolak instan: `/>`, `->`, `=>`, `?>`, `>=`, `>>`, `% >`, spasi kosong tanpa `<tag`
  if (
    charBeforeGt === '/' ||
    charBeforeGt === '-' ||
    charBeforeGt === '=' ||
    charBeforeGt === '?' ||
    charBeforeGt === '>' ||
    charBeforeGt === '!' ||
    charBeforeGt === '%'
  ) {
    return null;
  }

  // Periksa baris terakhir: abaikan jika berada di komentar `//` atau blok PHPDoc `* @...`
  const lastNewlineIdx = textBeforeCursorIncludingGt.lastIndexOf('\n');
  const currentLine = textBeforeCursorIncludingGt.slice(lastNewlineIdx + 1);
  const trimmedLine = currentLine.trimStart();
  if (
    trimmedLine.startsWith('//') ||
    trimmedLine.startsWith('#') ||
    /^\*\s*@/.test(trimmedLine) ||
    trimmedLine.startsWith('/*')
  ) {
    return null;
  }

  // Ambil jendela maksimal 600 karakter terakhir sebelum kursor agar selalu < 0.05 ms
  const windowText =
    len > 600 ? textBeforeCursorIncludingGt.slice(len - 600) : textBeforeCursorIncludingGt;

  // Cocokkan tag pembuka HTML/XML valid di ujung `>`:
  // `<tagName` diikuti opsional atribut (termasuk kutip `"..."`, `'...'`, atau inline `<?php ... ?>` / `{{ ... }}`), diakhiri `>`
  const openTagMatch = windowText.match(
    /<([A-Za-z][A-Za-z0-9:-]*)(?:\s+(?:[^<>"'/?]|"[^"]*"|'[^']*'|<\?(?:php|=)?[\s\S]*?\?>|\{\{[\s\S]*?\}\}|\/(?!>))*)?>$/
  );
  if (!openTagMatch) {
    return null;
  }

  // Pastikan karakter tepat sebelum `<tagName` bukan `<` (mis. `<<tag>`) atau `?`
  const matchIndex = openTagMatch.index ?? 0;
  const charBeforeLt = matchIndex > 0 ? windowText[matchIndex - 1] : '';
  if (charBeforeLt === '<') {
    return null;
  }

  const rawTagName = openTagMatch[1];
  const lowerTag = rawTagName.toLowerCase();

  if (VOID_HTML_TAGS.has(lowerTag)) {
    return null;
  }

  // Jika tepat setelah kursor di baris yang sama sudah ada `</tagName>` (tanpa `<tagName` baru di antaranya), jangan gandakan!
  const afterFirstLine = textAfterCursor.split(/\r?\n/, 1)[0] ?? '';
  const escapedTag = rawTagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alreadyClosedRe = new RegExp(`^[^<]*<\\/${escapedTag}\\s*>`, 'i');
  if (alreadyClosedRe.test(afterFirstLine)) {
    return null;
  }

  return rawTagName;
}

/**
 * Mendeteksi apakah pengguna baru saja mengetik tanda kutip bersarang lawan jenis
 * (misalnya mengetik `'` di dalam string SQL `"SELECT * FROM tbl WHERE kd = '"` atau
 * mengetik `"` di dalam string HTML `'echo "<td class="...` / `'<div class="'`),
 * di mana Monaco bawaan menahan auto-close karena token berada di dalam `string`.
 *
 * Mengembalikan karakter kutip penutup (`'` atau `"`) jika memang pembuka kutip bersarang baru,
 * atau `null` jika sedang menutup kutip yang sudah terbuka / apostrof kata.
 */
export function detectAutoCloseNestedQuote(
  lineBeforeCursorIncludingQuote: string,
  lineAfterCursor: string
): '"' | "'" | null {
  const len = lineBeforeCursorIncludingQuote.length;
  if (len === 0) return null;
  const typed = lineBeforeCursorIncludingQuote[len - 1];
  if (typed !== "'" && typed !== '"') return null;

  // Jangan auto-close jika di-escape `\'` atau `\"`
  let backslashes = 0;
  for (let i = len - 2; i >= 0 && lineBeforeCursorIncludingQuote[i] === '\\'; i--) {
    backslashes++;
  }
  if (backslashes % 2 === 1) return null;

  // Jika karakter tepat setelah kursor sudah kutip yang sama atau huruf/angka, jangan sisipkan
  const nextCh = lineAfterCursor[0] ?? '';
  if (nextCh === typed || /[A-Za-z0-9_$]/.test(nextCh)) {
    return null;
  }

  // Jangan auto-close apostrof di tengah kata seperti `don't` atau `jum'at`
  const prevCh = len >= 2 ? lineBeforeCursorIncludingQuote[len - 2] : '';
  if (typed === "'" && /[A-Za-z0-9]/.test(prevCh)) {
    return null;
  }

  // Scan dari awal baris sampai SEBELUM karakter yang baru diketik untuk melihat state kutip luar
  let outerQuote: '"' | "'" | null = null;
  let innerOppositeOpen = false;

  for (let i = 0; i < len - 1; i++) {
    const ch = lineBeforeCursorIncludingQuote[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (!outerQuote) {
      if (ch === '/' && lineBeforeCursorIncludingQuote[i + 1] === '/') {
        return null; // berada di komentar baris
      }
      if (ch === '"' || ch === "'") {
        outerQuote = ch;
        innerOppositeOpen = false;
      }
    } else if (ch === outerQuote) {
      outerQuote = null;
      innerOppositeOpen = false;
    } else if (ch === typed) {
      innerOppositeOpen = !innerOppositeOpen;
    }
  }

  // Hanya tangani kasus ketika kita berada DI DALAM kutip lawan jenis (`outerQuote !== typed`),
  // dan kutip `typed` di dalamnya belum terbuka (`!innerOppositeOpen`, artinya ini pembuka baru!)
  if (outerQuote && outerQuote !== typed && !innerOppositeOpen) {
    return typed;
  }

  return null;
}
