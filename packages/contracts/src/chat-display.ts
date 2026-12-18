import { z } from 'zod';
import type { LanguageCode } from './language.js';

/**
 * Chat display settings and code snippets (docs/chat-display.md), shared by web, desktop and
 * the phone so every device shows a message the same way.
 *
 * - Code snippets travel inside the message text as a Markdown fence (```python … ```), so
 *   older apps, search, export and notifications keep working and nothing is stored twice.
 * - Wrap text, Auto-detect language (for snippets) and Detect message language are personal
 *   display settings, synced with the rest of your appearance (/v1/me/appearance → `chat`).
 * - Language detection never changes a message: it only labels it, and Translate shows a
 *   translation under the original.
 */

// ---------------------------------------------------------------------------------------------
// Display settings

export const ChatDisplaySchema = z
  .object({
    /** Long lines in code snippets wrap (on) or scroll sideways (off). Text always wraps. */
    wrapText: z.boolean().optional(),
    /** The snippet language follows what you type until you pick one yourself. */
    autoDetectCode: z.boolean().optional(),
    /** Label messages written in another language than yours, with a Translate button. */
    detectLanguage: z.boolean().optional(),
  })
  .strict();
export type ChatDisplay = z.infer<typeof ChatDisplaySchema>;

export const CHAT_DISPLAY_DEFAULTS: Required<ChatDisplay> = {
  wrapText: true,
  autoDetectCode: true,
  detectLanguage: true,
};

/** The settings in effect (missing = default). */
export function chatDisplayOf(c: ChatDisplay | null | undefined): Required<ChatDisplay> {
  return {
    ...CHAT_DISPLAY_DEFAULTS,
    ...Object.fromEntries(Object.entries(c ?? {}).filter(([, v]) => typeof v === 'boolean')),
  };
}

// ---------------------------------------------------------------------------------------------
// Code snippet languages

export interface CodeLanguage {
  /** Stored in the fence (```id). */
  id: string;
  label: string;
}

/** In the picker's order: Plain Text first, then A–Z. */
export const CODE_LANGUAGES = [
  { id: 'text', label: 'Plain Text' },
  { id: 'bash', label: 'Bash' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'csharp', label: 'C#' },
  { id: 'css', label: 'CSS' },
  { id: 'dart', label: 'Dart' },
  { id: 'dockerfile', label: 'DockerFile' },
  { id: 'dos', label: 'DOS' },
  { id: 'go', label: 'Go' },
  { id: 'graphql', label: 'GraphQL' },
  { id: 'html', label: 'HTML' },
  { id: 'java', label: 'Java' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'json', label: 'JSON' },
  { id: 'kotlin', label: 'Kotlin' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'php', label: 'PHP' },
  { id: 'powershell', label: 'PowerShell' },
  { id: 'python', label: 'Python' },
  { id: 'ruby', label: 'Ruby' },
  { id: 'rust', label: 'Rust' },
  { id: 'sql', label: 'SQL' },
  { id: 'swift', label: 'Swift' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'xml', label: 'XML' },
  { id: 'yaml', label: 'YAML' },
] as const satisfies readonly CodeLanguage[];
export type CodeLanguageId = (typeof CODE_LANGUAGES)[number]['id'];

const ALIASES: Record<string, CodeLanguageId> = {
  '': 'text',
  plain: 'text',
  plaintext: 'text',
  txt: 'text',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  'c++': 'cpp',
  cc: 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  docker: 'dockerfile',
  bat: 'dos',
  batch: 'dos',
  cmd: 'dos',
  golang: 'go',
  gql: 'graphql',
  htm: 'html',
  js: 'javascript',
  jsx: 'javascript',
  kt: 'kotlin',
  md: 'markdown',
  ps1: 'powershell',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  ts: 'typescript',
  tsx: 'typescript',
  yml: 'yaml',
};

/** A fence tag (```py, ```C++) as one of our languages; unknown tags read as Plain Text. */
export function codeLanguageOf(tag: string | null | undefined): CodeLanguageId {
  const t = (tag ?? '').trim().toLowerCase();
  if (CODE_LANGUAGES.some((l) => l.id === t)) return t as CodeLanguageId;
  return ALIASES[t] ?? 'text';
}

