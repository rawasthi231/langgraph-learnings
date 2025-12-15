import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/huggingface_transformers";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

// --- Configuration ---
const EMBEDDING_MODEL_NAME = "Xenova/all-MiniLM-L6-v2";
const INPUT_FILE_NAME = "source_document.txt";

// Helper for ES Modules to correctly resolve paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const filePath = join(__dirname, INPUT_FILE_NAME);

// const ragDocument = `
// The "Future of Music" initiative outlines new funding priorities for 2025.
// Grants for the 'Rising Stars' program will now prioritize artists specializing in
// Ambient and Neo-Classical genres, which have seen a 40% growth in streaming
// engagement. The maximum grant amount has been increased to $50,000.
// Additionally, the board decided to host a major showcase event in Austin, TX,
// in October 2025. All funding applications must be submitted by July 31st, 2025.
// `;

// const docs = [new Document({ pageContent: ragDocument })];

// // 1. Initialize the Text Splitter
// const textSplitter = new RecursiveCharacterTextSplitter({
//   chunkSize: 500,
//   chunkOverlap: 50,
// });

// const splitDocs = await textSplitter.splitDocuments(docs);

// // 2. Initialize Embeddings and Vector Store
// const embeddings = new HuggingFaceTransformersEmbeddings({
//   model: "Xenova/all-MiniLM-L6-v2",
// });


/**
 * Reads a file, splits its content, and generates embeddings for the chunks.
 * @param {string} path The path to the document file.
 * @returns {Promise<{chunks: Document[], embeddings: number[][]}>} An object containing the text chunks and their corresponding embeddings.
 */
export async function embedDocumentFile(path = filePath) {
  console.log(`1. Reading document from: ${path}`);

  // 1. Read the file content
  const rawText = readFileSync(path, "utf-8");
    console.log("Document read successfully.", rawText);

  // Instantiate the Text Splitter
  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500,
    chunkOverlap: 50,
  });

  // 2. Create and Split LangChain Documents
  const originalDoc = new Document({
    pageContent: rawText,
    metadata: { source: path, length: rawText.length }, // Optional metadata
  });

  console.log('originalDoc ', originalDoc);
  

  const splitDocs = await textSplitter.splitDocuments([originalDoc]);
  console.log(`2. Document split into ${splitDocs.length} chunks.`);

  // 3. Initialize the Hugging Face Embeddings model
  const embeddings = new HuggingFaceTransformersEmbeddings({
    model: EMBEDDING_MODEL_NAME,
  });

  console.log(`3. Generating embeddings using ${EMBEDDING_MODEL_NAME}...`);

  // 4. Generate embeddings
  const contents = splitDocs.map((doc) => doc.pageContent);
  const embeddingVectors = await embeddings.embedDocuments(contents);

  console.log("4. Embedding generation complete.");

  return {
    chunks: splitDocs,
    embeddings: embeddingVectors,
  };
}

// --- Example Usage ---

(async () => {
  // Create a placeholder file for demonstration if it doesn't exist
  try {
    readFileSync(filePath);
  } catch {
    console.warn(`\n[WARNING] Creating a dummy file: ${INPUT_FILE_NAME}`);
    const fs = (await import("fs")).default;
    fs.writeFileSync(
      filePath,
      `The history of transformer models begins with the paper "Attention Is All You Need" in 2017.
This introduced the core concept of self-attention, replacing recurrent and convolutional layers,
which had been the standard in sequence modeling for years. This breakthrough led to the development
of models like BERT and GPT, fundamentally changing the landscape of AI. The architecture allows
for parallel processing of input sequences, drastically speeding up training times compared to
RNNs and LSTMs.
The Hugging Face Transformers library standardized the use of these models, making them accessible
to everyone. The library includes pre-trained checkpoints for numerous tasks across NLP, vision,
and audio. The local model used here, all-MiniLM-L6-v2, is optimized for speed and efficiency
while maintaining high performance in semantic similarity tasks.
`
    );
  }

  try {
    const { chunks, embeddings } = await embedDocumentFile(filePath);

    console.log("\n--- Results Summary ---");
    console.log(
      `First Chunk Content Preview: "${chunks[0].pageContent.substring(
        0,
        150
      )}..."`
    );
    console.log(`Embedding Vector (Dimensions): ${embeddings[0].length}`);
    console.log(
      `First 5 values of the first embedding: [${embeddings[0]
        .slice(0, 5)
        .map((v) => v.toFixed(4))
        .join(", ")}, ...]`
    );
  } catch (error) {
    console.error("\n[ERROR] Failed to run embedding pipeline:", error.message);
    console.error(
      "Please ensure the file path is correct and dependencies are installed."
    );
  }
})();
