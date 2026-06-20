import chalk from 'chalk';

/**
 * Format the generated commit message for display
 */
export function formatCommitMessage(message) {
  const lines = message.split('\n');
  const title = lines[0];
  const body = lines.slice(1).join('\n').trim();

  // Color-code conventional commit types
  const coloredTitle = colorizeCommitTitle(title);

  if (body) {
    return `${coloredTitle}\n${chalk.gray(body)}`;
  }

  return coloredTitle;
}

/**
 * Colorize commit title based on type
 */
function colorizeCommitTitle(title) {
  const typeColors = {
    feat: chalk.green,
    fix: chalk.red,
    docs: chalk.blue,
    style: chalk.magenta,
    refactor: chalk.yellow,
    perf: chalk.cyan,
    test: chalk.white,
    build: chalk.hex('#FFA500'),
    ci: chalk.hex('#FFA500'),
    chore: chalk.gray,
    revert: chalk.red.bold,
  };

  // Match conventional commit format
  const conventionalMatch = title.match(/^(\w+)(\([^)]+\))?(!)?:\s*(.+)$/);
  if (conventionalMatch) {
    const [, type, scope, breaking, desc] = conventionalMatch;
    const color = typeColors[type] || chalk.white;
    const scopeStr = scope ? chalk.gray(scope) : '';
    const breakStr = breaking ? chalk.red.bold('!') : '';
    return `${color(type)}${scopeStr}${breakStr}: ${desc}`;
  }

  // Match gitmoji format
  const gitmojiMatch = title.match(/^(.+?)\s+(\w+):\s*(.+)$/);
  if (gitmojiMatch) {
    const [, emoji, type, desc] = gitmojiMatch;
    return `${emoji} ${chalk.bold(type)}: ${desc}`;
  }

  return chalk.white(title);
}

/**
 * Format staged files list for display
 */
export function formatFileList(files) {
  if (!files.length) return chalk.gray('  (no files)');

  const statusColors = {
    Added: chalk.green,
    Modified: chalk.yellow,
    Deleted: chalk.red,
    Renamed: chalk.blue,
    Copied: chalk.cyan,
  };

  return files.map(f => {
    const color = statusColors[f.statusLabel] || chalk.white;
    const badge = color(`[${f.statusLabel}]`);
    return `  ${badge} ${f.file}`;
  }).join('\n');
}

/**
 * Print a nice box around the commit message
 */
export function formatMessageBox(message) {
  const lines = message.split('\n');
  const maxLen = Math.max(...lines.map(l => stripAnsi(l).length), 30);
  const width = Math.min(maxLen + 4, 80);

  const top = chalk.gray('┌' + '─'.repeat(width) + '┐');
  const bottom = chalk.gray('└' + '─'.repeat(width) + '┘');

  const formattedLines = lines.map(line => {
    const plainLen = stripAnsi(line).length;
    const padding = ' '.repeat(Math.max(0, width - plainLen - 2));
    return chalk.gray('│') + ' ' + line + padding + chalk.gray('│');
  });

  return `${top}\n${formattedLines.join('\n')}\n${bottom}`;
}

/**
 * Strip ANSI codes from string
 */
function stripAnsi(str) {
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
}

/**
 * Format a success summary
 */
export function formatSuccess(message, committed = false) {
  const icon = committed ? '✅' : '📋';
  const action = committed ? 'Committed!' : 'Copied to clipboard!';

  return [
    '',
    `${icon}  ${chalk.green.bold(action)}`,
    '',
    formatMessageBox(formatCommitMessage(message)),
    '',
  ].join('\n');
}

/**
 * Format an error message
 */
export function formatError(message) {
  return `\n${chalk.red.bold('❌ Error:')} ${message}\n`;
}

/**
 * Format a warning
 */
export function formatWarning(message) {
  return `${chalk.yellow.bold('⚠')}  ${message}`;
}
