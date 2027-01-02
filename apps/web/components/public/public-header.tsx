'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, ChevronDown, Menu as MenuIcon, X } from 'lucide-react';
import { SiteLink } from '@/components/site/page-film';
import { Window } from '@/components/site/phone';
import { Wordmark } from '@/components/brand';
import { LanguagePicker } from '@/components/language-picker';
import { LINKS, MENUS, type Menu } from './site-menu';
import '@/app/site.css';
import '@/app/site-header.css';

/**
 * The header of the public pages: logo, four panels (Work, Connect, Business, Features) that show
 * the real screen of what you point at, the other pages, language, Sign in and Get Started.
 */
export function PublicHeader() {
  const t = useT();
  const path = usePathname();
  const [panel, setPanel] = React.useState<Menu['id'] | null>(null);
  const [open, setOpen] = React.useState(false);
  const bar = React.useRef<HTMLElement>(null);
  const shut = React.useCallback(() => {
    setPanel(null);
    setOpen(false);
  }, []);
  React.useEffect(shut, [path, shut]);
  const any = open || panel !== null;
  React.useEffect(() => {
    if (!any) return;
    const away = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) shut();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      shut();
      bar.current?.querySelector<HTMLElement>('button[aria-expanded="true"]')?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [any, shut]);
  return (
    <header
      ref={bar}
      className="sh sc-day"
      onBlur={(e) => {
        if (panel && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) shut();
      }}
    >
      <div className="sh__in">
        <Link href="/" aria-label={t('SampConnect home')} className="sh__logo">
          <Wordmark animated />
        </Link>
        <nav aria-label={t('Main')} className="sh__nav">
          <SiteLink href="/" film={t('Home')} aria-current={path === '/' ? 'page' : undefined}>
            {t('Home')}
          </SiteLink>
          {MENUS.map((m) => (
            <div key={m.id} data-w={m.id}>
              <button
                type="button"
                aria-expanded={panel === m.id}
                aria-controls={`menu-${m.id}`}
                data-here={path === m.all.href || undefined}
                onClick={() => setPanel((p) => (p === m.id ? null : m.id))}
              >
                {t(m.name)} <ChevronDown aria-hidden />
              </button>
              <Panel menu={m} open={panel === m.id} onGo={shut} />
            </div>
          ))}
          {LINKS.map((l) => (
            <SiteLink
              key={l.href}
              href={l.href}
              film={t(l.label)}
              aria-current={path === l.href ? 'page' : undefined}
            >
              {t(l.label)}
            </SiteLink>
          ))}
        </nav>
        <div className="sh__end">
          <LanguagePicker className="sh__lang" />
          <SiteLink href="/login" film={t('Sign in')} className="sh__in-link">
            {t('Sign in')}
          </SiteLink>
          <SiteLink
            href="/signup"
            film={t('Join SampConnect')}
            className="nx-btn nx-btn--main nx-btn--small"
          >
            {t('Get Started')}
          </SiteLink>
          {/* The place of the support button (components/site/support.css). */}
          <span aria-hidden className="sh__help" />
          <button
            type="button"
            className="sh__burger"
            aria-label={open ? t('Close menu') : t('Open menu')}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X aria-hidden /> : <MenuIcon aria-hidden />}
          </button>
        </div>
      </div>
      {open ? (
        <nav aria-label={t('Main')} className="sh__sheet">
          {MENUS.map((m) => (
            <details key={m.id} name="site-menu" data-w={m.id}>
              <summary>
                {t(m.name)} <ChevronDown aria-hidden />
              </summary>
              <ul>
                <li>
                  <SiteLink href={m.all.href} film={t(m.name)} onClick={shut}>
                    <b>{t(m.all.name)}</b>
                  </SiteLink>
                </li>
                {m.groups
                  .flatMap((g) => g.items)
                  .map((x) => (
                    <li key={x.name}>
                      <SiteLink href={x.href} film={t(x.name)} onClick={shut}>
                        {t(x.name)}
                      </SiteLink>
                    </li>
                  ))}
              </ul>
            </details>
          ))}
          <ul className="sh__links">
            {[{ href: '/', label: 'Home' }, ...LINKS].map((l) => (
              <li key={l.href}>
                <SiteLink
                  href={l.href}
                  film={t(l.label)}
                  aria-current={path === l.href ? 'page' : undefined}
                  onClick={shut}
                >
                  {t(l.label)}
                </SiteLink>
              </li>
            ))}
          </ul>
          <div className="sh__foot">
            <LanguagePicker variant="pill" align="start" />
            <SiteLink href="/login" film={t('Sign in')} className="nx-btn nx-btn--small">
              {t('Sign in')}
            </SiteLink>
            <SiteLink
              href="/signup"
              film={t('Join SampConnect')}
              className="nx-btn nx-btn--main nx-btn--small"
            >
              {t('Get Started')}
            </SiteLink>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

/** One panel: three groups of links, and the real screen of the one you point at. */
function Panel({ menu, open, onGo }: { menu: Menu; open: boolean; onGo: () => void }) {
  const t = useT();
  const [seen, setSeen] = React.useState(false);
  const [desk, setDesk] = React.useState(menu.first);
  React.useEffect(() => {
    if (open) setSeen(true);
    else setDesk(menu.first);
  }, [open, menu]);
  return (
    <div id={`menu-${menu.id}`} hidden={!open} className="sh__panel">
      <div className="sh__panel-in">
        {menu.groups.map((g) => (
          <div key={g.title}>
            <p>{t(g.title)}</p>
            <ul>
              {g.items.map((x) => (
                <li key={x.name}>
                  <SiteLink
                    href={x.href}
                    film={t(x.name)}
                    onClick={onGo}
                    onPointerEnter={() => setDesk(x.desk)}
                    onFocus={() => setDesk(x.desk)}
                  >
                    <b>{t(x.name)}</b>
                    <span>{t(x.line)}</span>
                  </SiteLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="sh__look">
          {/* The pictures are fetched once somebody opens the panel. */}
          {seen ? <Window name={desk} title={t(menu.name)} /> : null}
          <SiteLink href={menu.all.href} film={t(menu.name)} onClick={onGo} className="nx-btn">
            {t(menu.all.name)} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
          </SiteLink>
        </div>
      </div>
    </div>
  );
}
