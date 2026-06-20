import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const CONFIG_DIR = join(homedir(), '.smart-commit');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');

const DEFAULT_CONFIG = {
  provider: 'openai',          // 'openai' | 'ollama' | 'anthropic' | 'gemini'
  model: 'gpt-4o-mini',
  apiKey: '',
  apiBaseUrl: '',              // custom endpoint (for ollama, local LLM, etc)
  language: 'english',         // output language
  style: 'conventional',       // 'conventional' | 'emoji' | 'simple'
  maxDiffLength: 8000,         // max chars of diff to send to AI
  autoCommit: false,           // auto commit after generating message
  temperature: 0.3,
};

export async function loadConfig() {
  try {
    if (!existsSync(CONFIG_FILE)) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = await readFile(CONFIG_FILE, 'utf-8');
    const saved = JSON.parse(raw);
    return { ...DEFAULT_CONFIG, ...saved };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(config) {
  if (!existsSync(CONFIG_DIR)) {
    await mkdir(CONFIG_DIR, { recursive: true });
  }
  await writeFile(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
}

export function getProviderDefaults(provider) {
  switch (provider) {
    case 'ollama':
      return {
        apiBaseUrl: 'http://localhost:11434',
        model: 'llama3.2',
      };
    case 'anthropic':
      return {
        apiBaseUrl: 'https://api.anthropic.com',
        model: 'claude-3-5-sonnet-20241022',
      };
    case 'gemini':
      return {
        apiBaseUrl: 'https://generativelanguage.googleapis.com',
        model: 'gemini-2.0-flash',
      };
    case 'openai':
    default:
      return {
        apiBaseUrl: 'https://api.openai.com',
        model: 'gpt-4o-mini',
      };
  }
}

export { DEFAULT_CONFIG };
