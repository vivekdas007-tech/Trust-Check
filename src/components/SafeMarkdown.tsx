import React from 'react';

interface SafeMarkdownProps {
  content: string;
}

export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({ content }) => {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockLines: string[] = [];
  let inList = false;
  let listItems: string[] = [];

  const flushList = () => {
    if (inList && listItems.length > 0) {
      elements.push(
        <ul
          key={`ul-${elements.length}`}
          className="my-4 space-y-2 list-disc pl-6 text-[#A3A3A3] text-[16px] marker:text-[#C6F10E]"
        >
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      inList = false;
      listItems = [];
    }
  };

  const renderInline = (text: string): React.ReactNode => {
    const parts: React.ReactNode[] = [];
    const regex = /(\[.*?\]\(.*?\)|\*\*.*?\*\*|`.*?`|\*.*?\*)/g;
    const tokens = text.split(regex);

    tokens.forEach((token, idx) => {
      if (token.startsWith('[') && token.includes('](') && token.endsWith(')')) {
        const match = token.match(/\[(.*?)\]\((.*?)\)/);
        if (match) {
          parts.push(
            <a
              key={idx}
              href={match[2]}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#C6F10E] hover:underline font-medium"
            >
              {match[1]}
            </a>
          );
          return;
        }
      }
      if (token.startsWith('**') && token.endsWith('**')) {
        parts.push(
          <strong key={idx} className="font-semibold text-[#F5F5F5]">
            {token.slice(2, -2)}
          </strong>
        );
      } else if (token.startsWith('`') && token.endsWith('`')) {
        parts.push(
          <code
            key={idx}
            className="px-2 py-0.5 bg-[#0A0A0A] rounded-md text-[#F5F5F5] font-mono text-[14px]"
          >
            {token.slice(1, -1)}
          </code>
        );
      } else if (token.startsWith('*') && token.endsWith('*')) {
        parts.push(
          <em key={idx} className="italic text-[#A3A3A3]">
            {token.slice(1, -1)}
          </em>
        );
      } else if (token) {
        parts.push(token);
      }
    });

    return parts.length === 1 ? parts[0] : <>{parts}</>;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('```')) {
      if (inCodeBlock) {
        elements.push(
          <pre
            key={`code-${i}`}
            className="p-4 my-4 bg-[#0A0A0A] text-[#F5F5F5] rounded-xl text-[14px] font-mono overflow-x-auto"
          >
            <code>{codeBlockLines.join('\n')}</code>
          </pre>
        );
        inCodeBlock = false;
        codeBlockLines = [];
      } else {
        flushList();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      continue;
    }

    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      inList = true;
      listItems.push(line.trim().replace(/^[-*]\s+/, ''));
      continue;
    }

    if (/^\d+\.\s+/.test(line.trim())) {
      inList = true;
      listItems.push(line.trim().replace(/^\d+\.\s+/, ''));
      continue;
    }

    flushList();

    if (!line.trim()) {
      continue;
    }

    if (line.startsWith('### ')) {
      elements.push(
        <h3
          key={`h3-${i}`}
          className="font-display text-[20px] font-bold text-[#F5F5F5] mt-7 mb-2.5 tracking-[-0.03em]"
        >
          {renderInline(line.slice(4))}
        </h3>
      );
    } else if (line.startsWith('## ')) {
      elements.push(
        <h2
          key={`h2-${i}`}
          className="font-display text-[24px] font-bold text-[#F5F5F5] mt-8 mb-3.5 pb-2 border-b border-[rgba(255,255,255,0.08)] tracking-[-0.03em]"
        >
          {renderInline(line.slice(3))}
        </h2>
      );
    } else if (line.startsWith('# ')) {
      elements.push(
        <h1
          key={`h1-${i}`}
          className="font-display text-[28px] font-bold text-[#F5F5F5] mt-9 mb-4 tracking-[-0.04em]"
        >
          {renderInline(line.slice(2))}
        </h1>
      );
    } else if (line.startsWith('> ')) {
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="pl-4 my-4 border-l-2 border-[#C6F10E] bg-[#0A0A0A] py-2 pr-3 rounded-r-lg text-[#A3A3A3] italic text-[16px]"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
    } else {
      elements.push(
        <p key={`p-${i}`} className="my-3.5 text-[16px] text-[#A3A3A3] leading-relaxed">
          {renderInline(line)}
        </p>
      );
    }
  }

  flushList();

  return <div className="prose-content">{elements}</div>;
};
