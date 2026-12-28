import type { LlmCategoryOption } from './llm.provider.interface';

export interface TranslationPromptInput {
  originalText: string;
  title?: string;
  maxSummaryChars?: number;
  categories?: LlmCategoryOption[];
  tagTopics?: string[];
}

export interface TranslationReply {
  translatedTitle?: string;
  translatedText?: string;
  summary?: string;
  categorySlug?: string;
  tags?: string[];
}

// Limites do texto enviado e do texto traduzido
export const MAX_INPUT_CHARS = 2000;
export const MAX_TEXT_CHARS = 1200;

// Prompt da tradução/resumo das notícias. Usado por todos os provedores
// (OpenRouter/Gemini e o script manual com o Claude), para que o conteúdo
// publicado siga o mesmo formato. Mudar este texto muda o que é publicado
// automaticamente: combine antes (AGENTS.md > Boundaries).
export function buildTranslationPrompt(input: TranslationPromptInput): {
  systemPrompt: string;
  userMessage: string;
} {
  const maxChars = input.maxSummaryChars ?? 600;

  const categoryPrompt = input.categories?.length
    ? `\n4. Classify the article into exactly ONE of the following categories (return its "slug" value verbatim):\n${input.categories
        .map((c) => `- name: "${c.name}" | slug: "${c.slug}"`)
        .join('\n')}\nOnly use one of these slugs.`
    : '';

  const tagPrompt = input.tagTopics?.length
    ? `\n5. Choose 3 to 5 tags for the article from the following list (return them exactly as written, no new ones):\n${input.tagTopics.map((t) => `- "${t}"`).join('\n')}`
    : '';

  const systemPrompt = `You are a professional translator and summarizer for a Brazilian Portuguese news site.
Tasks:
1. Translate the given title to Brazilian Portuguese (pt-BR).
2. Translate the following text to Brazilian Portuguese (pt-BR), keeping the translated text under ${MAX_TEXT_CHARS} characters.
3. Create a concise summary of the translated text, limited to ${maxChars} characters.${categoryPrompt}${tagPrompt}

Respond ONLY with valid JSON in this exact format:
{
  "translatedTitle": "the translated title here",
  "translatedText": "the full translated text here",
  "summary": "the concise summary here",
  "categorySlug": "the chosen category slug (omit if not provided)",
  "tags": ["tag1", "tag2", "tag3"]
}

Do not include any other text, markdown, or explanation outside the JSON.`;

  const userMessage = input.title
    ? `Title:\n${input.title}\n\nText:\n${input.originalText.slice(0, MAX_INPUT_CHARS)}`
    : input.originalText.slice(0, MAX_INPUT_CHARS);

  return { systemPrompt, userMessage };
}

// Normaliza a resposta do modelo para o formato que o ScrapService espera
export function normalizeTranslationReply(
  reply: TranslationReply,
  input: Pick<TranslationPromptInput, 'title' | 'originalText'>,
): {
  translatedTitle: string;
  translatedText: string;
  summary: string;
  categorySlug?: string;
  tags?: string[];
} {
  return {
    translatedTitle: reply.translatedTitle ?? input.title ?? '',
    translatedText: reply.translatedText ?? input.originalText,
    summary: reply.summary ?? '',
    categorySlug: reply.categorySlug,
    tags: Array.isArray(reply.tags) ? reply.tags : [],
  };
}
