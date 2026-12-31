import { CONNECTOR_CATALOG } from '@sampledge/contracts';
import { ProviderError, type ConnectorAdapter } from './types.js';

/**
 * Both ends are SampConnect, so there is no provider to call: the outbound worker posts the reply in
 * the person's chat itself (business/reach/business-reach.service.ts).
 */
export const sampconnectAdapter: ConnectorAdapter = {
  provider: 'sampconnect',
  descriptor: CONNECTOR_CATALOG.sampconnect,
  testCredentials: () => ({}),
  async send() {
    throw new ProviderError('SampConnect replies are posted in the chat', 'fatal');
  },
  async testConnection() {
    return 'Built into SampConnect: nothing to connect.';
  },
  sandboxResponse: () => ({}),
};
