import { Command } from 'commander';
import prompts from 'prompts';
import ora from 'ora';
import chalk from 'chalk';
import { execSync } from 'child_process';

import {
  isGitRepo,
  hasStagedChanges,
  getStagedDiff,
  getUnstagedDiff,
  getAllDiff,
  getStagedFiles,
  getUnstagedFiles,
  getUntrackedFiles,
  getCurrentBranch,
  stageAllAndGetDiff,
  commitWithMessage,
  truncateDiff,
} from './git.js';

import { generateCommitMessage } from './ai.js';
import { loadConfig, saveConfig, getProviderDefaults } from './config.js';
import {
  formatFileList,
  formatSuccess,
  formatError,
  formatWarning,
  formatCommitMessage,
} from './formatter.js';

export async function run(argv) {
  const program = new Command();

  program
    .name('smart-commit')
    .description('🤖 AI-powered Git commit message generator')
    .version('1.0.0');

  // Default command - generate commit message
  program
    .argument('[message]', 'optional commit message override')
    .option('-a, --all', 'stage all changes before generating')
    .option('-y, --yes', 'skip confirmation and commit directly')
    .option('-c, --copy', 'only copy message to clipboard, don\'t commit')
    .option('-r, --regenerate', 'regenerate the last commit message')
    .action(async (messageOverride, options) => {
      await handleGenerate(messageOverride, options);
    });

  // Config subcommand
  program
    .command('config')
    .description('Configure smart-commit settings')
    .option('-p, --provider <provider>', 'AI provider (openai, anthropic, ollama, gemini)')
    .option('-m, --model <model>', 'AI model name')
    .option('-k, --api-key <key>', 'API key')
    .option('-l, --language <lang>', 'Output language (e.g., english, indonesian, spanish)')
    .option('-s, --style <style>', 'Commit style (conventional, emoji, simple)')
    .option('--show', 'Show current configuration')
    .option('--auto-commit', 'Enable auto-commit after generating')
    .option('--no-auto-commit', 'Disable auto-commit')
    .action(async (options) => {
      await handleConfig(options);
    });

  await program.parseAsync(argv);
}

/**
 * Main generate flow
 */
