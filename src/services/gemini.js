import { GoogleGenerativeAI } from '@google/generative-ai';
import { CSV_TOOL_DECLARATIONS } from './csvTools';
import { YOUTUBE_TOOL_DECLARATIONS } from './youtubeChatTools';

const genAI = new GoogleGenerativeAI(process.env.REACT_APP_GEMINI_API_KEY || '');

const MODEL = 'gemini-3-flash-preview';

const SEARCH_TOOL = { googleSearch: {} };
const CODE_EXEC_TOOL = { codeExecution: {} };

export const CODE_KEYWORDS = /\b(plot|chart|graph|analyz|statistic|regression|correlat|histogram|visualiz|calculat|compute|run code|write code|execute|pandas|numpy|matplotlib|csv|data)\b/i;

let cachedPrompt = null;

async function loadSystemPrompt() {
  if (cachedPrompt) return cachedPrompt;
  try {
    const res = await fetch('/prompt_chat.txt');
    cachedPrompt = res.ok ? (await res.text()).trim() : '';
  } catch {
    cachedPrompt = '';
  }
  return cachedPrompt;
}

function buildSystemInstructionWithUser(systemInstruction, userContext) {
  const nameParts = [userContext?.firstName, userContext?.lastName].filter(Boolean);
  const nameLine = nameParts.length
    ? `The user you are talking to is ${nameParts.join(' ')}. Address them by name in your first message in this conversation.\n\n`
    : '';
  return nameLine + systemInstruction;
}

// Yields:
//   { type: 'text', text }           — streaming text chunks
//   { type: 'fullResponse', parts }  — when code was executed; replaces streamed text
//   { type: 'grounding', data }      — Google Search metadata
//
// fullResponse parts: { type: 'text'|'code'|'result'|'image', ... }
//
// useCodeExecution: pass true to use codeExecution tool (CSV/analysis),
//                   false (default) to use googleSearch tool.
// Note: Gemini does not support both tools simultaneously.
export const streamChat = async function* (history, newMessage, imageParts = [], useCodeExecution = false, userContext = null) {
  let systemInstruction = await loadSystemPrompt();
  if (userContext) systemInstruction = buildSystemInstructionWithUser(systemInstruction, userContext);
  const tools = useCodeExecution ? [CODE_EXEC_TOOL] : [SEARCH_TOOL];
  const model = genAI.getGenerativeModel({
    model: MODEL,
    tools,
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        {
          role: 'user',
          parts: [{ text: `Follow these instructions in every response:\n\n${systemInstruction}` }],
        },
        { role: 'model', parts: [{ text: "Got it! I'll follow those instructions." }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });

  const parts = [
    { text: newMessage },
    ...imageParts.map((img) => ({
      inlineData: { mimeType: img.mimeType || 'image/png', data: img.data },
    })),
  ].filter((p) => p.text !== undefined || p.inlineData !== undefined);

  const result = await chat.sendMessageStream(parts);

  // Stream text chunks for live display
  for await (const chunk of result.stream) {
    const chunkParts = chunk.candidates?.[0]?.content?.parts || [];
    for (const part of chunkParts) {
      if (part.text) yield { type: 'text', text: part.text };
    }
  }

  // After stream: inspect all response parts
  const response = await result.response;
  const allParts = response.candidates?.[0]?.content?.parts || [];

  const hasCodeExecution = allParts.some(
    (p) =>
      p.executableCode ||
      p.codeExecutionResult ||
      (p.inlineData && p.inlineData.mimeType?.startsWith('image/'))
  );

  if (hasCodeExecution) {
    // Build ordered structured parts to replace the streamed text
    const structuredParts = allParts
      .map((p) => {
        if (p.text) return { type: 'text', text: p.text };
        if (p.executableCode)
          return {
            type: 'code',
            language: p.executableCode.language || 'PYTHON',
            code: p.executableCode.code,
          };
        if (p.codeExecutionResult)
          return {
            type: 'result',
            outcome: p.codeExecutionResult.outcome,
            output: p.codeExecutionResult.output,
          };
        if (p.inlineData)
          return { type: 'image', mimeType: p.inlineData.mimeType, data: p.inlineData.data };
        return null;
      })
      .filter(Boolean);

    yield { type: 'fullResponse', parts: structuredParts };
  }

  // Grounding metadata (search sources)
  const grounding = response.candidates?.[0]?.groundingMetadata;
  if (grounding) {
    console.log('[Search grounding]', grounding);
    yield { type: 'grounding', data: grounding };
  }
};

// ── Function-calling chat: CSV + YouTube tools, optional user context ────────
// allToolDeclarations: CSV + YouTube (generateImage, plot_metric_vs_time, play_video, compute_stats_json)
// executeFn(toolName, args) → plain JS object (or { _chartType, ... } for UI)
// Returns { text, charts, toolCalls }.

const ALL_CHAT_TOOL_DECLARATIONS = [...CSV_TOOL_DECLARATIONS, ...YOUTUBE_TOOL_DECLARATIONS];

export const chatWithCsvTools = async (history, newMessage, csvHeaders, executeFn) => {
  return chatWithTools(history, newMessage, { csvHeaders, executeFn });
};

export const chatWithTools = async (history, newMessage, options = {}) => {
  const {
    csvHeaders,
    channelVideos,
    userContext,
    executeFn,
    onChartsUpdate,
    onToolCallsUpdate,
  } = options;

  let systemInstruction = await loadSystemPrompt();
  if (userContext) systemInstruction = buildSystemInstructionWithUser(systemInstruction, userContext);

  const model = genAI.getGenerativeModel({
    model: MODEL,
    tools: [{ functionDeclarations: ALL_CHAT_TOOL_DECLARATIONS }],
  });

  const baseHistory = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content || '' }],
  }));

  const chatHistory = systemInstruction
    ? [
        {
          role: 'user',
          parts: [{ text: `Follow these instructions in every response:\n\n${systemInstruction}` }],
        },
        { role: 'model', parts: [{ text: "Got it! I'll follow those instructions." }] },
        ...baseHistory,
      ]
    : baseHistory;

  const chat = model.startChat({ history: chatHistory });

  let contextPrefix = '';
  if (csvHeaders?.length) contextPrefix += `[CSV columns: ${csvHeaders.join(', ')}]\n\n`;
  if (channelVideos?.length) {
    contextPrefix += `[YouTube channel JSON loaded: ${channelVideos.length} videos. Fields: title, description, duration, publishedAt, viewCount, likeCount, commentCount, videoUrl, thumbnailUrl, videoId.]\n\n`;
  }
  const msgWithContext = contextPrefix + newMessage;

  let response = (await chat.sendMessage(msgWithContext)).response;

  const charts = [];
  const toolCalls = [];

  for (let round = 0; round < 8; round++) {
    const parts = response.candidates?.[0]?.content?.parts || [];
    const funcCall = parts.find((p) => p.functionCall);
    if (!funcCall) break;

    const { name, args } = funcCall.functionCall;
    console.log('[Chat Tool]', name, args);
    const toolResult = await Promise.resolve(executeFn(name, args));
    console.log('[Chat Tool result]', toolResult);

    toolCalls.push({ name, args, result: toolResult });
    if (typeof onToolCallsUpdate === 'function') onToolCallsUpdate([...toolCalls]);

    if (toolResult?._chartType) {
      charts.push(toolResult);
      if (typeof onChartsUpdate === 'function') onChartsUpdate([...charts]);
    }

    response = (
      await chat.sendMessage([
        { functionResponse: { name, response: { result: toolResult } } },
      ])
    ).response;
  }

  return { text: response.text(), charts, toolCalls };
};
