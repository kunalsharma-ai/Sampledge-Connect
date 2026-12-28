# SampConnect's own rules for ClamAV

`sampconnect.*` is copied into the signature folder when the container starts (docs/security.md →
ClamAV). Change them here, or add a `sampconnect.hdb` or YARA `sampconnect.yar`, and build the image
again.

The name decides what happens to a file: `Heuristics.SampConnect.Program.*` is blocked as a program,
`…Script.*` as a script, `…Suspicious.*` is held for a person. Every other name counts as malware.
Keep the `Heuristics.` in front: ClamAV then goes on looking, so a rule of ours never hides a real
malware name (YARA rules can't do that, so use those only for real malware).

- `sampconnect.cdb`: programs and scripts inside archives, also RAR, 7z and CAB.
- `sampconnect.ldb`: hidden PowerShell commands (two or more tricks together), and pages that send
  a typed password to a Telegram bot or Discord.
