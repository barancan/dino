"use client";

import { z } from "zod";
import { sourceRefSchema, type RenderContext, type SourceRef } from "@dino/core";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";

/**
 * Starter primitive, moved (component + schema) from
 * `feature/poc-implementation`'s `src/ui/primitives/Prose.tsx`. See
 * `RecordList.tsx`'s doc comment for why this ships as component + schema
 * only, no `ComponentMeta` — the developer wraps it with their own intents.
 */
const inlineSchema = z.object({
  text: z.string(),
  strong: z.boolean().optional(),
  /** A span grounded in evidence gets an inline citation marker. */
  source: sourceRefSchema.optional(),
});
export type ProseInline = z.infer<typeof inlineSchema>;

const blockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("heading"), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), text: z.string() }),
  z.object({ kind: z.literal("paragraph"), inline: z.array(inlineSchema).min(1) }),
  z.object({ kind: z.literal("list"), ordered: z.boolean().optional(), items: z.array(z.array(inlineSchema).min(1)) }),
]);
export type ProseBlock = z.infer<typeof blockSchema>;

export const proseProps = z.object({
  blocks: z.array(blockSchema).min(1),
  tone: z.enum(["default", "muted"]).optional(),
});
export type ProseProps = z.infer<typeof proseProps>;

export interface ProseComponentProps extends ProseProps {
  ctx?: RenderContext;
}

function InlineSpans({ inline, onCite }: { inline: ProseInline[]; onCite: (source: SourceRef) => void }) {
  return (
    <>
      {inline.map((span, i) => {
        const body = span.strong ? <strong>{span.text}</strong> : span.text;
        if (!span.source) return <span key={i}>{body}</span>;
        return (
          <span key={i}>
            {body}
            <button type="button" className="dino-prose-cite" aria-label={`Show source: ${span.source.label}`} onClick={() => onCite(span.source!)}>
              {"●"}
            </button>
          </span>
        );
      })}
    </>
  );
}

export function Prose({ blocks, tone = "default", ctx = noopRenderContext() }: ProseComponentProps) {
  const onCite = (source: SourceRef) => {
    ctx.reportInteraction("selecting");
    ctx.emit("citeSource", { sourceRef: source });
  };

  return (
    <div className={cx("dino-prose", tone === "muted" && "dino-prose-muted")}>
      {blocks.map((block, i) => {
        if (block.kind === "heading") {
          const Tag = (`h${block.level}` as const) as "h1" | "h2" | "h3";
          return <Tag key={i}>{block.text}</Tag>;
        }
        if (block.kind === "paragraph") {
          return (
            <p key={i}>
              <InlineSpans inline={block.inline} onCite={onCite} />
            </p>
          );
        }
        const ListTag = block.ordered ? "ol" : "ul";
        return (
          <ListTag key={i}>
            {block.items.map((item, j) => (
              <li key={j}>
                <InlineSpans inline={item} onCite={onCite} />
              </li>
            ))}
          </ListTag>
        );
      })}
    </div>
  );
}
