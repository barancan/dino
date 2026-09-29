"use client";

import { z } from "zod";
import { sourceRefSchema, type SourceRef } from "@/contracts/surface";
import type { ComponentSpec, RenderContext } from "@/contracts/component";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";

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
  z.object({ kind: z.literal("quote"), inline: z.array(inlineSchema).min(1) }),
]);
export type ProseBlock = z.infer<typeof blockSchema>;

export const proseProps = z.object({
  blocks: z.array(blockSchema).min(1),
  /** Rung-one answers cap at 64ch in the rail; data surfaces stay uncapped. */
  capWidth: z.enum(["rail", "none"]).optional(),
  tone: z.enum(["default", "muted"]).optional(),
  size: z.enum(["sm", "md", "lg"]).optional(),
  /** A stable id so `updateData` patches can target "which source is active"
   *  without the component needing to know the surface's data shape. */
  activeSourceId: z.string().optional(),
});
export type ProseProps = z.infer<typeof proseProps>;

export interface ProseComponentProps extends ProseProps {
  ctx?: RenderContext;
}

function InlineSpans({
  inline,
  activeSourceId,
  onCite,
}: {
  inline: ProseInline[];
  activeSourceId?: string;
  onCite: (source: SourceRef) => void;
}) {
  return (
    <>
      {inline.map((span, i) => {
        const body = span.strong ? <strong>{span.text}</strong> : span.text;
        if (!span.source) return <span key={i}>{body}</span>;
        const active = activeSourceId === span.source.recordId;
        return (
          <span key={i}>
            {body}
            <button
              type="button"
              className={cx(
                "ml-0.5 inline-flex h-[1.1em] w-[1.1em] items-center justify-center rounded-full align-super text-[0.6em] font-semibold",
                "border border-border text-content-secondary hover:bg-surface-secondary",
                active && "bg-content-primary text-background border-content-primary",
              )}
              aria-label={`Show source: ${span.source.label}`}
              onClick={() => onCite(span.source!)}
            >
              {"●"}
            </button>
          </span>
        );
      })}
    </>
  );
}

export function Prose({
  blocks,
  capWidth = "rail",
  tone = "default",
  size = "md",
  activeSourceId,
  ctx = noopRenderContext(),
}: ProseComponentProps) {
  const onCite = (source: SourceRef) => {
    ctx.reportInteraction("selecting");
    ctx.emit("citeSource", { sourceRef: source });
  };

  const sizeClass = { sm: "text-sm", md: "text-base", lg: "text-lg" }[size];

  return (
    <div
      className={cx(
        "text-body-ink",
        sizeClass,
        tone === "muted" && "text-content-secondary",
        capWidth === "rail" && "max-w-[64ch]",
      )}
    >
      {blocks.map((block, i) => {
        if (block.kind === "heading") {
          const Tag = (`h${block.level}` as const) as "h1" | "h2" | "h3";
          return (
            <Tag key={i} className={cx("font-semibold tracking-[-0.025em]", block.level === 1 ? "text-2xl" : block.level === 2 ? "text-xl" : "text-lg")}>
              {block.text}
            </Tag>
          );
        }
        if (block.kind === "paragraph") {
          return (
            <p key={i} className="mt-3 first:mt-0">
              <InlineSpans inline={block.inline} activeSourceId={activeSourceId} onCite={onCite} />
            </p>
          );
        }
        if (block.kind === "quote") {
          return (
            <blockquote key={i} className="mt-3 border-l-2 border-border pl-3 text-content-secondary first:mt-0">
              <InlineSpans inline={block.inline} activeSourceId={activeSourceId} onCite={onCite} />
            </blockquote>
          );
        }
        const ListTag = block.ordered ? "ol" : "ul";
        return (
          <ListTag key={i} className={cx("mt-3 pl-5 first:mt-0", block.ordered ? "list-decimal" : "list-disc")}>
            {block.items.map((item, j) => (
              <li key={j}>
                <InlineSpans inline={item} activeSourceId={activeSourceId} onCite={onCite} />
              </li>
            ))}
          </ListTag>
        );
      })}
    </div>
  );
}

export const proseSpec: ComponentSpec = {
  type: "Prose",
  tier: 1,
  description:
    "Rung-one prose answer: structured heading/paragraph/list/quote blocks with " +
    "inline strong emphasis and per-span source citations. Use for a direct text " +
    "answer to a question — no table, no chart, no record collection. Choose over " +
    "RecordList when the answer is a sentence or two, not a set of things; choose " +
    "over EvidencePanel when there is one coherent answer rather than multiple " +
    "excerpts to weigh side by side. Every mode can render Prose as its rung-one " +
    "fallback when confidence for a richer component is low.",
  modes: ["LOCATE", "MONITOR", "INVESTIGATE", "COMPARE", "SYNTHESIZE", "DRAFT"],
  propsSchema: proseProps,
  manipulations: [
    {
      action: "citeSource",
      payloadSchema: z.object({ sourceRef: sourceRefSchema }),
      describe: (payload) => {
        const { sourceRef } = payload as { sourceRef: SourceRef };
        return `Show the source for “${sourceRef.label}”`;
      },
      fastPath: (payload) => {
        const { sourceRef } = payload as { sourceRef: SourceRef };
        return [{ op: "updateData", path: "/ui/activeSourceId", value: sourceRef.recordId }];
      },
    },
  ],
  render: (props, ctx) => <Prose {...proseProps.parse(props)} ctx={ctx} />,
};