async function handleGenerate(messageOverride, options) {
  // Check if we're in a git repo
  if (!isGitRepo()) {
    console.log(formatError('Not a git repository. Run `git init` first.'));
    process.exit(1);
  }

  // Handle --all flag: stage everything
  let diff;
  let files;

  if (options.all) {
    const spinner = ora('Staging all changes...').start();
    diff = stageAllAndGetDiff();
    files = getStagedFiles();
    spinner.succeed(`Staged ${files.length} file(s)`);
  } else if (hasStagedChanges()) {
    diff = getStagedDiff();
    files = getStagedFiles();
  } else {
    // No staged changes - offer to stage all
    const unstaged = getUnstagedFiles();
    const untracked = getUntrackedFiles();

    if (unstaged.length === 0 && untracked.length === 0) {
      console.log(formatWarning('Nothing to commit. Working tree clean.'));
      process.exit(0);
    }

    console.log(chalk.yellow('\n⚠  No staged changes found.\n'));
    if (unstaged.length) {
      console.log(chalk.bold('Unstaged changes:'));
      console.log(formatFileList(unstaged));
      console.log();
    }
    if (untracked.length) {
      console.log(chalk.bold('Untracked files:'));
      untracked.forEach(f => console.log(`  ${chalk.gray('[New]')} ${f}`));
      console.log();
    }

    const { shouldStage } = await prompts({
      type: 'confirm',
      name: 'shouldStage',
      message: 'Stage all changes and generate commit message?',
      initial: true,
    });

    if (!shouldStage) {
      console.log(chalk.gray('\nAborted. Stage files manually with `git add`.\n'));
      process.exit(0);
    }

    const spinner = ora('Staging all changes...').start();
    diff = stageAllAndGetDiff();
    files = getStagedFiles();
    spinner.succeed(`Staged ${files.length} file(s)`);
  }

  if (!diff || diff.trim().length === 0) {
    console.log(formatError('No diff found to analyze.'));
    process.exit(1);
  }

  // Show staged files
  const branch = getCurrentBranch();
  console.log(chalk.gray(`\n📂 Branch: ${chalk.white(branch)}`));
  console.log(chalk.bold('\nStaged files:'));
  console.log(formatFileList(files));
  console.log();

  // If override message provided, use it directly
  if (messageOverride) {
    await handleCommit(messageOverride, options);
    return;
  }

  // Load config and truncate diff
  const config = await loadConfig();
  const truncatedDiff = truncateDiff(diff, config.maxDiffLength);

  // Generate commit message
  const spinner = ora({
    text: `Generating commit message with ${config.provider}...`,
    spinner: 'dots',
  }).start();

  let commitMessage;
  try {
    commitMessage = await generateCommitMessage(truncatedDiff);
    spinner.succeed('Commit message generated!');
  } catch (err) {
    spinner.fail('Failed to generate commit message');
    console.log(formatError(err.message));
    process.exit(1);
  }

  // Show the result
  console.log();
  console.log(chalk.gray('┌' + '─'.repeat(Math.min(60, commitMessage.length + 4)) + '┐'));
  console.log(chalk.gray('│ ') + formatCommitMessage(commitMessage) + chalk.gray(' │'));
  console.log(chalk.gray('└' + '─'.repeat(Math.min(60, commitMessage.length + 4)) + '┘'));
  console.log();

  // Action menu
  const { action } = await prompts({
    type: 'select',
    name: 'action',
    message: 'What would you like to do?',
    choices: [
      { title: '✅ Commit with this message', value: 'commit' },
      { title: '📋 Copy to clipboard', value: 'copy' },
      { title: '✏️  Edit message', value: 'edit' },
      { title: '🔄 Regenerate', value: 'regenerate' },
      { title: '❌ Cancel', value: 'cancel' },
    ],
  });

  switch (action) {
    case 'commit':
      await handleCommit(commitMessage, options);
      break;

    case 'copy':
      copyToClipboard(commitMessage);
      console.log(chalk.green('\n📋 Copied to clipboard!\n'));
      break;

    case 'edit': {
      const { edited } = await prompts({
        type: 'text',
        name: 'edited',
        message: 'Edit commit message:',
        initial: commitMessage,
      });
      if (edited) {
        await handleCommit(edited, options);
      }
      break;
    }

    case 'regenerate': {
      const regenSpinner = ora('Regenerating...').start();
      try {
        const newMessage = await generateCommitMessage(truncatedDiff);
        regenSpinner.succeed('New message generated!');
        console.log();
        console.log(chalk.gray('│ ') + formatCommitMessage(newMessage));
        console.log();

        const { commitNow } = await prompts({
          type: 'confirm',
          name: 'commitNow',
          message: 'Commit with this message?',
          initial: true,
        });

        if (commitNow) {
          await handleCommit(newMessage, options);
        }
      } catch (err) {
        regenSpinner.fail('Failed to regenerate');
        console.log(formatError(err.message));
      }
      break;
    }

    case 'cancel':
    default:
      console.log(chalk.gray('\nAborted.\n'));
      break;
  }
}

/**
 * Handle committing with a message
 */
async function handleCommit(message, options) {
  try {
    const result = commitWithMessage(message);
    console.log(formatSuccess(message, true));
    console.log(chalk.gray(result));
  } catch (err) {
    console.log(formatError(`Commit failed: ${err.message}`));
  }
}

/**
 * Handle config subcommand
 */
