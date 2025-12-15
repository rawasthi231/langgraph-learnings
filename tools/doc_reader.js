// import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/huggingface_transformers";
// import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
// import { Document } from "@langchain/core/documents";
import { tool } from "@langchain/core/tools";
import * as z from "zod";
import { embedDocumentFile } from "../embed_file.js";

// ===================================
// RAG SETUP: Documents, Embeddings, and Retriever
// ===================================

const { chunks, embeddings } = await embedDocumentFile();

const vectorStore = await MemoryVectorStore.fromDocuments(chunks, embeddings);

// 3. Create a Retriever Tool
export const artistDataRetriever = tool(
  async ({ query }) => {
    // console.log("artistDataRetriever called with query:", query);
    const retrievedDocs = await vectorStore.similaritySearch(query, 3);

    // Format the retrieved documents for the LLM
    const context = retrievedDocs.map((doc) => doc.pageContent).join("\n---\n");

    return `Retrieved Context:\n${context}`;
  },
  {
    name: "artist_data_retriever",
    description:
      "A tool to search the internal knowledge base for specific data, policies, or information related to the 'Future of Music' initiative's funding and events. Use this for questions that are NOT about finding specific artists.",
    schema: z.object({
      query: z
        .string()
        .describe(
          "The user's question or topic to search for in the knowledge base."
        ),
    }),
  }
);
