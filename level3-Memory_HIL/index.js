import dotenv from 'dotenv';
dotenv.config();
import express, { response } from 'express';

// LangChain
import { ChatGoogle } from "@langchain/google";
import { TavilySearch } from "@langchain/tavily";
import {createAgent, tool} from 'langchain';
import nodemailer from 'nodemailer';
import z from 'zod';

// LangGrapg
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { MessagesAnnotation, StateGraph, MemorySaver, StateSchema, interrupt, Command } from '@langchain/langgraph';

// Level 3 - when we use DB to save chat
import { MongoClient } from "mongodb";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";

// Level3 - Human in the loop
import { ChatGroq } from "@langchain/groq";
import {randomUUID} from "node:crypto"
import { threadId } from 'node:worker_threads';


const app = express();

app.use(express.json());

// Level-3 - WHen we don't use any DB
// const checkPointer = new MemorySaver()

// Level - 3 USe MOngo URL to save memory
const client = new MongoClient('mongodb+srv://abdulrahman:abdulrahman@cluster0.y2he7.mongodb.net/Agentic_AI?retryWrites=true&w=majority');
const checkPointer = new MongoDBSaver({client});
/* 
// In built Tool
const inBuiltTool = new TavilySearch({
  maxResults: 5,
  topic: "general",
});

// Custome Tool 
const customeTool = tool(
    (a,b)=>{
        return `Addition of ${a} & ${b} is`
    },
    {
        name:"Addition_Tool",
        description:"Use this tool for addition for two numbers",
        schema:z.object({
            a:z.number(),
            b:z.number()
        })
    }
) */

/* // Custom Tool for sending mail
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// ADD THIS HERE
transporter.verify((error, success) => {
    if (error) {
        console.log("❌ Gmail SMTP Error:", error.message);
    } else {
        console.log("✅ Gmail SMTP Connected Successfully!");
    }
});

const sendEmailTool = tool(
    async ({ email }) => {

        const info = await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: email,
            subject: 'AI Agent Email',
            text: 'Hello, mail send successfully using AI agent'
        });

        return `Email successfully sent to ${email}. Message ID: ${info.messageId}`;
    },
    {
        name: "Send_Email_Tool",
        description: "Use this tool to send an email to the email address provided by the user.",
        schema: z.object({
            email: z.string().email()
        })
    }
); */

/* // ye langGrapg k liye hai 
const tools = [inBuiltTool,sendEmailTool];

// We are using gemini model for langChani
// If we use langGraph an extra function we have to use and that is bindTools()
// bindTools automatic jo tools hm bnayenge usko access karega with the help of model
const model = new ChatGoogle('gemini-3.5-flash-lite').bindTools(tools);

// const model = new ChatGoogle('gemini-3.5-flash-lite'); -- ye part jb langGraph use kr rahe tb


app.post('/chat',async(req,res)=>{
    const {prompt} = req.body;

    // Create Agent
    const agent = createAgent({
        model,
        tools:[inBuiltTool,customeTool,sendEmailTool]
    });
    
    const result = await agent.invoke({
        messages:[{role:"user", content:prompt}],
    });

    return res.json(result.messages[result.messages.length-1].text);   // Return last because output comes in last in AIMessages
}); */

// --------------- LangGrapg -----------------

// State k andar ye sb hota hai
/* state = [
    humanMessage:"",
    AIMessage:"",
    Message:"",
    AIMessage:"",
] */
/* 
// Create Node
const toolNode = new ToolNode(tools);

const agent = async(state)=>{
    const result = await model.invoke(
        state.messages
    );

    // every messages me state return krne padti hai
    return {
        messages:[result]
    }
}

// AB hm ek condition bnayenge jis se agent decide karega tools pr jana hai ya End krna hai
// state.messages[state.messages.length - 1] -- give last length
const shouldContinue = async(state)=>{
    if(state.messages[state.messages.length - 1].tool_calls.length > 0){
        return "tool_node"
    }else{
        return "__end__"
    }
}

const graph = new StateGraph(MessagesAnnotation)
.addNode("agent",agent)
.addNode("tool_node",toolNode)
.addEdge("__start__","agent")
.addConditionalEdges("agent",shouldContinue)
.addEdge("tool_node","agent")
.compile({checkpointer: checkPointer});     // Level -3 add checkPointer in compile

app.post('/langgraphchat/stm',async(req,res)=>{
    const {prompt} = req.body;

    const result = await graph.invoke(
        {
            messages:[
                {
                    role:"user",
                    content:prompt
                }
            ]
        },

        // Level -3 
        {
            configurable:{thread_id:"1"}
        }
    );

    console.log(result.messages);
    return res.json(result.messages[result.messages.length-1].content);   // Return last because output comes in last in AIMessages
}); */

