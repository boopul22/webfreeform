import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, api, errorMessage, type IntegrationsData } from "../../lib/api";
import { qk } from "../../lib/queries";
import { SwapLabel } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Field } from "../ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

const NO_AUTOFIX = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;

/**
 * Connect a Telegram chat. "Open Telegram": a one-time deep link; the bot links whichever chat sends it, and this
 * dialog watches the list until the new chat shows up. "Chat id or channel": the bot posts a 6-digit code to that
 * chat, and the owner types it here (so nobody can point our bot at a chat they can't read).
 */
export function TelegramDialog({
  formId,
  open,
  onOpenChange,
  verifyChat,
}: {
  formId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Open straight on the code step for a chat that is waiting for its code. */
  verifyChat?: string | null;
}) {
  const qc = useQueryClient();
  const id = useId();
  const [tab, setTab] = useState<"link" | "code">("link");
  const [chat, setChat] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const startCount = useRef(0);

  const link = useMutation({ mutationFn: () => api.integrations.telegramLink(formId) });
  const send = useMutation({
    mutationFn: () => api.integrations.create(formId, { type: "telegram", chat: chat.trim() }),
    onSuccess: () => {
      setCodeSent(true);
      void qc.invalidateQueries({ queryKey: qk.integrations(formId) });
    },
  });
  const verify = useMutation({
    mutationFn: () => api.integrations.telegramVerify(formId, chat.trim(), code.trim()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.integrations(formId) });
      toast.success("Telegram connected");
      onOpenChange(false);
    },
  });

  // Reset on open.
  useEffect(() => {
    if (!open) return;
    const pending = verifyChat ?? null;
    setTab(pending ? "code" : "link");
    setChat(pending ?? "");
    setCode("");
    setCodeSent(!!pending);
    link.reset();
    send.reset();
    verify.reset();
    const data = qc.getQueryData<{ ok: true } & IntegrationsData>(qk.integrations(formId));
    startCount.current = data?.integrations.filter((i) => i.type === "telegram" && i.enabled).length ?? 0;
    if (!pending) link.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // While the deep link is open, poll the list; close when a new chat is linked.
  useEffect(() => {
    if (!open || tab !== "link" || !link.data) return;
    const t = window.setInterval(async () => {
      const res = await api.integrations.list(formId).catch(() => null);
      if (!res) return;
      qc.setQueryData(qk.integrations(formId), res);
      const n = res.integrations.filter((i) => i.type === "telegram" && i.enabled).length;
      if (n > startCount.current) {
        toast.success("Telegram connected");
        onOpenChange(false);
      }
    }, 3000);
    return () => window.clearInterval(t);
  }, [open, tab, link.data, formId, qc, onOpenChange]);

  const groupLink = link.data?.deepLink.replace("?start=", "?startgroup=");
  const fieldErr = (m: { error: unknown }, f: string) => (m.error instanceof ApiError && m.error.field === f ? m.error.message : null);
  const chatError = fieldErr(send, "chat") ?? fieldErr(verify, "chat");
  const codeError = fieldErr(verify, "code");
  const other = [send, verify].map((m) => (m.error && !(m.error instanceof ApiError && m.error.field) ? errorMessage(m.error) : null)).find(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect Telegram</DialogTitle>
          <DialogDescription>New submissions will be posted to the chat you connect.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(v) => setTab(v as "link" | "code")}>
          <TabsList aria-label="How to connect">
            <TabsTrigger value="link">Open Telegram</TabsTrigger>
            <TabsTrigger value="code">Chat id or channel</TabsTrigger>
          </TabsList>

          <TabsContent value="link" className="mt-4 space-y-4">
            <p className="text-sm/5 text-fog">
              Open the link and press Start. For a group, use the group link and pick the group. The link works once and expires in 15
              minutes.
            </p>
            {link.isError ? (
              <p role="alert" className="flex items-start gap-2 text-[13px]/5 text-soft-red">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {errorMessage(link.error)}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {link.data && groupLink ? (
                  <>
                    <Button asChild>
                      <a href={link.data.deepLink} target="_blank" rel="noopener noreferrer">
                        Open Telegram <ExternalLink aria-hidden="true" />
                      </a>
                    </Button>
                    <Button asChild variant="secondary">
                      <a href={groupLink} target="_blank" rel="noopener noreferrer">
                        Add to a group <ExternalLink aria-hidden="true" />
                      </a>
                    </Button>
                  </>
                ) : (
                  <Button disabled>Preparing link…</Button>
                )}
              </div>
            )}
            {link.data && (
              <p className="flex items-center gap-2 text-[13px]/5 text-fog" role="status" aria-live="polite">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Waiting for Telegram…
              </p>
            )}
          </TabsContent>

          <TabsContent value="code" className="mt-4">
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (codeSent && code.trim()) verify.mutate();
                else if (chat.trim()) send.mutate();
              }}
            >
              <p className="text-sm/5 text-fog">
                Add the bot to the chat first. For a channel, make it an admin that can post. We send a 6-digit code there to check it is
                yours.
              </p>
              <Field id={`${id}-chat`} label="Chat id or @channel" hint="A number such as -1001234567890, or a public @channelname." error={chatError}>
                <div className="flex gap-2">
                  <Input
                    id={`${id}-chat`}
                    value={chat}
                    maxLength={40}
                    placeholder="@yourchannel"
                    aria-invalid={chatError ? true : undefined}
                    aria-describedby={chatError ? `${id}-chat-error` : `${id}-chat-hint`}
                    onChange={(e) => {
                      setChat(e.target.value);
                      setCodeSent(false);
                    }}
                    {...NO_AUTOFIX}
                  />
                  <Button type={codeSent ? "button" : "submit"} variant="secondary" disabled={!chat.trim() || send.isPending} onClick={codeSent ? () => send.mutate() : undefined}>
                    <SwapLabel labels={[codeSent ? "Send again" : "Send code", "Sending…"]} active={send.isPending ? 1 : 0} />
                  </Button>
                </div>
              </Field>
              {codeSent && (
                <Field id={`${id}-code`} label="Code from the bot" error={codeError}>
                  <Input
                    id={`${id}-code`}
                    value={code}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    placeholder="123456"
                    autoFocus
                    aria-invalid={codeError ? true : undefined}
                    aria-describedby={codeError ? `${id}-code-error` : undefined}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  />
                </Field>
              )}
              {other && (
                <p role="alert" className="flex items-start gap-2 text-[13px]/5 text-soft-red">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {other}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!codeSent || code.length !== 6 || verify.isPending}>
                  <SwapLabel labels={["Connect", "Connecting…"]} active={verify.isPending ? 1 : 0} />
                </Button>
              </DialogFooter>
            </form>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
