'use client';
import * as React from 'react';
import Link from 'next/link';
import {
  Check,
  ContactRound,
  Copy,
  Lock,
  MessageCircle,
  QrCode,
  ScanLine,
  Share2,
  UserPlus,
} from 'lucide-react';
import {
  initialsOf,
  qrFileName,
  renderQrCard,
  scanProfileUrl,
  type PublicCard,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useAuth } from '@/lib/auth';
import { avatarUrl } from '@/components/workspace/helpers';
import { visitorId } from '@/lib/scan-profile';
import { PersonalSignupForm, PublicShell } from '@/components/network/public-pages';
import { CardProfile, QrCardView } from './card-profile';
import { QrScanner } from './scanner';
import { openLink } from '@/lib/security-gate';

type Reason = 'inactive' | 'sign_in' | 'not_found' | 'hidden';

/**
 * The page a QR code or shared link opens: the owner's digital card, Save contact (vCard),
 * Connect (SampConnect Network), Share, Copy link, Show QR and Scan a code. A signed-in visitor
 * opens it through their session, so "signed-in only" cards and Message work.
 */
export function PublicCardPage({ code, fromQr }: { code: string; fromQr: boolean }) {
  const auth = useAuth();
  const { toast } = useToast();
  const [card, setCard] = React.useState<PublicCard | null>(null);
  const [reason, setReason] = React.useState<Reason | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [showQr, setShowQr] = React.useState(false);
  const [scan, setScan] = React.useState(false);
  const [requested, setRequested] = React.useState(false);
  const signedIn = auth.status === 'signed-in';

  React.useEffect(() => {
    if (auth.status === 'loading') return;
    let live = true;
    void (async () => {
      try {
        let c: PublicCard;
        const token = signedIn ? await auth.getAccessToken().catch(() => null) : null;
        if (token) c = await apiRequest<PublicCard>('GET', `/v1/scan/cards/${code}`, { token });
        else {
          const vid = visitorId();
          const res = await fetch(`${API_URL}/v1/scan/public/${code}?s=${fromQr ? 'q' : 'l'}`, {
            headers: vid ? { 'x-visitor-id': vid } : {},
          });
          const body = await res.json();
          if (!res.ok)
            throw Object.assign(new Error(body?.error?.message), {
              reason: body?.error?.details?.reason,
            });
          c = body as PublicCard;
        }
        if (live) setCard(c);
      } catch (e) {
        const r =
          (e as { reason?: Reason; error?: { details?: { reason?: Reason } } }).reason ??
          (e as { error?: { details?: { reason?: Reason } } }).error?.details?.reason;
        if (live) setReason(r ?? 'not_found');
      }
    })();
    return () => {
      live = false;
    };
  }, [code, fromQr, auth.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (reason)
    return (
      <PublicShell>
        <div className="mx-auto mt-10 max-w-md">
          <StateView
            state="empty"
            title={
              reason === 'inactive'
                ? 'This QR code is turned off'
                : reason === 'sign_in'
                  ? 'Sign in to see this profile'
                  : 'Profile not available'
            }
            description={
              reason === 'inactive'
                ? 'Its owner switched it off for now. Ask them for a new code.'
                : reason === 'sign_in'
                  ? 'This person shares their card with SampConnect members only.'
                  : 'The code may be old or mistyped, or the profile is private.'
            }
          />
          {reason === 'sign_in' ? (
            <div className="mt-4 flex justify-center gap-2">
              <Button asChild>
                <Link href={`/login?next=/p/${code}`}>
                  <Lock /> Sign in
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/signup">Create free account</Link>
              </Button>
            </div>
          ) : null}
        </div>
      </PublicShell>
    );
  if (!card)
    return (
      <PublicShell>
        <StateView state="loading" title="Opening profile" />
      </PublicShell>
    );

  const url = card.url;
  const share = async () => {
    if (navigator.share) {
      await navigator
        .share({ title: card.displayName, text: `${card.displayName} on SampConnect`, url })
        .catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    toast({ title: 'Link copied', tone: 'success' });
  };
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const vcardHref = `${API_URL}/v1/scan/public/${card.code}/vcard`;
  const saveContact = async () => {
    // Phones open the contact straight away; desktops download a .vcf file.
    if (!signedIn) return void (window.location.href = vcardHref);
    const res = await fetch(`${API_URL}/v1/scan/cards/${card.code}/vcard`, {
      headers: { authorization: `Bearer ${await auth.getAccessToken()}` },
    });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = qrFileName(card.displayName, 'vcf');
    a.click();
  };
  const connect = async () => {
    if (!card.networkUserId) return;
    try {
      await auth.enterNetwork();
      const token = await auth.tokenFor(auth.personal ? 'current' : 'network');
      if (!token) return;
      await apiRequest('POST', '/v1/network/requests', {
        token,
        body: { clientActionId: crypto.randomUUID(), toUserId: card.networkUserId },
      });
      setRequested(true);
      toast({ title: `Request sent to ${card.displayName}`, tone: 'success' });
    } catch (e) {
      toast({
        title: "Couldn't send the request",
        description: (e as Error).message,
        tone: 'danger',
      });
    }
  };
  const qr = renderQrCard({
    url: scanProfileUrl(new URL(url).origin, card.code, true),
    design: card.design,
    name: card.displayName,
    photo: avatarUrl(card.avatarUrl),
    initials: initialsOf(card.displayName),
  });
  const isSelf = card.viewer?.isSelf;

  return (
    <PublicShell>
      <div className="mx-auto grid max-w-4xl gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <CardProfile
          card={card}
          actions={
            <>
              <Button size="lg" onClick={() => void saveContact()}>
                <ContactRound /> Save contact
              </Button>
              {card.networkUserId && signedIn && !isSelf ? (
                card.viewer?.connected ? (
                  <Button size="lg" variant="secondary" disabled>
                    <Check /> Connected
                  </Button>
                ) : (
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => void connect()}
                    disabled={requested}
                  >
                    <UserPlus /> {requested ? 'Requested' : 'Connect'}
                  </Button>
                )
              ) : null}
              {card.viewer?.sameWorkspaceUserId ? (
                <Button size="lg" variant="secondary" asChild>
                  <Link href="/app">
                    <MessageCircle /> Message
                  </Link>
                </Button>
              ) : null}
              <Button size="lg" variant="ghost" onClick={() => void share()}>
                <Share2 /> Share
              </Button>
            </>
          }
        />
        <aside className="flex flex-col gap-3">
          <div className="rounded-3xl border border-border bg-surface p-4 shadow-lg">
            <button
              type="button"
              onClick={() => setShowQr(true)}
              className="block w-full"
              aria-label="Show the QR code bigger"
            >
              <QrCardView svg={qr} label={`${card.displayName}'s QR code`} />
            </button>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="secondary" size="sm" onClick={() => void copy()}>
                {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy link'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setShowQr(true)}>
                <QrCode /> Show QR
              </Button>
            </div>
            <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setScan(true)}>
              <ScanLine /> Scan a QR code
            </Button>
          </div>
          {!signedIn && card.networkUserId ? (
            <div className="rounded-3xl border border-border bg-surface-glass p-5 shadow-lg backdrop-blur-xl">
              <h2 className="text-h3 text-text">Connect with {card.displayName.split(' ')[0]}</h2>
              <p className="mb-4 mt-1 text-label font-normal text-text-muted">
                Free account, one minute. You&apos;ll follow them straight away.
              </p>
              <PersonalSignupForm
                follow={{ type: 'user', id: card.networkUserId }}
                cta="Create account and connect"
              />
            </div>
          ) : !signedIn ? (
            <div className="rounded-3xl border border-border bg-surface p-5 text-center">
              <p className="text-label text-text">Make your own QR profile</p>
              <p className="mb-3 text-meta text-text-muted">Free on SampConnect</p>
              <Button asChild size="sm">
                <Link href="/signup">Get started</Link>
              </Button>
            </div>
          ) : null}
        </aside>
      </div>
      <Dialog open={showQr} onOpenChange={setShowQr}>
        <DialogContent
          title={`${card.displayName}'s QR code`}
          description="Let someone scan it from your screen."
        >
          <QrCardView
            svg={qr}
            label={`${card.displayName}'s QR code`}
            className="mx-auto max-w-sm"
          />
        </DialogContent>
      </Dialog>
      <Dialog open={scan} onOpenChange={setScan}>
        <DialogContent title="Scan a QR code" className="w-[min(560px,calc(100vw-2rem))]">
          <QrScanner
            onResult={(t) => {
              if (t.kind === 'card') window.location.href = `/p/${t.code}`;
              else if (t.kind === 'network') window.location.href = `/n/${t.handle}`;
              else if (t.kind === 'link') openLink(t.url);
            }}
          />
        </DialogContent>
      </Dialog>
    </PublicShell>
  );
}
