import { insert } from "./crud.js";
import console from "console";

export const createTable = async () => {
    try {
        const createUsersTable = `
            CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        `;

        await insert(createUsersTable);


        const createConversationsTableSql = `
            CREATE TABLE IF NOT EXISTS conversations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER REFERENCES users(id) NOT NULL,
            query TEXT NOT NULL,
            session_id TEXT,
            context TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        `;

        await insert(createConversationsTableSql);

        const createChatbotSessionsTable = `
            CREATE TABLE IF NOT EXISTS chatbot_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER REFERENCES users(id) NOT NULL,
            session_token TEXT NOT NULL UNIQUE,
            status TEXT DEFAULT 'active',
            started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            ended_at DATETIME
            );
        `;

        await insert(createChatbotSessionsTable);

        const createChatbotMessagesTable = `
            CREATE TABLE IF NOT EXISTS chatbot_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER REFERENCES chatbot_sessions(id) NOT NULL,
            message_type TEXT NOT NULL CHECK (message_type IN ('user', 'bot', 'system')),
            message_content TEXT NOT NULL,
            metadata TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        `;

        await insert(createChatbotMessagesTable);
    } catch (error) {
        console.error("Error creating table:", error);

    }
}

createTable();