import { CONNECTOR_CATALOG } from '@sampledge/contracts';
import { ProviderError, type ConnectorAdapter } from './types.js';

/** The visitor's browser fetches replies from SampConnect itself (docs/website-chat.md). */
export const websiteAdapter: ConnectorAdapter = {
  provider: 'website',
  descriptor: CONNECTOR_CATALOG.website,
  testCredentials: () => ({}),
  async send() {
    throw new ProviderError('Website replies are fetched by the visitor', 'fatal');
  },
  async testConnection() {
    return 'Built into SampConnect: nothing to connect.';
  },
  sandboxResponse: () => ({}),
};