export function codeLanguageLabel(id: string): string {
  return CODE_LANGUAGES.find((l) => l.id === id)?.label ?? 'Plain Text';
}

/**
 * Best guess at the language of a snippet, from tell-tale lines and keywords. 'text' when
 * nothing stands out, so a guess never forces a language on ordinary prose.
 */
export function detectCodeLanguage(code: string): CodeLanguageId {
  const s = code.trim();
  if (s.length < 3) return 'text';
  const first = s.split('\n', 1)[0]!.trim();
  // Unmistakable openings.
  if (/^#!.*\b(bash|sh|zsh)\b/.test(first)) return 'bash';
  if (/^#!.*\bpython/.test(first)) return 'python';
  if (/^#!.*\bnode\b/.test(first)) return 'javascript';
  if (/^<\?php/.test(first)) return 'php';
  if (/^<\?xml/.test(first)) return 'xml';
  if (/^<!doctype html|^<html[\s>]/i.test(first)) return 'html';
  if (/^@echo off/i.test(first)) return 'dos';
  if (/^(FROM|ARG)\s+\S+/.test(first) && /^(RUN|COPY|CMD|ENTRYPOINT|WORKDIR|ENV|EXPOSE)\b/m.test(s))
    return 'dockerfile';
  if (/^[[{]/.test(s)) {
    try {
      JSON.parse(s);
      return 'json';
    } catch {
      /* not JSON */
    }
  }
  const score = new Map<CodeLanguageId, number>();
  const add = (id: CodeLanguageId, re: RegExp, w = 1) => {
    const n = s.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
    if (n) score.set(id, (score.get(id) ?? 0) + n.length * w);
  };
  add('python', /^\s*def \w+\(.*\):\s*$/m, 4);
  add('python', /^\s*(import \w+|from [\w.]+ import )/m, 2);
  add('python', /\b(elif|self\.|None|True|False|print\()/, 1);
  add('python', /^\s*(if|for|while|class) .*:\s*$/m, 2);
  add('typescript', /:\s*(string|number|boolean|void|unknown|any)\b/, 3);
  add('typescript', /^\s*(export )?(interface|type) \w+/m, 4);
  add('javascript', /\b(const|let|var) \w+\s*=/, 2);
  add('javascript', /=>|\bfunction\s*\w*\(|console\.log|document\.|require\(/, 2);
  add('javascript', /^\s*(import .* from |export (default )?)/m, 1);
  add('java', /\bpublic (static )?(class|void|final)\b|System\.out\.println/, 4);
  add('csharp', /\busing System;|\bnamespace \w+|Console\.WriteLine|\bpublic async Task\b/, 4);
  add('cpp', /#include\s*<(iostream|vector|string|map)>|std::|cout\s*<</, 4);
  add('c', /#include\s*<(stdio|stdlib|string)\.h>|\bprintf\(|\bint main\(/, 3);
  add('go', /^package \w+|\bfunc \w*\(|:= |fmt\.Print/m, 3);
  add('rust', /\bfn \w+\(|\blet mut\b|println!\(|::new\(|\bimpl\b/, 3);
  add('kotlin', /\bfun \w+\(|\bval \w+\s*=|println\(/, 2);
  add('swift', /\bfunc \w+\(|\bguard let\b|\bvar \w+: \w+|import (UIKit|SwiftUI|Foundation)/, 3);
  add('dart', /\bvoid main\(\)|\bWidget build\(|import 'package:|\bfinal \w+ = /, 3);
  add('ruby', /^\s*(def \w+[^:(]*$|end$|puts |require ')/m, 2);
  add('php', /\$\w+\s*=|->\w+\(|\becho\b/, 2);
  add(
    'sql',
    /\b(SELECT|INSERT INTO|UPDATE|DELETE FROM|CREATE TABLE|ALTER TABLE)\b[\s\S]*?\b(FROM|VALUES|SET|WHERE|\()/i,
    5,
  );
  add('html', /<\/?(div|span|p|a|body|head|script|ul|li|h[1-6])[\s>]/i, 2);
  add('xml', /<\/[\w:-]+>/, 1);
  add('css', /^[.#]?[\w-]+(\s*[,>+~]\s*[.#]?[\w-]+)*\s*\{[^}]*:[^}]*;?/m, 3);
  add('css', /\b(color|margin|padding|display|font-size|background):\s*[^;]+;/, 2);
  add(
    'bash',
    /^\s*(sudo |apt(-get)? |npm |pnpm |yarn |git |cd |ls |echo |export \w+=|curl |docker )/m,
    2,
  );
  add('powershell', /\b(Get|Set|New|Remove|Write)-\w+|\$PSVersionTable|\bparam\(/, 4);
  add('dos', /^\s*(set \w+=|goto |rem |if exist |%\w+%)/im, 3);
  add('graphql', /^\s*(query|mutation|subscription|fragment)\b[^{]*\{/m, 4);
  add('graphql', /^\s*type \w+ \{/m, 2);
  add('yaml', /^\s*[\w-]+:\s+\S.*$/m, 1);
  add('yaml', /^\s*- [\w-]+:/m, 2);
  add('yaml', /^---\s*$/m, 2);
  add('markdown', /^#{1,6} \S|^\s*[-*] \[[ x]\]|\[[^\]]+\]\([^)]+\)/m, 2);
  // Typed JavaScript is TypeScript; HTML tags win over generic XML.
  if ((score.get('typescript') ?? 0) > 0 && (score.get('javascript') ?? 0) > 0)
    score.set('typescript', score.get('typescript')! + score.get('javascript')!);
  if ((score.get('html') ?? 0) > 0) score.set('xml', 0);
  // YAML lines also look like CSS and JSON-ish things; only count it without braces.
  if (/[{};]/.test(s)) score.set('yaml', 0);
  let best: CodeLanguageId = 'text';
  let top = 1;
  for (const [id, n] of score) if (n > top) [best, top] = [id, n];
  return best;
}

// ---------------------------------------------------------------------------------------------
// Snippets inside message text

export type MessageSegment =
  { kind: 'text'; text: string } | { kind: 'code'; language: CodeLanguageId; code: string };

const FENCE = /(^|\n)```([^\n`]*)\n([\s\S]*?)\n?```(?=\n|$)/g;

/** True when the text holds at least one ``` snippet. */
export function hasCodeBlock(text: string): boolean {
  return new RegExp(FENCE.source).test(text);
}

/** Splits message text into plain text and ``` snippets (an unclosed fence stays text). */
export function splitCodeBlocks(text: string): MessageSegment[] {
  const out: MessageSegment[] = [];
  let at = 0;
  for (const m of text.matchAll(new RegExp(FENCE.source, FENCE.flags))) {
    const start = (m.index ?? 0) + m[1]!.length;
    if (start > at) out.push({ kind: 'text', text: text.slice(at, start).replace(/\n$/, '') });
    out.push({ kind: 'code', language: codeLanguageOf(m[2]), code: m[3]! });
    at = (m.index ?? 0) + m[0].length;
  }
  const rest = text.slice(at).replace(/^\n/, '');
  if (rest || !out.length) out.push({ kind: 'text', text: at ? rest : text });
  return out.filter((s) => s.kind === 'code' || s.text.length > 0);
}

/** The message text for a snippet. Backtick runs inside the code are kept intact. */
export function codeFence(language: string, code: string): string {
  const body = code.replace(/\s+$/, '').replace(/```/g, '`\u200b``');
  return '```' + (language === 'text' ? '' : language) + '\n' + body + '\n```';
}

/** The text without the ``` lines, for previews, notifications and search snippets. */
export function stripCodeFences(text: string): string {
  return text.replace(/(^|\n)```[^\n`]*\n?/g, '$1').trim();
}

// ---------------------------------------------------------------------------------------------
// Light syntax colouring (no dependency; enough to read a snippet at a glance)

export type CodeTokenKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'tag' | 'attr';
export interface CodeToken {
  text: string;
  kind: CodeTokenKind;
}

const KEYWORDS = new Set(
  (
    'abstract and as async await break case catch class const continue def default defer del do ' +
    'elif else enum export extends false final finally fn for foreach from func function go if ' +
    'impl implements import in instanceof interface is lambda let loop match mod module mut ' +
    'namespace new nil none not null or package pass private protected pub public raise return ' +
    'select self static struct super switch this throw throws trait true try type typeof union ' +
    'unsafe use using val var void when where while with yield ' +
    // SQL, upper case is matched case-insensitively below
    'insert into values update set delete create table alter drop join left right inner outer on ' +
    'group by order having limit distinct ' +
    // shell
    'then fi esac done echo exit export local sudo'
  ).split(' '),
);
const HASH_COMMENT = new Set([
  'python',
  'bash',
  'ruby',
  'yaml',
  'dockerfile',
  'powershell',
  'graphql',
]);
const TAGGED = new Set(['html', 'xml']);

/** Splits code into coloured tokens. Joining every token's text gives the code back exactly. */
export function highlightCode(code: string, language: string): CodeToken[] {
  const lang = codeLanguageOf(language);
  if (lang === 'text' || lang === 'markdown' || code.length > 20_000)
    return [{ text: code, kind: 'plain' }];
  const out: CodeToken[] = [];
  const push = (text: string, kind: CodeTokenKind) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  if (TAGGED.has(lang)) {
    const re = /(<!--[\s\S]*?-->)|(<\/?[\w:-]+)|("[^"]*"|'[^']*')|([\w:-]+)(?==)|(\/?>)/g;
    let at = 0;
    for (const m of code.matchAll(re)) {
      push(code.slice(at, m.index), 'plain');
      push(m[0], m[1] ? 'comment' : m[2] || m[5] ? 'tag' : m[3] ? 'string' : 'attr');
      at = m.index! + m[0].length;
    }
    push(code.slice(at), 'plain');
    return out;
  }
  const comment = HASH_COMMENT.has(lang)
    ? '#[^\\n]*'
    : lang === 'sql'
      ? '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'
      : lang === 'dos'
        ? '(?:^|(?<=\\n))\\s*(?:rem|::)[^\\n]*'
        : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/';
  const re = new RegExp(
    `(${comment})|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|(\\b\\d[\\d_.]*(?:e[+-]?\\d+)?\\b)|([A-Za-z_][\\w]*)`,
    lang === 'dos' ? 'gi' : 'g',
  );
  let at = 0;
  for (const m of code.matchAll(re)) {
    push(code.slice(at, m.index), 'plain');
    const kind: CodeTokenKind = m[1]
      ? 'comment'
      : m[2]
        ? 'string'
        : m[3]
          ? 'number'
          : KEYWORDS.has(lang === 'sql' || lang === 'dos' ? m[4]!.toLowerCase() : m[4]!)
            ? 'keyword'
            : 'plain';
    push(m[0], kind);
    at = m.index! + m[0].length;
  }
  push(code.slice(at), 'plain');
  return out;
}

// ---------------------------------------------------------------------------------------------
// Message language (for the "Hindi · Translate" label)

const SCRIPTS: [RegExp, LanguageCode][] = [
  [/[\u0980-\u09FF]/g, 'bn'],
  [/[\u0A00-\u0A7F]/g, 'pa'],
  [/[\u0A80-\u0AFF]/g, 'gu'],
  [/[\u0B00-\u0B7F]/g, 'or'],
  [/[\u0B80-\u0BFF]/g, 'ta'],
  [/[\u0C00-\u0C7F]/g, 'te'],
  [/[\u0C80-\u0CFF]/g, 'kn'],
  [/[\u0D00-\u0D7F]/g, 'ml'],
  [/[\u0E00-\u0E7F]/g, 'th'],
  [/[\u0590-\u05FF]/g, 'he'],
  [/[\u3040-\u30FF]/g, 'ja'],
  [/[\uAC00-\uD7AF\u1100-\u11FF]/g, 'ko'],
];

/** Common short words per Latin-script language; the language with the most hits wins. */
const STOPWORDS: Partial<Record<LanguageCode, string[]>> = {
  en: 'the and is are you to of in that it for with this was have not be on what how can will'.split(
    ' ',
  ),
  es: 'el la los las de que y es en un una por para con no se lo como pero está qué hola gracias'.split(
    ' ',
  ),
  fr: 'le la les de des et est un une que pour pas dans ce qui avec sur vous je bonjour merci'.split(
    ' ',
  ),
  de: 'der die das und ist ein eine nicht ich du zu mit sie es auf für den wie hallo danke'.split(
    ' ',
  ),
  pt: 'o a os as de que e é um uma não para com do da em por você obrigado olá está'.split(' '),
  it: 'il lo la gli le di che e è un una non per con sono ciao grazie come questo'.split(' '),
  nl: 'de het een en is van dat niet ik je op te met voor zijn hallo dank wat'.split(' '),
  pl: 'i w nie na się jest to że z do jak co ale dla cześć dziękuję jestem'.split(' '),
  tr: 've bir bu da de ne için ile çok değil ben sen merhaba teşekkürler nasıl var'.split(' '),
  id: 'dan yang di itu ini dengan untuk tidak ada saya kamu apa terima kasih akan dari'.split(' '),
  ms: 'dan yang di itu ini dengan untuk tidak ada saya awak apa terima kasih akan dari'.split(' '),
  vi: 'và là của có không một những cho được người này với tôi bạn xin chào cảm ơn'.split(' '),
  fil: 'ang ng sa na at mga ay ko mo siya hindi salamat kumusta po ako ikaw'.split(' '),
  sw: 'na ya wa ni kwa za la katika hii hiyo mimi wewe asante habari sana'.split(' '),
};

/**
 * The language a message is written in, when it can be told with confidence; null for short,
 * mixed or unknown text (better no label than a wrong one). Snippets are left out.
 */
export function detectTextLanguage(text: string): LanguageCode | null {
  const s = stripCodeFences(text.replace(/```[\s\S]*?```/g, ' '))
    .replace(/https?:\/\/\S+|@\S+|[\p{Extended_Pictographic}\d]/gu, ' ')
    .trim();
  const letters = s.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 4) return null;
  const count = (re: RegExp) => s.match(re)?.length ?? 0;
  const share = (n: number) => n / letters;
  for (const [re, code] of SCRIPTS) if (share(count(re)) > 0.4) return code;
  const devanagari = count(/[\u0900-\u097F]/g);
  if (share(devanagari) > 0.4) {
    // Marathi's and Nepali's tell-tale words; Hindi otherwise.
    if (/(आहे|आहेत|नाही|मला|तुम्ही)/.test(s)) return 'mr';
    if (/(छ|छन्|हुनुहुन्छ|गर्नु)/.test(s)) return 'ne';
    return 'hi';
  }
  const arabic = count(/[\u0600-\u06FF\u0750-\u077F]/g);
  if (share(arabic) > 0.4) {
    if (/[ٹڈڑںےھ]/.test(s)) return 'ur';
    if (/[پچژگ]|ی/.test(s) && !/[ةى]/.test(s)) return 'fa';
    return 'ar';
  }
  const cyrillic = count(/[\u0400-\u04FF]/g);
  if (share(cyrillic) > 0.4) return /[іїєґ]/i.test(s) ? 'uk' : 'ru';
  const han = count(/[\u4E00-\u9FFF]/g);
  if (share(han) > 0.4)
    return /[们这说时们个为国来会还过]/.test(s)
      ? 'zh-CN'
      : /[們這說時個為國來會還過]/.test(s)
        ? 'zh-TW'
        : 'zh-CN';
  if (share(count(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g)) < 0.6) return null;
  const words = s.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (words.length < 3) return null;
  let best: LanguageCode | null = null;
  let top = 0;
  let second = 0;
  for (const [code, list] of Object.entries(STOPWORDS) as [LanguageCode, string[]][]) {
    const set = new Set(list);
    const n = words.filter((w) => set.has(w)).length;
    if (n > top) [second, top, best] = [top, n, code];
    else if (n > second) second = n;
  }
  // Vietnamese is unmistakable from its letters.
  if (/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(s)) return 'vi';
  // Indonesian and Malay share most words: call it Indonesian unless Malay-only words show.
  if (best === 'id' || best === 'ms')
    best = /\b(awak|boleh|sahaja|kerana)\b/i.test(s) ? 'ms' : 'id';
  if (!best || top < 2 || top === second) return null;
  return best;
}

/** True when two language tags name the same language (en-US vs en; zh-CN vs zh-TW differ). */
export function sameLanguage(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x.startsWith('zh') || y.startsWith('zh')) return x === y || x === 'zh' || y === 'zh';
  return x.split('-')[0] === y.split('-')[0];
}
