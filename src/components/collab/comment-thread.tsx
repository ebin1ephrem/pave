import { useState, type FormEvent } from "react";
import { Notice } from "@/components/patterns/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/input";
import type { DimensionCode } from "../../../framework/schema";
import { type CheckpointType } from "@/founder/api";
import { cn } from "@/lib/utils";
import { addComment, type Comment } from "@/manager/collab";
import { useCheckpoints } from "@/lib/checkpoints";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The conversation between managers and founders about one dimension of one startup. */
export function CommentThread({
  enrollmentId,
  dimension,
  dimensionName,
  checkpointType,
  comments,
  canPost,
  onPosted,
  collapsed = false,
}: {
  enrollmentId: string;
  dimension: DimensionCode;
  dimensionName: string;
  checkpointType: CheckpointType | null;
  comments: Comment[];
  canPost: boolean;
  onPosted: () => void;
  collapsed?: boolean;
}) {
  const { label: cpLabel } = useCheckpoints();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `comment-${enrollmentId}-${dimension}`;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await addComment(enrollmentId, dimension, checkpointType, body);
      setBody("");
      onPosted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not post.");
    } finally {
      setBusy(false);
    }
  };

  const content = (
    <div className="grid gap-3">
      {comments.length ? (
        <ol className="grid gap-2.5" aria-label={`Comments on ${dimensionName}`}>
          {comments.map((c) => (
            <li key={c.id} className={cn("rounded-[8px] border px-3.5 py-2.5", c.author_role === "manager" ? "border-line bg-subtle" : "border-line bg-canvas")}>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
                <span className="font-medium text-ink">{c.author_name || "Someone"}</span>
                <Badge tone={c.author_role === "manager" ? "dark" : "neutral"}>{c.author_role === "manager" ? "Manager" : "Founder"}</Badge>
                {c.checkpoint_type ? <span>{cpLabel(c.checkpoint_type)}</span> : null}
                <time dateTime={c.created_at}>{when(c.created_at)}</time>
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed whitespace-pre-wrap">{c.body}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[13px] text-muted">No comments yet.</p>
      )}
      {canPost ? (
        <form onSubmit={onSubmit} className="grid gap-2">
          <Label htmlFor={id} className="sr-only">Add a comment on {dimensionName}</Label>
          <Textarea id={id} className="min-h-[64px] max-sm:resize-none" placeholder={`Comment on ${dimensionName}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div><Button size="sm" variant="secondary" type="submit" className="max-sm:min-h-11" disabled={busy || !body.trim()}>{busy ? "Posting…" : "Post comment"}</Button></div>
        </form>
      ) : null}
    </div>
  );

  if (!collapsed) {
    return (
      <div>
        <p className="eyebrow mb-2">Comments ({comments.length})</p>
        {content}
      </div>
    );
  }
  return (
    <details className="group" open={comments.length > 0 ? undefined : undefined}>
      <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">
        Comments ({comments.length})
      </summary>
      <div className="mt-3">{content}</div>
    </details>
  );
}
