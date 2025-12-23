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

import { findArtists } from "./tools/search_artists.js";
import { artistDataRetriever } from "./tools/doc_reader.js";

dotenv.config();

const model = new ChatGroq({
  model: "llama-3.3-70b-versatile",
  temperature: 0,
  apiKey: process.env.GROQ_API_KEY,
});

const tools = [findArtists, artistDataRetriever];
const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));

const modelWithTools = model.bindTools(tools);

const MessagesState = z.object({
  messages: z.array(z.any()),
  llmCalls: z.number().optional(),
});

async function llmCall(state) {
  const aiMessage = await modelWithTools.invoke([
    new SystemMessage(
      "You are an extremely helpful, concise, and direct assistant. " +
        "You have access to two tools: `findArtists` and `artist_data_retriever`. " +
        "**Rule 1: Tool Use:** Only call a tool if the user's last message requires it. Do not call a tool multiple times in a row for the same request. " +
        "**Rule 2: Stopping Condition:** If the previous message was a `ToolMessage` (containing tool output), your NEXT action **MUST** be to generate the final answer for the user based on that output. **Do not call a tool again** until a new user prompt is received."
    ),
    ...state.messages,
  ]);

  return {
    messages: [...state.messages, aiMessage],
    llmCalls: (state.llmCalls ?? 0) + 1,
  };
}

async function toolNode(state) {
  const lastMessage = state.messages.at(-1);

  if (lastMessage == null || !AIMessage.isInstance(lastMessage)) {
    return { messages: [] };
  }

  const result = [];
  for (const toolCall of lastMessage.tool_calls ?? []) {
    const tool = toolsByName[toolCall.name];

    // Pass only the arguments object (toolCall.args)
    const observation = await tool.invoke(toolCall.args);

    const content =
      typeof observation === "string"
        ? observation
        : JSON.stringify(observation);

    result.push(
      new ToolMessage({
        content: content,
        tool_call_id: toolCall.id,
      })
    );
  }

  return { messages: [...state.messages, ...result] };
}

async function shouldContinue(state) {
  const lastMessage = state.messages.at(-1);

  // 🛑 If the tool already responded, END the graph
  if (lastMessage instanceof ToolMessage) {
    return END;
  }

  // If the LLM wants to call a tool, do it
  if (lastMessage instanceof AIMessage && lastMessage.tool_calls?.length) {
    return "toolNode";
  }

  if ((state.llmCalls ?? 0) > 4) {
    return END;
  }

  return END;
}

const agent = new StateGraph(MessagesState)
  .addNode("llmCall", llmCall)
  .addNode("toolNode", toolNode)
  .addEdge(START, "llmCall")
  .addConditionalEdges("llmCall", shouldContinue, ["toolNode", END])
  .addEdge("toolNode", "llmCall")
  .compile();

// Example Usage:
(async () => {
//   console.log("--- Query 1: Find Artist (Uses original tool) ---");
//   const result1 = await agent.invoke({
//     messages: [new HumanMessage("Find artists in Jaipur")],
//   });
//   console.log("\nAgent Final Response 1:");
//   console.log(result1.messages.at(-1).content);

  console.log("\n--- Query 2: RAG Question (Uses new vector search tool) ---");
  const result2 = await agent.invoke({
    messages: [
      new HumanMessage(
        "What's the maximum amount for a Rising Stars grant and which genres are prioritized?"
      ),
    ],
  });
  console.log("\nAgent Final Response 2:");
  console.log(result2.messages.at(-1).content);
})();
