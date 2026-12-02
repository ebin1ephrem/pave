import { useEffect, useRef, useState } from "react";
import { Notice } from "@/components/patterns/notice";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hint } from "@/components/ui/input";
import { logoPreview, removeLogo, uploadLogo } from "@/reports/api";

/** Lets a tenant administrator set the logo printed on the cover of their profiles. */
export function LogoCard({ tenantId }: { tenantId: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    logoPreview(tenantId).then(setPreview).catch(() => setPreview(null));
  }, [tenantId]);

  const act = async (work: () => Promise<void>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      setPreview(await logoPreview(tenantId));
      setMessage({ tone: "ok", text: ok });
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "That did not work." });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-medium tracking-[-0.02em]">Report logo</h2>
      <p className="mt-1 text-[13.5px] text-muted">Printed on the cover of your Venture Progression Profiles and cohort summaries, next to the PAVE mark.</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="flex h-16 w-44 items-center justify-center rounded-[8px] border border-line bg-subtle p-2">
          {preview ? <img src={preview} alt="Current report logo" className="max-h-full max-w-full object-contain" /> : <span className="text-[12.5px] text-muted">No logo</span>}
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <input
              ref={input}
              id="logo-file"
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void act(() => uploadLogo(tenantId, file).then(() => undefined), "Logo saved. New reports will use it.");
              }}
            />
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? "Saving…" : preview ? "Replace logo" : "Upload logo"}
            </Button>
            {preview ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => removeLogo(tenantId), "Logo removed.")}>
                Remove
              </Button>
            ) : null}
          </div>
          <Hint>PNG or JPEG, up to 1 MB. A wide logo on a transparent or white background prints best.</Hint>
        </div>
      </div>
      {message ? <div className="mt-3"><Notice tone={message.tone}>{message.text}</Notice></div> : null}
    </Card>
  );
}
