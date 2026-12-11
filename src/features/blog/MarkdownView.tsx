// Pinta el árbol del intérprete de Markdown (src/engines/markdown.ts) con elementos de React. No usa HTML crudo de ninguna
// forma, ni dangerouslySetInnerHTML. Cada texto entra como hijo de React, que lo escapa. Los enlaces salen con rel
// noopener noreferrer y se abren en otra pestaña
import { Fragment, useMemo } from 'react';
import { parseMarkdown, type BlockNode, type InlineNode } from '@/engines/markdown';
import { cn } from '@/ui/cn';

function Inline({ nodes }: { nodes: readonly InlineNode[] }) {
  return (
    <>
      {nodes.map((node, index) => {
        switch (node.type) {
          case 'text':
            return <Fragment key={index}>{node.value}</Fragment>;
          case 'strong':
            return (
              <strong key={index}>
                <Inline nodes={node.children} />
              </strong>
            );
          case 'em':
            return (
              <em key={index}>
                <Inline nodes={node.children} />
              </em>
            );
          case 'code':
            return (
              <code key={index} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">
                {node.value}
              </code>
            );
          case 'link':
            return (
              <a
                key={index}
                href={node.href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2"
              >
                <Inline nodes={node.children} />
              </a>
            );
        }
      })}
    </>
  );
}

const HEADING_CLASS = 'm-0 mt-4 font-display font-extrabold text-heading';

function Block({ block }: { block: BlockNode }) {
  switch (block.type) {
    case 'heading': {
      const Tag = `h${String(block.level)}` as 'h2' | 'h3' | 'h4';
      return (
        <Tag className={cn(HEADING_CLASS, block.level === 2 ? 'text-2xl' : 'text-xl')}>
          <Inline nodes={block.children} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p className="m-0">
          <Inline nodes={block.children} />
        </p>
      );
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag
          className={cn(
            'm-0 flex flex-col gap-1.5 pl-6',
            block.ordered ? 'list-decimal' : 'list-disc',
          )}
        >
          {block.items.map((item, index) => (
            <li key={index}>
              <Inline nodes={item} />
            </li>
          ))}
        </Tag>
      );
    }
    case 'quote':
      return (
        <blockquote className="m-0 flex flex-col gap-2 border-l-4 border-line-strong pl-4 text-fg-muted">
          {block.paragraphs.map((paragraph, index) => (
            <p key={index} className="m-0">
              <Inline nodes={paragraph} />
            </p>
          ))}
        </blockquote>
      );
    case 'rule':
      return <hr className="my-2 border-line" />;
  }
}

/** El texto de una entrada. label es el nombre de la región para el lector de pantalla */
export function MarkdownView({
  source,
  label,
  className,
}: {
  source: string;
  label?: string;
  className?: string;
}) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  return (
    <div
      role={label ? 'region' : undefined}
      aria-label={label}
      className={cn(
        'flex min-w-0 max-w-prose flex-col gap-4 text-base leading-relaxed text-fg',
        className,
      )}
    >
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}
