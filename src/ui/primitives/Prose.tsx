"use client";

import type { ComponentSpec, RenderContext } from "@/contracts/component";
import type { SourceRef } from "@/contracts/surface";
import { cx } from "../lib/cx";
import { noopRenderContext } from "../lib/renderContext";
import { proseMeta, proseProps, type ProseInline, type ProseProps } from "./Prose.meta";

export { proseProps, proseMeta, type ProseInline, type ProseBlock, type ProseProps } from "./Prose.meta";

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
  ...proseMeta,
  render: (props, ctx) => <Prose {...proseProps.parse(props)} ctx={ctx} />,
};
