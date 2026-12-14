import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Ban, Copy, FileText, Globe, Mail, MailCheck, Paperclip, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Collapse } from "../../components/app/Collapse";
import { SectionIndex, type SectionLink } from "../../components/app/SectionPanel";
import { ProTag, ToggleRow } from "../../components/app/Status";
import { AutoresponderSection } from "../../components/settings/AutoresponderSection";
import { ExtrasSection } from "../../components/settings/ExtrasSection";
import { NotificationsSection } from "../../components/settings/NotificationsSection";
import { SpamRulesSection } from "../../components/settings/SpamRulesSection";
import { FormSection as Section, HALF, NO_AUTOFIX, SaveButton, fieldError, useDraft, useSave } from "../../components/settings/shared";
import { Button } from "../../components/ui/button";
import { SwapLabel } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import { Field, Label } from "../../components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Switch } from "../../components/ui/switch";
import { RETENTION_OPTIONS, api, errorMessage, type CaptchaProvider, type FormDetail, type SettingsPatch, type SpamLevel } from "../../lib/api";
import { qk, useForms, useMe } from "../../lib/queries";
import { formNameClash } from "../../lib/utils";
import { useFormOutlet } from "./FormLayout";

const RETENTION_LABEL: Record<number, string> = { 7: "7 days", 30: "30 days", 90: "90 days", 365: "1 year", 1095: "3 years" };
const CAPTCHA_LABEL: Record<CaptchaProvider, string> = {
  none: "None",
  hcaptcha: "hCaptcha",
  turnstile: "Cloudflare Turnstile",
  recaptcha: "Google reCAPTCHA v3",
};
const SCORES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const SPAM_LEVEL: Record<SpamLevel, { name: string; text: string }> = {
  basic: { name: "Basic", text: "Catches common spam and rarely flags real messages." },
  strict: { name: "Strict", text: "Also flags links in name fields, shouting and odd character mixes. Check the Spam tab now and then." },
};
const FOREVER = "forever";

/** Section index: ids match the section cards below (and the #hash deep links, e.g. #danger). */
const SECTIONS: SectionLink[] = [
  { id: "general", label: "General", icon: <FileText /> },
  { id: "notifications", label: "Email notifications", icon: <Mail /> },
  { id: "autoresponder", label: "Autoresponder", icon: <MailCheck /> },
  { id: "spam", label: "Spam protection", icon: <ShieldCheck /> },
  { id: "rules", label: "Spam rules", icon: <Ban /> },
  { id: "domains", label: "Allowed domains", icon: <Globe /> },
  { id: "fields", label: "Files and fields", icon: <Paperclip /> },
  { id: "retention", label: "Data retention", icon: <Archive /> },
  { id: "danger", label: "Danger zone", icon: <TriangleAlert />, danger: true },
];
const ICON = Object.fromEntries(SECTIONS.map((s) => [s.id, s.icon]));

/** Settings card with its index icon. */
const FormSection = (p: Omit<Parameters<typeof Section>[0], "icon">) => <Section {...p} icon={ICON[p.id]} />;

/**
 * Section index on the left (chip row on small screens), then one bordered card per section, each with its own
 * Save, then the danger zone.
 */
export default function SettingsTab() {
  const form = useFormOutlet();
  return (
    <div className="lg:grid lg:grid-cols-[184px_minmax(0,760px)] lg:gap-8">
      <SectionIndex label="Settings sections" items={SECTIONS} />
      <div className="min-w-0 space-y-4">
        <GeneralSection form={form} />
        <NotificationsSection form={form} icon={ICON.notifications} />
        <AutoresponderSection form={form} icon={ICON.autoresponder} />
        <SpamSection form={form} />
        <SpamRulesSection form={form} icon={ICON.rules} />
        <DomainsSection form={form} />
        <ExtrasSection form={form} icon={ICON.fields} />
        <RetentionSection form={form} />
        <DangerSection form={form} />
      </div>
    </div>
  );
}

