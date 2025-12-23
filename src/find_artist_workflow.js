import { ChatGroq } from "@langchain/groq";
import * as z from "zod";
import dotenv from "dotenv";
import {
  SystemMessage,
  AIMessage,
  HumanMessage,
  ToolMessage,
} from "@langchain/core/messages";
import { StateGraph, START, END } from "@langchain/langgraph";
import process from "process";

import { findArtists } from "./tools/search_artists.js";

dotenv.config();

export const SYSTEM_PROMPT =
  "You are an extremely helpful, concise, and direct assistant. " +
  "You have access to one tool: `findArtists`. " +
  "**Rule 1: Tool Use:** Only call a tool if the user's last message requires it. Do not call a tool multiple times in a row for the same request. " +
  "**Rule 2: Stopping Condition:** If the previous message was a `ToolMessage` (containing tool output), your NEXT action **MUST** be to generate the final answer for the user based on that output. **Do not call a tool again** until a new user prompt is received.";

const model = new ChatGroq({
  model: "llama-3.3-70b-versatile",
  temperature: 0,
  apiKey: process.env.GROQ_API_KEY,
});

const tools = [findArtists];
const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));

const modelWithTools = model.bindTools(tools);

const MessagesState = z.object({
  messages: z.array(z.any()),
  llmCalls: z.number().optional(),
});

const MAX_HISTORY_MESSAGES = 12;

const roleToMessageFactory = {
  user: (content) => new HumanMessage(content),
  bot: (content) => new AIMessage(content),
  assistant: (content) => new AIMessage(content),
  system: (content) => new SystemMessage(content),
};

const formatMessageContent = (content) => {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }
        if (typeof part?.text === "string") {
          return part.text;
        }
        return JSON.stringify(part);
      })
      .join("\n");
  }

  if (content && typeof content === "object" && "text" in content) {
    return content.text;
  }

  return String(content ?? "");
};

const safeParseJSON = (payload) => {
  if (typeof payload !== "string") {
    return payload;
  }

  try {
    return JSON.parse(payload);
  } catch (error) {
    return payload;
  }
};

const normalizeHistory = (history = []) =>
  history
    .filter(
      (entry) =>
        entry?.content &&
        typeof entry.content === "string" &&
        entry.content.trim().length > 0
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((entry) => {
      const role = entry.role?.toLowerCase() ?? "user";
      const factory = roleToMessageFactory[role] ?? roleToMessageFactory.user;
      return factory(entry.content);
    });

async function llmCall(state) {
  const aiMessage = await modelWithTools.invoke([
    new SystemMessage(SYSTEM_PROMPT),
    ...state.messages,
  ]);

  return {
    messages: [...state.messages, aiMessage],
    llmCalls: (state.llmCalls ?? 0) + 1,
  };
}

async function toolNode(state) {
  const lastMessage = state.messages.at(-1);
  console.log('lastMessage', lastMessage);
  if (lastMessage == null || !AIMessage.isInstance(lastMessage)) {
    return { messages: [] };
  }

  const result = [];
  for (const toolCall of lastMessage.tool_calls ?? []) {
    const tool = toolsByName[toolCall.name];

    const observation = await tool.invoke(toolCall.args);

    const content =
      typeof observation === "string"
        ? observation
        : JSON.stringify(observation);

    result.push(
      new ToolMessage({
        content,
        tool_call_id: toolCall.id,
      })
    );
  }

  return { messages: [...state.messages, ...result] };
}

async function shouldContinue(state) {
  const lastMessage = state.messages.at(-1);
  console.log('shouldContinue lastMessage', lastMessage);

  if (lastMessage instanceof ToolMessage) {
    return "llmCall";
  }

  if (lastMessage instanceof AIMessage && lastMessage.tool_calls?.length) {
    return "toolNode";
  }

  if ((state.llmCalls ?? 0) > 4) {
    return END;
  }

  return END;
}

const compiledAgent = new StateGraph(MessagesState)
  .addNode("llmCall", llmCall)
  .addNode("toolNode", toolNode)
  .addEdge(START, "llmCall")
  .addConditionalEdges("llmCall", shouldContinue, ["toolNode", "llmCall", END])
  .addEdge("toolNode", "llmCall")
  .compile();

const extractFinalAiMessage = (messages = []) => {
  if (!messages.length) {
    return null;
  }

  const reversed = [...messages].reverse();
  return reversed.find((message) => message instanceof AIMessage) ?? null;
};

const extractToolResponses = (messages = []) =>
  messages
    .filter((message) => message instanceof ToolMessage)
    .map((message) => safeParseJSON(message.content));

export const artistAgent = compiledAgent;

export const buildAgentHistory = (history = []) => {
  const normalizedHistory = normalizeHistory(history);
  if (!normalizedHistory.length) {
    throw new Error("Agent history requires at least one user message.");
  }

  return normalizedHistory;
};

export async function runFindArtistAgent({ history = [] }) {
  const agentHistory = buildAgentHistory(history);
  const state = await artistAgent.invoke({
    messages: agentHistory,
  });

  const finalAiMessage = extractFinalAiMessage(state.messages);
  const responseText = formatMessageContent(
    finalAiMessage?.content ?? state.messages.at(-1)?.content ?? ""
  );

  return {
    responseText,
    toolResponses: extractToolResponses(state.messages),
    llmCalls: state.llmCalls ?? 0,
  };
}
