import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CONSOLE_TENANT_SLUG, NETWORK_TENANT_SLUG } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { MailerService } from '../mail/mailer.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuthService, type NewDeviceSignIn } from './auth.service.js';
import { newDeviceMail } from './sign-in-mail.js';

/**
 * "New sign-in to your account" (docs/sign-in.md → New device alert): the bell, a push to your
 * other devices and an email, the first time your account is used on a device. Runs after the
 * sign-in has finished, so a mail or push problem never holds one up.
 */
@Injectable()
export class SignInAlertsService implements OnModuleInit {
  private readonly log = new Logger('SignInAlerts');
  constructor(
    private readonly auth: AuthService,
    private readonly notifications: NotificationsService,
    private readonly mailer: MailerService,
    private readonly mails: AccountMailService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.auth.onNewDevice((e) => void this.alert(e));
  }

  private async alert(e: NewDeviceSignIn): Promise<void> {
    // The console has no notification bell; its accounts still get the email.
    const bell = e.tenant.slug === CONSOLE_TENANT_SLUG ? null : this.notify(e);
    const results = await Promise.allSettled([bell, this.email(e)]);
    for (const r of results)
      if (r.status === 'rejected')
        this.log.warn(`New device alert for ${e.user._id} failed: ${String(r.reason)}`);
  }

  private notify(e: NewDeviceSignIn) {
    return this.notifications.notifyNewDevice(e.tenant._id, {
      userId: e.user._id,
      sessionId: e.sessionId,
      deviceName: e.deviceName,
    });
  }

  private async email(e: NewDeviceSignIn) {
    if (!(await this.mailer.enabled(e.tenant._id, 'sign_in_alert'))) return;
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const isConsole = e.tenant.slug === CONSOLE_TENANT_SLUG;
    await this.mailer.send(
      e.tenant._id,
      newDeviceMail({
        to: { name: e.user.displayName, email: e.user.email },
        brand: await this.mails.brand(e.tenant),
        where: e.tenant.slug === NETWORK_TENANT_SLUG ? 'SampConnect' : e.tenant.name,
        device: e.deviceName,
        ip: e.ip,
        at: e.at,
        timeZone: e.user.timeZone ?? null,
        link: isConsole ? `${base}/console` : `${base}/app?s=settings-security`,
      }),
      { category: 'sign_in_alert', userId: e.user._id },
    );
  }
}
