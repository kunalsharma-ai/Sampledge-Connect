import {
  actionLevel,
  worseLevel,
  type SecurityFindingCode,
  type SecurityLevel,
  type SecurityPolicy,
} from '@sampledge/contracts';

/** What each finding means under a policy (docs/security.md → Levels). */
export function levelOf(code: SecurityFindingCode, p: SecurityPolicy): SecurityLevel {
  switch (code) {
    case 'malware':
    case 'known_bad':
      return 'critical';
    case 'program':
    case 'shortcut':
    case 'disguised':
    case 'macro_dangerous':
    case 'dangerous_script':
    case 'remote_content':
    case 'exploit':
    case 'bomb':
    case 'bad_link_inside':
    case 'bad_qr':
    case 'blocklisted':
    case 'reputation':
    case 'fake_login':
    case 'hidden_address':
    case 'script_link':
    case 'private_redirect':
      return 'high';
    case 'scanner_suspicious':
    case 'disk_image':
    case 'hidden_content':
    case 'nested':
    case 'raw_ip':
    case 'many_redirects':
    case 'lookalike':
    case 'insecure_login':
    case 'login_elsewhere':
    case 'reported':
      return 'suspicious';
    case 'macro':
      return actionLevel(p.rules.macros, 'suspicious');
    case 'script_file':
      return actionLevel(p.rules.scripts, 'suspicious');
    case 'active_content':
      return actionLevel(p.rules.webPages, 'suspicious');
    case 'password':
      return actionLevel(p.rules.passwords, 'unverified');
    case 'unknown_type':
      return actionLevel(p.rules.unknown, 'unverified');
    case 'damaged':
      return actionLevel(p.rules.damaged, 'unverified');
    case 'shortened':
      return actionLevel(p.rules.shortLinks, 'suspicious');
    case 'unreachable':
      return actionLevel(p.rules.unreachable, 'suspicious');
    case 'download':
      return actionLevel(p.rules.downloads, 'suspicious');
    case 'new_domain':
      return actionLevel(p.rules.newDomains, 'suspicious');
    case 'too_big':
    case 'not_checked':
      return 'unverified';
    case 'mismatch':
    case 'risky_words':
      return 'low';
  }
}

export function verdictOf(
  codes: readonly SecurityFindingCode[],
  p: SecurityPolicy,
): { level: SecurityLevel; codes: SecurityFindingCode[] } {
  const rated = codes.map((c) => ({ c, level: levelOf(c, p) })).filter((x) => x.level !== 'safe');
  const level = rated.reduce<SecurityLevel>((a, x) => worseLevel(a, x.level), 'safe');
  // The worst first: that is the reason people read.
  const order = (l: SecurityLevel) => (worseLevel(l, level) === l && l === level ? 0 : 1);
  return { level, codes: rated.sort((a, b) => order(a.level) - order(b.level)).map((x) => x.c) };
}
