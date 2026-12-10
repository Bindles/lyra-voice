import { useEffect, useState, type ReactNode } from "react";

type CodeBlockProps = {
  title: string;
  code: string;
};

export function CodeBlock({ title, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="code">
      <div className="code__bar">
        <span className="code__title">{title}</span>
        <button
          type="button"
          className="code__copy"
          onClick={copy}
          aria-label={`Copy ${title} code`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

type SectionHeadProps = {
  eyebrow: string;
  title: string;
  lead?: ReactNode;
};

export function SectionHead({ eyebrow, title, lead }: SectionHeadProps) {
  return (
    <div className="section-head">
      <p className="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {lead ? <p className="section-head__lead">{lead}</p> : null}
    </div>
  );
}

type StarterCardProps = {
  mark: string;
  tone: "blue" | "cyan" | "white";
  title: string;
  description: string;
  path: string;
  command: string;
  href: string;
};

export function StarterCard({
  mark,
  tone,
  title,
  description,
  path,
  command,
  href,
}: StarterCardProps) {
  return (
    <article className="starter">
      <div className="starter__top">
        <span className="starter__mark" data-tone={tone} aria-hidden="true">
          {mark}
        </span>
        <span className="starter__path">{path}</span>
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      <code className="starter__command">{command}</code>
      <a
        className="starter__link"
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open the ${title} starter`}
      >
        Open the starter <span aria-hidden="true">↗</span>
      </a>
    </article>
  );
}
