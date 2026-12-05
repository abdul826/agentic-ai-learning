import dotenv from 'dotenv';
dotenv.config();
import express, { response } from 'express';

// LangChain
import { ChatGoogle } from "@langchain/google";
import { TavilySearch } from "@langchain/tavily";
import {createAgent, tool} from 'langchain';
import nodemailer from 'nodemailer';
import z from 'zod';

// Level4
import { ChatGroq } from "@langchain/groq";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { TaskType } from "@google/generative-ai";
import { QdrantVectorStore } from "@langchain/qdrant";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import fs from "fs";
import { log } from 'console';
import { PDFParse } from 'pdf-parse';


const app = express();

app.use(express.json());



const model = new ChatGroq({
    model:"openai/gpt-oss-120b",
});

// Level4 - Use Embedding to generate embadding
const embeddings = new GoogleGenerativeAIEmbeddings({
  model: "gemini-embedding-001", // 768 dimensions
});

const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, {
  url: process.env.QDRANT_URL,
  collectionName: "NodejsDocumentation",
  apiKey:process.env.QDRANT_API_KEY
});

// Step 1- Upload PDF and break in chunk then embedding model create vector and store it
const upload = async()=>{
    const path = './FullStackResume.pdf';
    const buffer = fs.readFileSync(path);
    const pdfResult = new PDFParse({data:buffer});
    const result = await pdfResult.getText();
    const text = result.text;

    /* Create chunk of the docuemnt
    Chunk size is 100
    Overlap is 1 means some data of previous chunk will be in next chunk 
    */
    const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 500, chunkOverlap: 100 })
    const docs = await splitter.createDocuments([text]);
    
    // Store docs in vectorDB
    await vectorStore.addDocuments(docs);

    console.log(docs);
}
// upload();

// now create an api which take prompt form user
app.post("/rag",async(req,res)=>{
  const {prompt} = req.body;
  console.log(prompt);
  const docs = await vectorStore.similaritySearch(prompt,5);
  console.log(`docs => ${docs}`);
  const context = docs.map(doc=>doc.pageContent).join("\n");
  console.log(`context => ${context}`);
  const result = model.invoke([
      {
        role:"system",
        content:`You are a RAG assistant.

                  Answer ONLY using the provided context.

                  If the answer is not present in the context, say:
                  "I could not find this information in the document."

                  Context:
                  ${context}
                `
      },
      {
        role:"human",
        content:prompt
      }
    ]);
    console.log((await result));
    
    return res.json((await result).content);
})

app.listen(process.env.port,()=>{
    console.log(`Server started at port 8000`)
});