import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/huggingface_transformers";

// --- Configuration ---
// The model used here is "Xenova/all-MiniLM-L6-v2", which is a fast, small, and highly effective
// sentence embedding model commonly used for RAG. It runs locally via the
// '@huggingface/transformers' dependency.
const EMBEDDING_MODEL_NAME = "Xenova/all-MiniLM-L6-v2";

/**
 * Splits raw text into chunks and generates embeddings for each chunk.
 * @param {string} rawText The raw text content of the document.
 * @returns {Promise<{chunks: Document[], embeddings: number[][]}>} An object containing the text chunks and their corresponding embeddings.
 */
async function processDocumentAndEmbed(rawText) {
  console.log("1. Initializing Text Splitter...");

  // Instantiate the Text Splitter
  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500, // Max size of each chunk
    chunkOverlap: 50, // Overlap to maintain context between chunks
  });

  // 2. Convert raw text to a single LangChain Document
  const originalDoc = new Document({ pageContent: rawText });

  // 3. Split the document into smaller chunks
  const splitDocs = await textSplitter.splitDocuments([originalDoc]);
  console.log(`2. Document split into ${splitDocs.length} chunks.`);

  // 4. Initialize the Hugging Face Embeddings model
  const embeddings = new HuggingFaceTransformersEmbeddings({
    model: EMBEDDING_MODEL_NAME,
  });

  console.log(`3. Generating embeddings using ${EMBEDDING_MODEL_NAME}...`);

  // 5. Generate embeddings for all document chunks
  // We extract the pageContent from each Document object for embedding
  const contents = splitDocs.map((doc) => doc.pageContent);
  const embeddingVectors = await embeddings.embedDocuments(contents);

  console.log("4. Embedding generation complete.");

  return {
    chunks: splitDocs,
    embeddings: embeddingVectors,
  };
}

// --- Example Usage ---

const documentContent = `
The new RAG system architecture utilizes the LangChain/LangGraph framework
for orchestrating complex agent behaviors. A critical component is the
embedding process, which leverages the HuggingFace Transformers library.
Specifically, the 'all-MiniLM-L6-v2' model is employed due to its excellent
balance of performance and small size, allowing for on-device and faster
local processing compared to larger models requiring external APIs.
The document is first broken into chunks of 500 characters with 50 characters
of overlap to maintain context continuity across the boundaries. These chunks
are then converted into vector embeddings, which are stored in a Vector Store
for efficient semantic search during retrieval.
`;

(async () => {
  try {
    const { chunks, embeddings } = await processDocumentAndEmbed(
      documentContent
    );

    console.log("\n--- Results Summary ---");
    console.log(`Number of chunks: ${chunks.length}`);
    console.log(`Dimensions of embeddings: ${embeddings[0].length}`);
    console.log(
      `First Chunk Content: "${chunks[0].pageContent.substring(0, 100)}..."`
    );
    console.log(
      `Embedding vector for First Chunk (first 5 values): [${embeddings[0]
        .slice(0, 5)
        .join(", ")}, ...]`
    );
  } catch (error) {
    console.error("An error occurred during embedding process:", error);
  }
})();
