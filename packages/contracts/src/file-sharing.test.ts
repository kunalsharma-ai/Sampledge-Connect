import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILE_SHARING_POLICY,
  FileSharingPolicySchema,
  fileFingerprint,
  fileGroupOf,
  fileRejectReason,
} from './file-sharing.js';

describe('file sharing rules', () => {
  it('sorts the formats Kunal listed into groups', () => {
    for (const n of [
      'a.pdf',
      'a.doc',
      'a.docx',
      'a.xls',
      'a.xlsx',
      'a.ppt',
      'a.pptx',
      'a.txt',
      'a.csv',
    ])
      expect(fileGroupOf(n)).toBe('documents');
    for (const n of ['a.jpg', 'a.jpeg', 'a.png', 'a.webp']) expect(fileGroupOf(n)).toBe('images');
    expect(fileGroupOf('a.mp4')).toBe('videos');
    expect(fileGroupOf('voice.m4a')).toBe('audio');
    expect(fileGroupOf('a.zip')).toBe('archives');
    expect(fileGroupOf('noext', 'video/quicktime')).toBe('videos');
    expect(fileGroupOf('model.stl')).toBe('other');
  });

  it('allows everything but programs by default, up to 100 MB', () => {
    expect(fileRejectReason({ name: 'Q3.xlsx', size: 1000 })).toBeNull();
    expect(fileRejectReason({ name: 'setup.exe', size: 1000 })).toMatch(/Programs/);
    expect(fileRejectReason({ name: 'big.mp4', size: 101 * 1024 * 1024 })).toMatch(/up to 100 MB/);
    expect(fileRejectReason({ name: 'empty.txt', size: 0 })).toMatch(/empty/);
  });

  it('applies a workspace’s own rules', () => {
    const p = FileSharingPolicySchema.parse({
      maxFileMb: 1024,
      allowed: { videos: false },
      blockedExtensions: ['.ISO'],
    });
    expect(p.allowed.documents).toBe(true);
    expect(fileRejectReason({ name: 'a.mov', size: 10 }, p)).toMatch(/Videos aren’t allowed/);
    expect(fileRejectReason({ name: 'disk.iso', size: 10 }, p)).toMatch(/\.iso files/);
    expect(fileRejectReason({ name: 'big.zip', size: 1500 * 1024 * 1024 }, p)).toMatch(/1 GB/);
    // A recorded clip only has to fit the size.
    expect(
      fileRejectReason({ name: 'clip.webm', size: 10, type: 'video/webm', recording: true }, p),
    ).toBeNull();
    expect(DEFAULT_FILE_SHARING_POLICY.scanner.mode).toBe('basic');
    expect(() => FileSharingPolicySchema.parse({ maxFileMb: 5000 })).toThrow();
  });

  it('recognises the same file dropped twice', () => {
    const f = { name: 'Report.pdf', size: 10 };
    expect(fileFingerprint(f)).toBe(fileFingerprint({ name: 'report.PDF', size: 10 }));
    expect(fileFingerprint(f)).not.toBe(fileFingerprint({ ...f, size: 11 }));
  });
});
