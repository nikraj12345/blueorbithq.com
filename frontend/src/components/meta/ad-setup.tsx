'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';

interface Row {
  label: string;
  value: string;
}

export interface AdSetup {
  otpState: 'ENABLED' | 'OPTIONAL' | 'DISABLED' | 'UNKNOWN';
  previewUrl: string | null;
  creative: {
    format: string | null;
    thumbnails: string[];
    headlines: string[];
    texts: string[];
    descriptions: string[];
    buttons: string[];
  };
  campaign: Row[];
  adSet: Row[];
  audience: Row[];
  advantageAudience: boolean;
  interestGroups: string[][];
  excludedInterests: string[];
  placements: Row[];
  forms: {
    id: string;
    name: string;
    status: string | null;
    otp: string;
    otpRequired: boolean;
    current: boolean;
    introTitle: string | null;
    introText: string | null;
    questionsTitle: string | null;
    questions: { label: string; type: string; options: string[] }[];
    thankYou: Row[];
  }[];
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
      <h3 className="text-[15px] font-semibold text-[#0F172A]">{title}</h3>
      {hint && <p className="text-[12px] text-[#64748B]">{hint}</p>}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="divide-y divide-[#F1F3F9]">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[130px_minmax(0,1fr)] gap-3 py-2 text-[12.5px]">
          <dt className="text-[#64748B]">{r.label}</dt>
          <dd className="font-medium break-words whitespace-pre-line text-[#0F172A]">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-[10.5px] font-semibold tracking-wide text-[#64748B] uppercase">{children}</p>;
}

function Chips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <span
          key={i}
          className="rounded-md border border-[#E7EAF3] bg-[#F5F6FA] px-2 py-1 text-[11.5px] text-[#0F172A]"
        >
          {i}
        </span>
      ))}
    </div>
  );
}

function Copy({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-1.5">
      <Label>{title}</Label>
      {items.map((text) => (
        <p
          key={text}
          className="rounded-xl bg-[#F5F6FA] px-3 py-2.5 text-[12.5px] break-words whitespace-pre-line text-[#0F172A]"
        >
          {text}
        </p>
      ))}
    </div>
  );
}

const OTP_BADGE = {
  ENABLED: { text: 'Enabled', tone: 'bg-[#E8F7EE] text-[#15803D]' },
  OPTIONAL: { text: 'Optional', tone: 'bg-[#FBF3DD] text-[#8A6114]' },
  DISABLED: { text: 'Not enabled', tone: 'bg-rose-50 text-rose-700' },
  UNKNOWN: { text: 'Not confirmed by Meta', tone: 'bg-slate-100 text-slate-600' },
};

export const useAdSetup = (adId: string) =>
  useQuery({
    queryKey: ['meta', 'ad-setup', adId],
    queryFn: () => api<AdSetup>(`/integrations/meta/ads/${adId}/setup`),
    refetchInterval: 60_000,
    retry: false,
  });

/** The yes/no answer, visible on the ad without opening its setup. */
export function OtpField({ adId }: { adId: string }) {
  const { data, isLoading } = useAdSetup(adId);
  const badge = OTP_BADGE[data?.otpState ?? 'UNKNOWN'];
  return (
    <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E7EAF3] bg-white px-4 py-3">
      <span className="text-[13px] font-semibold text-[#0F172A]">Phone OTP verification</span>
      <span className={`rounded-full px-3 py-1 text-[12px] font-semibold ${badge.tone}`}>
        {isLoading ? 'Checking…' : badge.text}
      </span>
    </div>
  );
}

