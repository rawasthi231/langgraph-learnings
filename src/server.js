import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { Server } from "socket.io";
import process from "process";
import console from "console";
import jwt from "jsonwebtoken";

import {
    insert,
    select,
    createChatbotSession,
    getUserChatbotSessions,
    saveChatbotMessage,
    getChatbotSessionByToken,
    getChatbotMessages
} from "./db/crud.js";
import { runFindArtistAgent } from "./find_artist_workflow.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8000;
const JWT_SECRET = process.env.JWT_SECRET || '$super_secure_secret123';

const MESSAGE_TYPES = Object.freeze({
    USER: "user",
    BOT: "bot",
    SYSTEM: "system"
});

const SOCKET_EVENTS = Object.freeze({
    JOIN: "chat:join-session",
    JOINED: "chat:session-joined",
    MESSAGE_SEND: "chat:send-message",
    MESSAGE_BROADCAST: "chat:message",
    TYPING: "chat:typing",
    ERROR: "chat:error"
});

const buildSessionRoom = (sessionToken) => `chat-session:${sessionToken}`;

const safeParseJSON = (value) => {
    if (!value) {
        return null;
    }
    try {
        return JSON.parse(value);
    } catch (error) {
        console.warn("Failed to parse JSON metadata", value, error);
        return null;
    }
};

const serializeMessage = (message) => ({
    ...message,
    metadata: safeParseJSON(message?.metadata)
});

const respondSessionNotFound = (res) =>
    res.status(404).json({ error: "Session not found" });

const MESSAGE_TYPE_TO_AGENT_ROLE = {
    [MESSAGE_TYPES.USER]: "user",
    [MESSAGE_TYPES.BOT]: "assistant",
    [MESSAGE_TYPES.SYSTEM]: "system"
};

const formatHistoryForAgent = (messages = []) =>
    messages
        .filter((message) => Boolean(message?.message_content?.trim()))
        .map((message) => ({
            role: MESSAGE_TYPE_TO_AGENT_ROLE[message.message_type] ?? "user",
            content: message.message_content
        }));

app.use(express.json());
app.use(cors());

app.get("/", (req, res) => {
    res.send("Hello World!");
});

app.post('/generate-token', async (req, res) => {
    try {
        const { id } = req.body;
        const result = await select(`SELECT * FROM users WHERE id = ?`, [id]);

        if (result.length === 0) {
            return res.status(404).send("User not found");
        }

        const token = jwt.sign({ id: result[0].id, username: result[0].username }, JWT_SECRET, { expiresIn: '1Y' });
        res.json({ token: token, user: result[0] });

    } catch (error) {
        console.log(error);

        res.status(500).send(error)
    }

})

app.get("/users", async (req, res) => {
    try {
        const result = await select(`SELECT * FROM users`);
        console.log(result);
        res.send(result)
    } catch (error) {
        console.error(error);
        return res.status(500).send(error);
    }
});

app.post("/users", async (req, res) => {
    try {
        const { username } = req.body;
        const result = await insert(`INSERT INTO users (username) VALUES (?)`, [username]);
        console.log(result);
    } catch (error) {
        console.error(error);
        return res.status(500).send(error);
    }
    res.send("User created successfully");
});

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'] || req.headers['Authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    console.log('token', token);

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        return res.status(403).json({ error: 'Invalid or expired token' });
    }
};

app.post('/api/chatbot/sessions', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const session = await createChatbotSession(userId);

        const welcomeMessage = `Welcome to the Artist Finder Chatbot! I can help you discover artists based on your preferences. 
            You can try these example queries:
            • Find jazz artists in New York
            • Best Hip Hop artists in London  
            • Find cheap rock bands in Orlando
            • Pop artists in Los Angeles with high ratings

            Or tell me what you're looking for and I'll help you find the perfect artists!`;

        await saveChatbotMessage(session.id, MESSAGE_TYPES.BOT, welcomeMessage);

        res.status(201).json({
            session_id: session.id,
            session_token: session.session_token,
            status: session.status,
            created_at: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error creating chatbot session:', error);
        res.status(500).json({ error: 'Failed to create chatbot session' });
    }
});

app.get('/api/chatbot/sessions', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const sessions = await getUserChatbotSessions(userId);
        res.json(sessions);
    } catch (error) {
        console.error('Error fetching chatbot sessions:', error);
        res.status(500).json({ error: 'Failed to fetch chatbot sessions' });
    }
});

app.get('/api/chatbot/sessions/:sessionId', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const sessionToken = req.params.sessionId?.trim();

        if (!sessionToken) {
            return res.status(400).json({ error: 'Session token is required' });
        }

        const session = await getChatbotSessionByToken(sessionToken);

        if (!session || session.user_id !== userId) {
            return respondSessionNotFound(res);
        }

        res.json(session);
    } catch (error) {
        console.error('Error fetching chatbot sessions:', error);
        res.status(500).json({ error: 'Failed to fetch chatbot sessions' });
    }
});

