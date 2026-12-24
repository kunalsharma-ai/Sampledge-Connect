import { Injectable, type OnModuleInit } from '@nestjs/common';
import { LiveKitClient } from '../calls/livekit.js';
import { IntegrationSettingsService } from './integration-settings.service.js';
import { testSms } from './sms.js';
import { testJitsi } from '../calls/jitsi.js';
import { checkSmtp, smtpFrom } from '../mail/smtp.js';

/**
 * Connection tests and legacy env fallbacks for the core providers declared in
 * contracts (smtp, livekit). Consumers read them with settings.get(tenantId, id).
 */
@Injectable()
export class CoreIntegrationHooks implements OnModuleInit {
  constructor(private readonly settings: IntegrationSettingsService) {}

  onModuleInit() {
    this.settings.attach('smtp', {
      envFallback: (cfg) =>
        cfg.SMTP_HOST && cfg.SMTP_FROM
          ? {
              host: cfg.SMTP_HOST,
              port: cfg.SMTP_PORT,
              security: cfg.SMTP_SECURE ? 'tls' : cfg.SMTP_REQUIRE_TLS ? 'starttls' : 'none',
              username: cfg.SMTP_USER ?? null,
              password: cfg.SMTP_PASSWORD ?? null,
              from: cfg.SMTP_FROM,
            }
          : null,
      // Its own connection timeout goes up to 60 seconds.
      testTimeoutMs: 65_000,
      test: async (v) => {
        const smtp = smtpFrom(v);
        if (!smtp) return { ok: false, message: 'Fill in the host and the sender email address.' };
        return checkSmtp(smtp, true);
      },
    });

    this.settings.attach('sms', { test: (v) => testSms(v) });

    this.settings.attach('jitsi', { test: (v) => testJitsi(v) });

    this.settings.attach('livekit', {
      envFallback: (cfg) =>
        cfg.LIVEKIT_PUBLIC_URL && cfg.LIVEKIT_API_KEY && cfg.LIVEKIT_API_SECRET
          ? {
              publicUrl: cfg.LIVEKIT_PUBLIC_URL,
              apiUrl: cfg.LIVEKIT_API_URL ?? null,
              apiKey: cfg.LIVEKIT_API_KEY,
              apiSecret: cfg.LIVEKIT_API_SECRET,
            }
          : null,
      // An authenticated room-service call: bad keys get 401, a missing room is fine.
      test: async (v) => {
        const publicUrl = String(v.publicUrl);
        const apiUrl = v.apiUrl ? String(v.apiUrl) : publicUrl.replace(/^ws/, 'http');
        const client = new LiveKitClient({
          publicUrl,
          apiUrl,
          apiKey: String(v.apiKey),
          apiSecret: String(v.apiSecret ?? ''),
        });
        await client.listParticipants('connect-connection-test');
        return { ok: true, message: `LiveKit at ${apiUrl} accepted the API key` };
      },
    });
  }
}