function GeneralSection({ form }: { form: FormDetail }) {
  const qc = useQueryClient();
  const initial = () => ({ name: form.name, website: form.website ?? "", redirect: form.settings.redirectUrl ?? "", paused: form.status === "paused" });
  const [d, set] = useDraft(initial, [form]);
  const save = useMutation({
    mutationFn: async () => {
      const res = await api.forms.updateSettings(form.id, { name: d.name, website: d.website.trim() || null, redirectUrl: d.redirect.trim() || null });
      if (d.paused !== (form.status === "paused")) await api.forms.setPaused(form.id, d.paused);
      return res;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.form(form.id) });
      qc.invalidateQueries({ queryKey: qk.forms });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success("General settings saved");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const i = initial();
  const forms = useForms();
  const clash = formNameClash(forms.data?.forms, d.name, form.id);
  const dirty = d.name !== i.name || d.website !== i.website || d.redirect !== i.redirect || d.paused !== i.paused;
  return (
    <FormSection id="general" title="General" description="Name, website and what happens after someone submits." onSubmit={() => !clash && save.mutate()} footer={<SaveButton pending={save.isPending} dirty={dirty && !clash} />}>
      <Field id="s-name" label="Form name" error={clash ?? fieldError(save, "name")}>
        <Input id="s-name" value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={120} required autoComplete="off" enterKeyHint="done" />
      </Field>
      <Field id="s-website" label="Website URL" hint="Where the form lives. For your reference only." error={fieldError(save, "website")}>
        <Input
          id="s-website"
          type="url"
          inputMode="url"
          autoComplete="url"
          enterKeyHint="done"
          {...NO_AUTOFIX}
          value={d.website}
          onChange={(e) => set("website", e.target.value)}
          placeholder="https://example.com"
        />
      </Field>
      <Field
        id="s-redirect"
        label="Redirect after submit"
        hint="Where visitors go after a plain HTML form posts. Leave empty for our thank-you page. JavaScript forms get a JSON reply instead."
        error={fieldError(save, "redirectUrl")}
      >
        <Input
          id="s-redirect"
          type="url"
          inputMode="url"
          autoComplete="off"
          enterKeyHint="done"
          {...NO_AUTOFIX}
          value={d.redirect}
          onChange={(e) => set("redirect", e.target.value)}
          placeholder="https://example.com/thanks"
        />
      </Field>
      <ToggleRow
        id="s-pause"
        label="Pause form"
        description="Paused forms reject new submissions. Everything already received is kept."
        note={form.status === "blocked" ? "An administrator blocked this form. Contact support." : undefined}
        control={<Switch id="s-pause" checked={d.paused} onCheckedChange={(v) => set("paused", v)} disabled={form.status === "blocked"} aria-describedby="s-pause-desc" />}
      />
    </FormSection>
  );
}

/** Spam filter, honeypot and captcha share one Save: the server checks them together (the filter can only go off behind a captcha or domains). */
function SpamSection({ form }: { form: FormDetail }) {
  const me = useMe();
  const save = useSave(form, "Spam protection");
  const strictAllowed = me.data?.features.spam.strict ?? true;
  const initial = () => ({
    level: form.settings.spamLevel,
    honeypot: form.settings.honeypot,
    spamFilter: form.settings.spamFilter,
    provider: (form.settings.captchaProvider as CaptchaProvider) ?? "none",
    secret: "",
    clear: false,
    minScore: form.settings.recaptchaMinScore,
  });
  const [d, set] = useDraft(initial, [form]);
  const guarded = d.provider !== "none" || form.settings.allowedDomains.length > 0;
  const saved = form.settings.captchaSecretSet && !d.clear && d.provider === form.settings.captchaProvider;
  const dirty =
    d.honeypot !== form.settings.honeypot ||
    d.spamFilter !== form.settings.spamFilter ||
    d.provider !== form.settings.captchaProvider ||
    d.secret.trim() !== "" ||
    d.clear ||
    d.minScore !== form.settings.recaptchaMinScore ||
    d.level !== form.settings.spamLevel;
  const secretError = fieldError(save, "captchaSecret");
  return (
    <FormSection
      id="spam"
      title="Spam protection"
      description="Spam goes to the Spam tab for review and is never emailed."
      onSubmit={() => {
        const patch: SettingsPatch = { honeypot: d.honeypot, spamFilter: guarded ? d.spamFilter : true, captchaProvider: d.provider };
        if (d.secret.trim()) patch.captchaSecret = d.secret.trim();
        if (d.clear) patch.clearCaptchaSecret = true;
        if (d.provider === "recaptcha") patch.recaptchaMinScore = d.minScore;
        if (d.level !== form.settings.spamLevel) patch.spamLevel = d.level;
        save.mutate(patch);
      }}
      footer={
        <>
          {saved && (
            <Button type="button" variant="secondary" className="mr-auto" onClick={() => set("clear", true)}>
              Remove saved secret
            </Button>
          )}
          <SaveButton pending={save.isPending} dirty={dirty} />
        </>
      }
    >
      <ToggleRow
        id="s-spam"
        label="Block spam"
        description="Checks every submission for common spam patterns."
        note={!guarded ? "Add a captcha or allowed domains before you can turn this off." : (fieldError(save, "spamFilter") ?? undefined)}
        control={<Switch id="s-spam" checked={guarded ? d.spamFilter : true} onCheckedChange={(v) => set("spamFilter", v)} disabled={!guarded} aria-describedby="s-spam-desc" />}
      />
      <div className={HALF}>
        <div>
          <Label htmlFor="s-level">Spam filter level</Label>
          <Select value={d.level} onValueChange={(v) => set("level", v as SpamLevel)} disabled={!(guarded ? d.spamFilter : true)}>
            <SelectTrigger id="s-level" className="w-full" aria-describedby="s-level-hint">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SPAM_LEVEL) as SpamLevel[]).map((l) => (
                <SelectItem key={l} value={l} disabled={l === "strict" && !strictAllowed && d.level !== "strict"}>
                  {SPAM_LEVEL[l].name}
                  {l === "strict" && !strictAllowed && <ProTag className="ml-1" />}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p id="s-level-hint" className="mt-1.5 text-[12.5px] text-fog">
            {SPAM_LEVEL[d.level].text}
          </p>
          {fieldError(save, "spamLevel") && (
            <p role="alert" className="mt-1.5 text-[12.5px] font-[510] text-soft-red">
              {fieldError(save, "spamLevel")}
            </p>
          )}
        </div>
      </div>
      <ToggleRow
        id="s-honeypot"
        label="Honeypot"
        description="Silently drops submissions that fill the hidden botcheck field."
        control={<Switch id="s-honeypot" checked={d.honeypot} onCheckedChange={(v) => set("honeypot", v)} aria-describedby="s-honeypot-desc" />}
      />
      <div className={HALF}>
        <div>
          <Label htmlFor="s-captcha">Captcha</Label>
          <Select value={d.provider} onValueChange={(v) => set("provider", v as CaptchaProvider)}>
            <SelectTrigger id="s-captcha" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(CAPTCHA_LABEL) as CaptchaProvider[]).map((p) => (
                <SelectItem key={p} value={p}>
                  {CAPTCHA_LABEL[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1.5 text-[12.5px] text-fog">Add the provider&apos;s widget to your form. We check its token on every submission.</p>
        </div>
        {d.provider === "recaptcha" && (
          <div>
            <Label htmlFor="s-score">Minimum score</Label>
            <Select value={String(d.minScore)} onValueChange={(v) => set("minScore", Number(v))}>
              <SelectTrigger id="s-score" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SCORES.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n.toFixed(1)}
                    {n === 0.5 ? " (default)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-[12.5px] text-fog">Scores below this count as bots. Higher is stricter.</p>
          </div>
        )}
      </div>
      {d.provider !== "none" && (
        <Field
          id="s-secret"
          label="Secret key"
          error={secretError}
          hint={saved ? "A secret is saved (hidden). Type a new one to replace it." : "Required. It sits next to your site key in the provider's dashboard. Stored encrypted, never shown again."}
        >
          <Input
            id="s-secret"
            type="password"
            autoComplete="off"
            {...NO_AUTOFIX}
            value={d.secret}
            onChange={(e) => set("secret", e.target.value)}
            required={!saved}
            aria-invalid={secretError ? true : undefined}
            placeholder={saved ? "••••••••••" : "Paste secret key"}
          />
        </Field>
      )}
    </FormSection>
  );
}

function DomainsSection({ form }: { form: FormDetail }) {
  const save = useSave(form, "Allowed domains");
  const [d, set] = useDraft(() => ({ text: form.settings.allowedDomains.join(", "), serverSide: form.settings.allowServerSide }), [form]);
  const domains = useMemo(() => d.text.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean), [d.text]);
  const dirty = domains.join(",") !== form.settings.allowedDomains.join(",") || d.serverSide !== form.settings.allowServerSide;
  return (
    <FormSection
      id="domains"
      title="Allowed domains"
      description="Only accept submissions sent from these sites. Leave empty to accept any site."
      onSubmit={() => save.mutate({ allowedDomains: domains, allowServerSide: d.serverSide })}
      footer={<SaveButton pending={save.isPending} dirty={dirty} />}
    >
      <Field id="s-domains" label="Domains" hint="Comma-separated, e.g. example.com, shop.example.org. www. is included; use *.example.com for every subdomain. localhost always works." error={fieldError(save, "allowedDomains")}>
        <Input
          id="s-domains"
          inputMode="url"
          autoComplete="off"
          enterKeyHint="done"
          {...NO_AUTOFIX}
          value={d.text}
          onChange={(e) => set("text", e.target.value)}
          placeholder="example.com, shop.example.org"
        />
      </Field>
      <ToggleRow
        id="s-server"
        label="Allow server-side posts"
        description="Accept requests without a browser Origin header, e.g. from your own backend. Only used when domains are set."
        control={<Switch id="s-server" checked={d.serverSide} onCheckedChange={(v) => set("serverSide", v)} disabled={domains.length === 0} aria-describedby="s-server-desc" />}
      />
    </FormSection>
  );
}

function RetentionSection({ form }: { form: FormDetail }) {
  const me = useMe();
  const save = useSave(form, "Data retention");
  const saved = () => (form.settings.keepForever ? FOREVER : form.settings.retentionDays ? String(form.settings.retentionDays) : "");
  const [d, set] = useDraft(() => ({ days: saved() }), [form]);
  const planDefault = me.data?.plan.defaultRetentionDays;
  const foreverAllowed = me.data?.features.retention.forever ?? false;
  return (
    <FormSection
      id="retention"
      title="Data retention"
      description="Older submissions and their files are deleted automatically. Spam is always deleted sooner."
      onSubmit={() =>
        save.mutate(
          d.days === FOREVER
            ? { keepForever: true }
            : { keepForever: false, retentionDays: d.days ? Number(d.days) : null },
        )
      }
      footer={<SaveButton pending={save.isPending} dirty={d.days !== saved()} />}
    >
      <div className={HALF}>
        <div>
          <Label htmlFor="s-retention">Keep submissions for</Label>
          <Select value={d.days || "default"} onValueChange={(v) => set("days", v === "default" ? "" : v)}>
            <SelectTrigger id="s-retention" className="w-full" aria-describedby="s-retention-hint">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Plan default{planDefault ? ` (${RETENTION_LABEL[planDefault] ?? `${planDefault} days`})` : ""}</SelectItem>
              {/* The plan default is also the longest period the plan allows. */}
              {RETENTION_OPTIONS.filter((n) => !planDefault || n <= planDefault).map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {RETENTION_LABEL[n]}
                </SelectItem>
              ))}
              <SelectItem value={FOREVER} disabled={!foreverAllowed && d.days !== FOREVER}>
                Forever
                {!foreverAllowed && <ProTag className="ml-1" />}
              </SelectItem>
            </SelectContent>
          </Select>
          <p id="s-retention-hint" className="mt-1.5 text-[12.5px] text-fog">
            {foreverAllowed ? "Forever keeps everything until you delete it." : "Keeping submissions forever comes with paid plans."}
          </p>
          {(fieldError(save, "retentionDays") ?? fieldError(save, "keepForever")) && (
            <p role="alert" className="mt-1.5 text-[12.5px] font-[510] text-soft-red">
              {fieldError(save, "retentionDays") ?? fieldError(save, "keepForever")}
            </p>
          )}
        </div>
      </div>
    </FormSection>
  );
}

function DangerSection({ form }: { form: FormDetail }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const dup = useMutation({
    mutationFn: () => api.forms.duplicate(form.id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: qk.forms });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success("Form duplicated", { description: "The copy has its own access key." });
      navigate(`/forms/${res.form.id}/setup`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: () => api.forms.remove(form.id),
    onSuccess: () => {
      qc.removeQueries({ queryKey: qk.form(form.id) });
      qc.invalidateQueries({ queryKey: qk.forms });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success("Form deleted");
      navigate("/forms", { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <FormSection id="danger" title="Danger zone" description="Copy this form, or delete it for good." danger>
      <ul className="border-t border-white/[0.06]">
        <li className="flex flex-col gap-3 border-b border-white/[0.06] py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm/5 font-[510] text-mist">Duplicate form</p>
            <p className="text-[13px]/5 text-fog">Copies settings and recipients with a new access key. Submissions are not copied.</p>
          </div>
          <Button variant="secondary" className="shrink-0 self-end sm:self-auto" onClick={() => dup.mutate()} disabled={dup.isPending}>
            <Copy aria-hidden="true" /> <SwapLabel labels={["Duplicate", "Duplicating…"]} active={dup.isPending ? 1 : 0} />
          </Button>
        </li>
        <DeleteRow name={form.name} pending={del.isPending} onDelete={() => del.mutate()} />
      </ul>
    </FormSection>
  );
}

/** Delete without a dialog: the button opens an inline confirm in the card; typing the form name arms the red button. */
function DeleteRow({ name, pending, onDelete }: { name: string; pending: boolean; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const panelId = `${uid}-confirm`;
  const matches = typed.trim() === name.trim();
  const close = () => {
    setOpen(false);
    setTyped("");
    triggerRef.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Scroll the whole Danger zone card to the top so the index keeps it highlighted.
    const t = setTimeout(() => {
      const panel = document.getElementById(panelId);
      if (panel && panel.getBoundingClientRect().bottom > window.innerHeight) {
        document.getElementById("danger")?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
      }
    }, reduced ? 0 : 220);
    return () => clearTimeout(t);
  }, [open, panelId]);
  return (
    <li className="py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm/5 font-[510] text-mist">Delete form</p>
          <p className="text-[13px]/5 text-fog">The access key stops working at once and its submissions are removed.</p>
        </div>
        <Button
          ref={triggerRef}
          variant="outlineDanger"
          className="shrink-0 self-end sm:self-auto"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <Trash2 aria-hidden="true" /> Delete…
        </Button>
      </div>
      <Collapse open={open} id={panelId}>
        <form
          className="mt-4 space-y-4 rounded-[8px] border border-soft-red/[0.24] bg-soft-red/[0.04] p-4"
          aria-label="Confirm delete"
          onSubmit={(e) => {
            e.preventDefault();
            if (matches && !pending) onDelete();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              close();
            }
          }}
        >
          <p className="flex items-start gap-2 text-[13px]/5 text-soft-red">
            <TriangleAlert className="icon-line size-4 shrink-0" aria-hidden="true" />
            <span>
              This deletes <span className="font-[590] [overflow-wrap:anywhere]">{name}</span> and all its submissions. You can&apos;t undo it.
            </span>
          </p>
          <Field id={`${uid}-name`} label="Type the form name to confirm">
            <Input
              ref={inputRef}
              id={`${uid}-name`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              {...NO_AUTOFIX}
              enterKeyHint="done"
              placeholder={name}
            />
          </Field>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={!matches || pending}>
              <Trash2 aria-hidden="true" /> <SwapLabel labels={["Delete form", "Deleting…"]} active={pending ? 1 : 0} />
            </Button>
          </div>
        </form>
      </Collapse>
    </li>
  );
}
