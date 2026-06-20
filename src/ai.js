import { loadConfig } from './config.js';

/**
 * Generate a commit message using the configured AI provider
 */
export async function generateCommitMessage(diff, options = {}) {
  const config = await loadConfig();
  const prompt = buildPrompt(diff, config, options);

  switch (config.provider) {
    case 'openai':
      return callOpenAI(prompt, config);
    case 'anthropic':
      return callAnthropic(prompt, config);
    case 'ollama':
      return callOllama(prompt, config);
    case 'gemini':
      return callGemini(prompt, config);
    default:
      throw new Error(`Unknown provider: ${config.provider}`);
  }
}

/**
 * Build the prompt for commit message generation
 */
function buildPrompt(diff, config, options = {}) {
  const styleInstructions = {
    conventional: `Follow Conventional Commits format strictly:
- Use types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert
- Format: <type>(<scope>): <description>
- Keep description under 72 characters, imperative mood, no period at end
- Add body only if the change is complex and needs explanation`,

    emoji: `Use Gitmoji style:
- Start with appropriate emoji: ✨ feat, 🐛 fix, 📝 docs, 💄 style, ♻️ refactor, ⚡️ perf, ✅ test, 📦 build, etc.
- Format: <emoji> <type>: <description>
- Keep description under 72 characters`,

    simple: `Write a clear, concise commit message:
- Start with a verb in imperative mood (Add, Fix, Update, Remove)
- Keep the first line under 72 characters
- Add body only if necessary for context`,
  };

  const languageInstruction = config.language !== 'english'
    ? `\nWrite the commit message in ${config.language}.`
    : '';

  return `You are an expert at writing Git commit messages. Analyze the following git diff and generate a perfect commit message.${languageInstruction}

Style: ${config.style}
${styleInstructions[config.style] || styleInstructions.conventional}

Rules:
- Return ONLY the commit message, no explanations or markdown formatting
- If the diff shows changes across multiple unrelated areas, focus on the primary change
- If files are renamed or moved, mention that
- Be specific about what changed, not vague

Git diff:
\`\`\`
${diff}
\`\`\`

Commit message:`;
}

/**
 * Call OpenAI API
 */
async function callOpenAI(prompt, config) {
  const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OpenAI API key not set. Run: sc config --api-key YOUR_KEY');
  }

  const baseUrl = config.apiBaseUrl || 'https://api.openai.com';

  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: 'You are a helpful assistant that writes Git commit messages.' },
        { role: 'user', content: prompt },
      ],
      temperature: config.temperature,
      max_tokens: 256,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${error}`);
  }

  const data = await response.json();
  return data.choices[0].message.content.trim().replace(/^["']|["']$/g, '');
}

/**
 * Call Anthropic API
 */
async function callAnthropic(prompt, config) {
  const apiKey = config.apiKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('Anthropic API key not set. Run: sc config --api-key YOUR_KEY');
  }

  const baseUrl = config.apiBaseUrl || 'https://api.anthropic.com';

  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 256,
      messages: [
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Anthropic API error (${response.status}): ${error}`);
  }

  const data = await response.json();
  return data.content[0].text.trim().replace(/^["']|["']$/g, '');
}

/**
 * Call Ollama (local LLM)
 */
async function callOllama(prompt, config) {
  const baseUrl = config.apiBaseUrl || 'http://localhost:11434';

  const response = await fetch(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      prompt,
      stream: false,
      options: {
        temperature: config.temperature,
      },
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Ollama API error (${response.status}): ${error}`);
  }

  const data = await response.json();
  return data.response.trim().replace(/^["']|["']$/g, '');
}

/**
 * Call Google Gemini API
 */
async function callGemini(prompt, config) {
  const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Gemini API key not set. Run: sc config --api-key YOUR_KEY');
  }

  const baseUrl = config.apiBaseUrl || 'https://generativelanguage.googleapis.com';

  const response = await fetch(
    `${baseUrl}/v1beta/models/${config.model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: config.temperature,
          maxOutputTokens: 256,
        },
      }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${error}`);
  }

  const data = await response.json();
  return data.candidates[0].content.parts[0].text.trim().replace(/^["']|["']$/g, '');
}
