export function DiffViewer({
  diff,
  filePath,
}: {
  diff: string | null | undefined;
  filePath?: string;
}) {
  if (!diff || !diff.trim()) {
    return (
      <div className="border-t border-line bg-bg-sunken px-4 py-3 font-mono text-xs text-muted">
        No unified patch payload stored for {filePath || 'this file change'}.
      </div>
    );
  }

  const lines = diff.split('\n');

  return (
    <div className="border-t border-line bg-bg-sunken overflow-x-auto">
      <div className="min-w-full font-mono text-[12px] leading-5">
        {lines.map((line, idx) => {
          const isHunk = line.startsWith('@@');
          const isAdd = line.startsWith('+') && !line.startsWith('+++');
          const isDel = line.startsWith('-') && !line.startsWith('---');
          const isMeta = line.startsWith('+++') || line.startsWith('---');

          let rowClass = 'text-ink hover:bg-bg-raised/60';
          let gutterChar = ' ';
          let gutterClass = 'text-faint';

          if (isHunk) {
            rowClass = 'bg-accent-bg text-accent-ink border-y border-line';
            gutterChar = '@';
            gutterClass = 'text-accent-ink';
          } else if (isAdd) {
            rowClass = 'bg-success-bg text-ink';
            gutterChar = '+';
            gutterClass = 'text-success';
          } else if (isDel) {
            rowClass = 'bg-danger-bg text-ink';
            gutterChar = '-';
            gutterClass = 'text-danger';
          } else if (isMeta) {
            rowClass = 'bg-bg-raised text-muted';
          }

          return (
            <div key={idx} className={`flex items-stretch ${rowClass}`}>
              <span className="w-10 shrink-0 select-none border-r border-line px-2 text-right text-[11px] text-faint tabular-nums">
                {idx + 1}
              </span>
              <span className={`w-6 shrink-0 select-none text-center font-semibold ${gutterClass}`}>
                {gutterChar}
              </span>
              <pre className="flex-1 whitespace-pre pr-4">{isAdd || isDel ? line.slice(1) : line}</pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}