async function handleConfig(options) {
  const config = await loadConfig();

  if (options.show) {
    console.log(chalk.bold('\n⚙️  Smart Commit Configuration\n'));
    console.log(`  Provider:    ${chalk.cyan(config.provider)}`);
    console.log(`  Model:       ${chalk.cyan(config.model)}`);
    console.log(`  API Key:     ${config.apiKey ? chalk.green('••••••••' + config.apiKey.slice(-4)) : chalk.red('Not set')}`);
    console.log(`  Base URL:    ${chalk.gray(config.apiBaseUrl || 'default')}`);
    console.log(`  Language:    ${chalk.cyan(config.language)}`);
    console.log(`  Style:       ${chalk.cyan(config.style)}`);
    console.log(`  Auto-commit: ${config.autoCommit ? chalk.green('Yes') : chalk.gray('No')}`);
    console.log(`  Temperature: ${chalk.cyan(config.temperature)}`);
    console.log();
    return;
  }

  let changed = false;

  if (options.provider) {
    config.provider = options.provider;
    const defaults = getProviderDefaults(options.provider);
    if (!options.model) config.model = defaults.model;
    if (!options.apiKey) config.apiBaseUrl = defaults.apiBaseUrl;
    changed = true;
    console.log(chalk.green(`✓ Provider set to ${options.provider}`));
  }

  if (options.model) {
    config.model = options.model;
    changed = true;
    console.log(chalk.green(`✓ Model set to ${options.model}`));
  }

  if (options.apiKey) {
    config.apiKey = options.apiKey;
    changed = true;
    console.log(chalk.green(`✓ API key updated`));
  }

  if (options.language) {
    config.language = options.language;
    changed = true;
    console.log(chalk.green(`✓ Language set to ${options.language}`));
  }

  if (options.style) {
    config.style = options.style;
    changed = true;
    console.log(chalk.green(`✓ Style set to ${options.style}`));
  }

  if (options.autoCommit !== undefined) {
    config.autoCommit = options.autoCommit;
    changed = true;
    console.log(chalk.green(`✓ Auto-commit ${options.autoCommit ? 'enabled' : 'disabled'}`));
  }

  if (changed) {
    await saveConfig(config);
    console.log(chalk.gray('\nConfig saved to ~/.smart-commit/config.json\n'));
  } else {
    // Interactive config
    console.log(chalk.bold('\n⚙️  Smart Commit Setup\n'));

    const answers = await prompts([
      {
        type: 'select',
        name: 'provider',
        message: 'AI Provider',
        choices: [
          { title: 'OpenAI (GPT-4o-mini, GPT-4o)', value: 'openai' },
          { title: 'Anthropic (Claude)', value: 'anthropic' },
          { title: 'Ollama (Local LLM - Free!)', value: 'ollama' },
          { title: 'Google Gemini', value: 'gemini' },
        ],
        initial: ['openai', 'anthropic', 'ollama', 'gemini'].indexOf(config.provider),
      },
      {
        type: 'text',
        name: 'apiKey',
        message: 'API Key (leave empty for Ollama)',
        initial: config.apiKey,
      },
      {
        type: 'select',
        name: 'style',
        message: 'Commit message style',
        choices: [
          { title: 'Conventional Commits (feat:, fix:, etc.)', value: 'conventional' },
          { title: 'Gitmoji (✨, 🐛, etc.)', value: 'emoji' },
          { title: 'Simple (Add, Fix, Update...)', value: 'simple' },
        ],
        initial: ['conventional', 'emoji', 'simple'].indexOf(config.style),
      },
      {
        type: 'text',
        name: 'language',
        message: 'Output language',
        initial: config.language,
      },
    ]);

    const newConfig = {
      ...config,
      ...answers,
    };

    // Apply provider defaults if provider changed
    if (answers.provider && answers.provider !== config.provider) {
      const defaults = getProviderDefaults(answers.provider);
      newConfig.model = defaults.model;
      newConfig.apiBaseUrl = defaults.apiBaseUrl;
    }

    await saveConfig(newConfig);
    console.log(chalk.green('\n✅ Configuration saved!\n'));
  }
}

/**
 * Copy text to clipboard (cross-platform)
 */
function copyToClipboard(text) {
  try {
    const platform = process.platform;
    if (platform === 'darwin') {
      execSync(`echo "${text.replace(/"/g, '\\"')}" | pbcopy`);
    } else if (platform === 'win32') {
      execSync(`echo ${text.replace(/[&|<>^]/g, '^$&')} | clip`);
    } else {
      execSync(`echo "${text.replace(/"/g, '\\"')}" | xclip -selection clipboard`);
    }
  } catch {
    // Clipboard not available, just print
    console.log(chalk.gray('(Could not copy to clipboard)'));
  }
}
