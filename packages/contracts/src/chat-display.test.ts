import { describe, expect, it } from 'vitest';
import {
  AppearancePatchSchema,
  CODE_LANGUAGES,
  chatDisplayOf,
  codeFence,
  codeLanguageOf,
  detectCodeLanguage,
  detectTextLanguage,
  hasCodeBlock,
  highlightCode,
  sameLanguage,
  splitCodeBlocks,
  stripFormatting,
} from './index.js';

describe('code languages', () => {
  it('lists Plain Text first, then the picker languages from the design', () => {
    expect(CODE_LANGUAGES.slice(0, 12).map((l) => l.label)).toEqual([
      'Plain Text',
      'Bash',
      'C',
      'C++',
      'C#',
      'CSS',
      'Dart',
      'DockerFile',
      'DOS',
      'Go',
      'GraphQL',
      'HTML',
    ]);
  });
  it('reads fence tags and aliases', () => {
    expect(codeLanguageOf('py')).toBe('python');
    expect(codeLanguageOf('C++')).toBe('cpp');
    expect(codeLanguageOf('')).toBe('text');
    expect(codeLanguageOf('klingon')).toBe('text');
  });
});

describe('detectCodeLanguage', () => {
  const cases: [string, string][] = [
    ['def add(a, b):\n    return a + b\n\nprint(add(1, 2))', 'python'],
    ['const x = 1;\nconsole.log(x);', 'javascript'],
    ['interface User { name: string }\nconst u: User = { name: "a" };', 'typescript'],
    ['SELECT id, name FROM users WHERE id = 1;', 'sql'],
    ['{"a": 1, "b": [true, null]}', 'json'],
    ['FROM node:22\nRUN pnpm install\nCMD ["node", "dist/main.js"]', 'dockerfile'],
    ['#include <stdio.h>\nint main() { printf("hi"); }', 'c'],
    ['#include <iostream>\nint main() { std::cout << "hi"; }', 'cpp'],
    ['package main\n\nimport "fmt"\n\nfunc main() { fmt.Println("hi") }', 'go'],
    ['fn main() {\n    let mut x = 1;\n    println!("{}", x);\n}', 'rust'],
    ['.card { color: red; margin: 0 auto; }', 'css'],
    ['<div class="a"><p>Hello</p></div>', 'html'],
    ['git pull\nnpm install\ncd apps/web', 'bash'],
    ['query Me {\n  me { id name }\n}', 'graphql'],
    ['@echo off\nset NAME=world\necho %NAME%', 'dos'],
    [
      'public class Main {\n  public static void main(String[] a) { System.out.println(1); }\n}',
      'java',
    ],
    ['name: build\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest', 'yaml'],
  ];
  it.each(cases)('%#: %s', (code, lang) => expect(detectCodeLanguage(code)).toBe(lang));
  it('leaves prose as Plain Text', () => {
    expect(detectCodeLanguage('Hi team, the meeting moved to 3pm. Thanks!')).toBe('text');
  });
});

describe('snippets in message text', () => {
  it('round-trips a snippet through the fence', () => {
    const text = 'Try this:\n' + codeFence('python', 'print("hi")\n\n');
    expect(hasCodeBlock(text)).toBe(true);
    expect(splitCodeBlocks(text)).toEqual([
      { kind: 'text', text: 'Try this:' },
      { kind: 'code', language: 'python', code: 'print("hi")' },
    ]);
  });
  it('keeps Plain Text untagged and text after the snippet', () => {
    expect(codeFence('text', 'a')).toBe('```\na\n```');
    expect(splitCodeBlocks('```\na\n```\nafter')).toEqual([
      { kind: 'code', language: 'text', code: 'a' },
      { kind: 'text', text: 'after' },
    ]);
  });
  it('leaves an unclosed fence and ordinary text alone', () => {
    expect(splitCodeBlocks('```js\nnot closed')).toEqual([
      { kind: 'text', text: '```js\nnot closed' },
    ]);
    expect(splitCodeBlocks('hello')).toEqual([{ kind: 'text', text: 'hello' }]);
  });
  it('keeps backticks inside the code from closing the fence', () => {
    const parts = splitCodeBlocks(codeFence('markdown', 'a\n```\nb'));
    expect(parts).toHaveLength(1);
    expect(parts[0]!.kind).toBe('code');
  });
  it('previews and notifications drop the fence lines', () => {
    expect(stripFormatting('```python\nprint(1)\n```')).toBe('print(1)');
  });
});