export function AdSetupView({ adId }: { adId: string }) {
  const { data, isLoading, error } = useAdSetup(adId);

  if (isLoading) return <Skeleton className="h-[420px] rounded-[18px]" />;
  if (!data) {
    return (
      <p className="rounded-[18px] border border-[#E7EAF3] bg-white p-5 text-[13px] text-rose-600">
        {errorMessage(error)}
      </p>
    );
  }

  const { creative } = data;
  return (
    <div className="flex flex-col gap-4">
      <Section
        title="Creative"
        hint={[creative.format, creative.buttons.length && `Button: ${creative.buttons.join(', ')}`]
          .filter(Boolean)
          .join(' · ')}
      >
        {creative.thumbnails.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {creative.thumbnails.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs on Meta's CDN
              <img
                key={src}
                src={src}
                alt={`Ad creative ${i + 1}`}
                referrerPolicy="no-referrer"
                className="h-40 rounded-xl border border-[#E7EAF3] bg-[#F5F6FA] object-contain"
              />
            ))}
          </div>
        )}
        <Copy title="Headline" items={creative.headlines} />
        <Copy title="Primary text" items={creative.texts} />
        <Copy title="Description" items={creative.descriptions} />
        {data.previewUrl && (
          <a
            href={data.previewUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#2563EB]"
          >
            See the ad as people see it <ExternalLink className="size-3.5" />
          </a>
        )}
      </Section>

      <Section title="Campaign">
        <Rows rows={data.campaign} />
      </Section>

      <Section title="Ad set: budget, bidding & schedule">
        <Rows rows={data.adSet} />
      </Section>

      <Section
        title="Audience"
        hint={
          data.advantageAudience
            ? 'Advantage+ is on: Meta may show the ad beyond the suggested age and interests.'
            : undefined
        }
      >
        <Rows rows={data.audience} />
        {data.interestGroups.map((group, i) => (
          <div key={i} className="space-y-1.5">
            <Label>{i === 0 ? 'Interests & detailed targeting (any of)' : 'And also any of'}</Label>
            <Chips items={group} />
          </div>
        ))}
        {data.excludedInterests.length > 0 && (
          <div className="space-y-1.5">
            <Label>Excluded</Label>
            <Chips items={data.excludedInterests} />
          </div>
        )}
      </Section>

      <Section title="Placements">
        <Rows rows={data.placements} />
      </Section>

      {data.forms.map((f) => (
        <Section
          key={f.id}
          title={`Instant form: ${f.name}`}
          hint={f.current ? 'On the ad now' : 'Used earlier: some leads came through this form'}
        >
          <div
            className={`rounded-xl px-3 py-2.5 text-[12.5px] ${f.otpRequired ? 'bg-[#E8F7EE] text-[#15803D]' : 'bg-[#FBF3DD] text-[#8A6114]'}`}
          >
            <span className="font-semibold">Phone OTP verification: </span>
            {f.otp}
          </div>
          {(f.introTitle || f.introText) && (
            <div className="space-y-1.5">
              <Label>Intro screen</Label>
              <div className="rounded-xl bg-[#F5F6FA] px-3 py-2.5 text-[12.5px] whitespace-pre-line text-[#0F172A]">
                {f.introTitle && <p className="font-semibold">{f.introTitle}</p>}
                {f.introText}
              </div>
            </div>
          )}
          <div className="space-y-2">
            <Label>Questions</Label>
            {f.questionsTitle && <p className="text-[12px] text-[#64748B]">{f.questionsTitle}</p>}
            <ol className="space-y-2">
              {f.questions.map((q, i) => (
                <li key={q.label} className="rounded-xl border border-[#E7EAF3] p-3">
                  <p className="text-[12.5px] font-semibold text-[#0F172A]">
                    {i + 1}. {q.label}
                  </p>
                  <p className="mb-1.5 text-[11px] text-[#64748B]">{q.type}</p>
                  <Chips items={q.options} />
                </li>
              ))}
            </ol>
          </div>
          {f.thankYou.length > 0 && (
            <div>
              <Label>Thank-you screen</Label>
              <Rows rows={f.thankYou} />
            </div>
          )}
        </Section>
      ))}
    </div>
  );
}