// Level - 3 Human in the loop 

// create custome state
// Yaha pr hamne khud ki manual state bnai hau using StateSchema which comes form langGraph
const customeState = new StateSchema({
    prompt:z.string(),
    approvalRequires:z.boolean(),
    aiResponse:z.string(),
    approved:z.boolean(),
    result:z.string()
});

const model = new ChatGroq({
    model:"openai/gpt-oss-120b",
});

const agent = async(state)=>{
    const result = await model.invoke([
        {
            role:"system",
            content: `
                    You are an AI assistant working inside a Human-in-the-Loop (HITL) workflow.

                    Your task is to analyze the user's prompt and generate an appropriate response.

                    Rules:
                    1. Understand the user's request carefully.
                    2. If the request is simple, informational, or does not involve any risky action, approvalRequires should be false.
                    3. If the request involves an important action such as deleting data, sending emails, making payments, modifying files, or executing external actions, approvalRequires should be true.
                    4. Never execute any external action yourself.
                    5. If approval is required, clearly explain what action needs human approval.
                    6. Always return valid JSON.
                    7. Do not include Markdown code blocks or any extra text outside JSON.

                    Return JSON in exactly this format:

                    {
                        "response": "Your response or proposed action",
                        "approvalRequires": true
                    }

                    The approvalRequires value must always be a boolean (true or false).
                    `
        },
        {
            role: "user",
            content: state.prompt
        }
    ]);

    // Now the content wcomes in string so We parse it
    const parsed = JSON.parse(result.content);

    return {
        aiResponse:parsed.response,
        approvalRequires:parsed.approvalRequires
    }
}

const approvalNode = async(state)=>{
    // yaha intrupt use kr rahe human se permission k liye
    const humanResponse = interrupt({
        message: "Do you approve this action?",
        prompt: state.prompt,
        aiResponse: state.aiResponse
    });

    return {
        approved: String(humanResponse).trim().toLowerCase() === "yes"
    };   
}

const actionNode = async(state)=>{
    if(state.approved){
        return{
            result:`Action approved`
        }
    }

    return {
        result:"action rejected by human"
    }
}

// condition state
const shouldContinue = async(state)=>{
    if(state.approvalRequires){
        return "approval"
    }

    return "__end__";
}

const grapg = new StateGraph(customeState)
.addNode("agent", agent)
.addNode("approval", approvalNode)
.addNode("action", actionNode)
.addEdge("__start__","agent")
.addConditionalEdges("agent", shouldContinue)
.addEdge("approval","action")
.addEdge("action","__end__")
.compile({checkpointer:checkPointer})

// Invoke our API
app.post("/hitl", async(req,res)=>{
    const {prompt} = req.body;
    const threadId = randomUUID();

    const result = await grapg.invoke(
        {
            prompt:prompt
        },
        {
            configurable:{thread_id:threadId}
        }
    )

    return res.json({
        threadId,
        result:result.result,
        ai:result.aiResponse
    })
});

// Resume our API
app.post("/hitl/resume", async(req,res)=>{
    const {threadId,answer} = req.body;

    const result = await grapg.invoke(
        // Yaha Command function use kr rahe apne API ko resume krne k liye 
        new Command({
            resume:String(answer)
        }),
        {
            configurable:{thread_id:threadId}
        }
    )

    return res.json({
        threadId,
        result:result.result
    })
});


app.listen(process.env.port,()=>{
    console.log(`Server started at port 8000`)
});