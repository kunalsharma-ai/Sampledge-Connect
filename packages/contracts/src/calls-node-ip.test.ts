import { describe, expect, it } from 'vitest';
import { advertisedCallAddress, nodeIpCheck } from './calls.js';

describe('node_ip check', () => {
  it('reads the address LiveKit advertises from its TURN URLs', () => {
    expect(advertisedCallAddress(['turn:13.126.179.159:3478?transport=udp'])).toBe(
      '13.126.179.159',
    );
    expect(advertisedCallAddress(['turns:[2001:db8::1]:5349'])).toBe('2001:db8::1');
    expect(advertisedCallAddress(['turn:turn.example.com:3478?transport=udp'])).toBeNull();
    expect(advertisedCallAddress([])).toBeNull();
  });

  it('warns when node_ip is not where the domain points', () => {
    const c = nodeIpCheck('13.126.179.159', ['185.174.255.138'], 'connect.example.com');
    expect(c).toMatchObject({ id: 'node-ip', status: 'warn' });
    expect(c?.detail).toContain('13.126.179.159');
    expect(c?.fix).toContain('185.174.255.138');
  });

  it('passes when they match, and stays quiet with nothing to compare', () => {
    expect(nodeIpCheck('185.174.255.138', ['185.174.255.138'], 'x')?.status).toBe('ok');
    expect(nodeIpCheck(null, ['185.174.255.138'], 'x')).toBeNull();
    expect(nodeIpCheck('185.174.255.138', [], 'x')).toBeNull();
    // A private node_ip on a public site is the media check's job.
    expect(nodeIpCheck('10.0.0.5', ['185.174.255.138'], 'x')).toBeNull();
  });
});
