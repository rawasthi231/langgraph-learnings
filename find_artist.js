// import { ChatOpenAI } from "@langchain/openai";
import { ChatGroq } from "@langchain/groq";
import { tool } from "@langchain/core/tools";
import * as z from "zod";
import dotenv from "dotenv";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const data = JSON.parse(
  readFileSync(join(__dirname, "./artists.json"), "utf-8")
);

import { SystemMessage } from "@langchain/core/messages";
import { MessagesZodMeta, StateGraph, START, END } from "@langchain/langgraph";
import { registry } from "@langchain/langgraph/zod";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";

dotenv.config();

const model = new ChatGroq({
  model: "llama-3.3-70b-versatile",
  temperature: 0,
  apiKey: process.env.GROQ_API_KEY,
});

// Define tools
const findArtists = tool(
  ({ genre, city, rating, performance_type, sub_genre }) => {
    console.log("findArtists called with:", {
      genre,
      city,
      rating,
      performance_type,
        sub_genre,
    });

    // Mock implementation: In a real scenario, this would query a database or external API
    const filteredData = data.filter((artist) => {
      // If a filter is specified, the artist must match it
      if (genre && !artist.genres.some(g => g.toLowerCase() === genre.toLowerCase())) return false;
      if( sub_genre && !artist.subGenres.some(sg => sg.toLowerCase() === sub_genre.toLowerCase())) return false;
      if (city && artist.city.toLowerCase() !== city.toLowerCase())
        return false;
      if (rating && artist.rating < rating) return false;

      if (
        performance_type &&
        !artist.performanceType
          .toLowerCase()
          .includes(performance_type.toLowerCase())
      )
        return false;

      return true;
    });

    return `Found ${filteredData.length} artists: ${JSON.stringify(
      filteredData
    )}`;
  },
  {
    name: "findArtists",
    description: "Find artists based on criteria",
    schema: z.object({
      genre: z.string().optional().describe("Genre of the artist"),
      sub_genre: z.string().optional().describe("Sub-genre of the artist like classical, modern, Hip-Hop, etc."),
      city: z.string().optional().describe("City of the artist"),
      rating: z.number().optional().describe("Minimum rating of the artist"),
      performance_type: z
        .string()
        .optional()
        .describe("Type of performance (e.g., live, virtual)"),
    }),
  }
);

// Augment the LLM with tools
const toolsByName = {
  [findArtists.name]: findArtists,
};
const tools = Object.values(toolsByName);
const modelWithTools = model.bindTools(tools);

const MessagesState = z.object({
  messages: z.array(z.custom()).register(registry, MessagesZodMeta),
  llmCalls: z.number().optional(),
});

async function llmCall(state) {
  return {
    messages: await modelWithTools.invoke([
      new SystemMessage(
        "You are a helpful assistant tasked with finding artists based on given criteria."
      ),
      ...state.messages,
    ]),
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
    const observation = await tool.invoke(toolCall);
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

  return { messages: result };
}

async function shouldContinue(state) {
  const lastMessage = state.messages.at(-1);
  if (lastMessage == null || !AIMessage.isInstance(lastMessage)) return END;

  // If the LLM makes a tool call, then perform an action
  if (lastMessage.tool_calls?.length) {
    return "toolNode";
  }

  // Otherwise, we stop (reply to the user)
  return END;
}

const agent = new StateGraph(MessagesState)
  .addNode("llmCall", llmCall)
  .addNode("toolNode", toolNode)
  .addEdge(START, "llmCall")
  .addConditionalEdges("llmCall", shouldContinue, ["toolNode", END])
  .addEdge("toolNode", "llmCall")
  .compile();

// Invoke

const result = await agent.invoke({
  messages: [new HumanMessage("Find Hip-Hop dance artists.")],
});

for (const message of result.messages) {
  console.log(`[${message.getType()}]: ${message.text}`);
}
