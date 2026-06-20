import { execSync } from 'child_process';

/**
 * Run a git command and return output. Throws if not in a git repo.
 */
function git(cmd) {
  return execSync(`git ${cmd}`, {
    encoding: 'utf-8',
    maxBuffer: 10 * 1024 * 1024, // 10MB
  }).trim();
}

/**
 * Check if current directory is a git repository
 */
export function isGitRepo() {
  try {
    git('rev-parse --is-inside-work-tree');
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if there are staged changes
 */
export function hasStagedChanges() {
  try {
    const result = git('diff --cached --name-only');
    return result.length > 0;
  } catch {
    return false;
  }
}

/**
 * Get the staged diff (what will be committed)
 */
export function getStagedDiff() {
  return git('diff --cached');
}

/**
 * Get unstaged diff (working directory changes)
 */
export function getUnstagedDiff() {
  return git('diff');
}

/**
 * Get all diff (staged + unstaged)
 */
export function getAllDiff() {
  // First check if there are any commits yet
  try {
    git('log --oneline -1');
    return git('diff HEAD');
  } catch {
    // No commits yet, diff against empty tree
    return git('diff --cached');
  }
}

/**
 * Get list of staged files with their status
 */
export function getStagedFiles() {
  try {
    const output = git('diff --cached --name-status');
    if (!output) return [];

    return output.split('\n').map(line => {
      const [status, ...fileParts] = line.split('\t');
      const file = fileParts.join('\t');
      return {
        status: status.trim(),
        statusLabel: getStatusLabel(status.trim()),
        file,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Get list of unstaged changed files
 */
export function getUnstagedFiles() {
  try {
    const output = git('diff --name-status');
    if (!output) return [];

    return output.split('\n').map(line => {
      const [status, ...fileParts] = line.split('\t');
      const file = fileParts.join('\t');
      return {
        status: status.trim(),
        statusLabel: getStatusLabel(status.trim()),
        file,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Get untracked files
 */
export function getUntrackedFiles() {
  try {
    const output = git('ls-files --others --exclude-standard');
    if (!output) return [];
    return output.split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Get current branch name
 */
export function getCurrentBranch() {
  try {
    return git('branch --show-current');
  } catch {
    return 'unknown';
  }
}

/**
 * Stage all changes and return diff
 */
export function stageAllAndGetDiff() {
  git('add -A');
  return getStagedDiff();
}

/**
 * Commit with a message
 */
export function commitWithMessage(message) {
  // Escape double quotes in message
  const escaped = message.replace(/"/g, '\\"');
  return git(`commit -m "${escaped}"`);
}

/**
 * Truncate diff to max length, preserving file boundaries
 */
export function truncateDiff(diff, maxLength) {
  if (diff.length <= maxLength) return diff;

  const files = diff.split(/^diff --git /m);
  let result = '';

  for (const file of files) {
    if (result.length + file.length > maxLength) {
      result += '\n... [diff truncated for brevity] ...\n';
      break;
    }
    result += (result ? 'diff --git ' : '') + file;
  }

  return result;
}

function getStatusLabel(status) {
  const labels = {
    A: 'Added',
    M: 'Modified',
    D: 'Deleted',
    R: 'Renamed',
    C: 'Copied',
    T: 'Type changed',
    U: 'Unmerged',
  };
  return labels[status.charAt(0)] || status;
}