app.get('/api/chatbot/sessions/:sessionId/messages', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const sessionToken = req.params.sessionId?.trim();

        if (!sessionToken) {
            return res.status(400).json({ error: 'Session token is required' });
        }

        const session = await getChatbotSessionByToken(sessionToken);
        console.log('session ', session);

        if (!session || session.user_id !== userId) {
            return respondSessionNotFound(res);
        }

        const messages = await getChatbotMessages(session.id);
        res.json({
            session,
            messages: messages.map(serializeMessage)
        });
    } catch (error) {
        console.error('Error fetching chatbot session messages:', error);
        res.status(500).json({ error: 'Failed to fetch chatbot session messages' });
    }
});

const server = app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});

const io = new Server(server);

io.on("connection", (socket) => {
    console.log("a user connected");

    const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
    console.log("Token received:", token);

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        console.log("Token verified for user:", decoded.id);
        socket.data = { userId: decoded.id };
        socket.emit("auth-success", { userId: decoded.id });
    } catch (err) {
        console.log("Invalid token");
        socket.emit("auth-failure", { message: "Invalid token" });
        socket.disconnect();
        return;
    }

    socket.on(SOCKET_EVENTS.JOIN, async ({ sessionToken }) => {
        try {
            console.log('sessionToken', sessionToken);

            if (!sessionToken) {
                socket.emit(SOCKET_EVENTS.ERROR, { message: "Session token is required to join." });
                return;
            }

            const session = await getChatbotSessionByToken(sessionToken);
            console.log('session in JOIN chat:', session);
            console.log('session.user_id:', session?.user_id);
            console.log('socket.data.userId:', socket.data.userId);
            console.log('session.user_id !== socket.data.userId:', session?.user_id !== socket.data.userId);

            if (!session || session.user_id !== socket.data.userId) {
                socket.emit(SOCKET_EVENTS.ERROR, { message: "Session not found or access denied." });
                return;
            }

            const room = buildSessionRoom(session.session_token);
            socket.join(room);
            socket.emit(SOCKET_EVENTS.JOINED, { sessionId: session.id, sessionToken: session.session_token });
        } catch (error) {
            console.error("Error joining session", error);
            socket.emit(SOCKET_EVENTS.ERROR, { message: "Failed to join the session." });
        }
    });

    socket.on(SOCKET_EVENTS.MESSAGE_SEND, async (payload = {}) => {
        try {
            const { sessionToken, content, metadata } = payload;

            if (!sessionToken) {
                socket.emit(SOCKET_EVENTS.ERROR, { message: "Session token is required." });
                return;
            }

            const session = await getChatbotSessionByToken(sessionToken);
            if (!session || session.user_id !== socket.data.userId) {
                socket.emit(SOCKET_EVENTS.ERROR, { message: "Session not found or access denied." });
                return;
            }

            const trimmedContent = content?.trim();
            if (!trimmedContent) {
                socket.emit(SOCKET_EVENTS.ERROR, { message: "Message content cannot be empty." });
                return;
            }

            const room = buildSessionRoom(session.session_token);
            const metadataPayload = metadata ? JSON.stringify(metadata) : null;

            const userMessage = await saveChatbotMessage(
                session.id,
                MESSAGE_TYPES.USER,
                trimmedContent,
                metadataPayload
            );

            io.to(room).emit(SOCKET_EVENTS.MESSAGE_BROADCAST, {
                message: serializeMessage(userMessage)
            });

            io.to(room).emit(SOCKET_EVENTS.TYPING, {
                isTyping: true,
                userId: socket.data.userId,
                sessionId: session.id,
                timestamp: Date.now()
            });

            try {
                const sessionMessages = await getChatbotMessages(session.id);
                const agentHistory = formatHistoryForAgent(sessionMessages);
                const agentResult = await runFindArtistAgent({
                    history: agentHistory
                });

                const botMetadata = JSON.stringify({
                    source: "langgraph",
                    toolResponses: agentResult.toolResponses,
                    llmCalls: agentResult.llmCalls
                });

                const botMessage = await saveChatbotMessage(
                    session.id,
                    MESSAGE_TYPES.BOT,
                    agentResult.responseText,
                    botMetadata
                );

                io.to(room).emit(SOCKET_EVENTS.MESSAGE_BROADCAST, {
                    message: serializeMessage(botMessage)
                });
            } catch (agentError) {
                console.error("Artist agent error", agentError);
                const fallbackBotMessage = await saveChatbotMessage(
                    session.id,
                    MESSAGE_TYPES.SYSTEM,
                    "I'm having trouble fetching artists right now. Please try again in a moment.",
                    JSON.stringify({
                        source: "langgraph",
                        error: agentError.message
                    })
                );

                io.to(room).emit(SOCKET_EVENTS.MESSAGE_BROADCAST, {
                    message: serializeMessage(fallbackBotMessage)
                });
            }
        } catch (error) {
            console.error("Error handling chat message", error);
            socket.emit(SOCKET_EVENTS.ERROR, { message: "Failed to process message." });
        }
    });

    socket.on("disconnect", () => {
        console.log("user disconnected");
    });
});