describe('highlightCode', () => {
  it('gives the code back exactly and colours keywords, strings and comments', () => {
    const code = 'const a = "x"; // note\nreturn 42';
    const tokens = highlightCode(code, 'javascript');
    expect(tokens.map((t) => t.text).join('')).toBe(code);
    expect(tokens.find((t) => t.text === 'const')?.kind).toBe('keyword');
    expect(tokens.find((t) => t.text === '"x"')?.kind).toBe('string');
    expect(tokens.find((t) => t.text === '// note')?.kind).toBe('comment');
    expect(tokens.find((t) => t.text === '42')?.kind).toBe('number');
  });
  it('colours tags and leaves Plain Text alone', () => {
    const t = highlightCode('<a href="x">y</a>', 'html');
    expect(t.map((x) => x.text).join('')).toBe('<a href="x">y</a>');
    expect(t[0]).toEqual({ text: '<a', kind: 'tag' });
    expect(highlightCode('if x', 'text')).toEqual([{ text: 'if x', kind: 'plain' }]);
  });
});

describe('detectTextLanguage', () => {
  const cases: [string, string | null][] = [
    ['Hello, how are you doing today? Is the report ready?', 'en'],
    ['नमस्ते, आप कैसे हैं? मीटिंग कल है।', 'hi'],
    ['मला उद्या भेटायचे आहे', 'mr'],
    ['আমি ভালো আছি, ধন্যবাদ', 'bn'],
    ['வணக்கம், நீங்கள் எப்படி இருக்கிறீர்கள்', 'ta'],
    ['Hola, ¿cómo estás? Gracias por la ayuda con el proyecto', 'es'],
    ['Bonjour, merci pour le message. Je suis dans le bureau', 'fr'],
    ['Hallo, wie geht es dir? Ich bin nicht im Büro', 'de'],
    ['مرحبا، كيف حالك؟ شكرا جزيلا', 'ar'],
    ['آپ کیسے ہیں؟ میں ٹھیک ہوں', 'ur'],
    ['Привет, как дела? Всё хорошо', 'ru'],
    ['こんにちは、元気ですか', 'ja'],
    ['안녕하세요 반갑습니다', 'ko'],
    ['我们明天开会，这个很重要', 'zh-CN'],
    ['Xin chào, bạn có khỏe không', 'vi'],
    ['ok', null],
    ['👍👍', null],
    ['https://example.com/very/long/path', null],
  ];
  it.each(cases)('%#: %s', (text, lang) => expect(detectTextLanguage(text)).toBe(lang));
  it('ignores snippets', () => {
    expect(detectTextLanguage('```\nconst x = 1\n```')).toBe(null);
  });
  it('compares language tags', () => {
    expect(sameLanguage('en-US', 'en')).toBe(true);
    expect(sameLanguage('zh-CN', 'zh-TW')).toBe(false);
    expect(sameLanguage('hi', 'en')).toBe(false);
  });
});

describe('chat display settings', () => {
  it('defaults everything on and syncs with the appearance', () => {
    expect(chatDisplayOf(null)).toEqual({
      wrapText: true,
      autoDetectCode: true,
      detectLanguage: true,
    });
    expect(chatDisplayOf({ wrapText: false }).wrapText).toBe(false);
    expect(AppearancePatchSchema.safeParse({ chat: { wrapText: false } }).success).toBe(true);
    expect(AppearancePatchSchema.safeParse({ chat: { wrap: false } }).success).toBe(false);
  });
});
