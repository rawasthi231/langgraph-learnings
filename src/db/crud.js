import console from "console";
import db from './index.js';
import { randomUUID } from 'crypto';

const CHATBOT_SESSION_COLUMNS = `
  id,
  user_id,
  session_token,
  status,
  started_at,
  ended_at
`;

const CHATBOT_MESSAGE_COLUMNS = `
  id,
  session_id,
  message_type,
  message_content,
  metadata,
  timestamp
`;

export const insert = (query, values = []) => new Promise((resolve, reject) => {
  db.run(query, values, function(err) {
    if (err) {
      console.error(err.message);
      reject(err);
    } else {
      resolve(this);
    }
  });
});

export const select = (query, values = []) => new Promise((resolve, reject) => {
  db.all(query, values, (err, result) => {
    if (err) {
      console.error(err.message);
      reject(err);
    } else {
      resolve(result);
    }
  });
})

export const close = () => new Promise((resolve, reject) => {
  // Close the database connection when done
  db.close((err) => {
    if (err) {
      console.error(err.message);
      reject(err);
    }
    console.log('Closed the database connection.');
    resolve();
  });
});

// Chatbot session CRUD functions
export const createChatbotSession = (userId) => {
  const sessionToken = randomUUID();
  const query = `
    INSERT INTO chatbot_sessions (user_id, session_token, status)
    VALUES (?, ?, 'active')
  `;
  return insert(query, [userId, sessionToken]).then(result => ({
    id: result.lastID,
    session_token: sessionToken,
    user_id: userId,
    status: 'active'
  }));
};

export const getUserChatbotSessions = (userId) => {
  const query = `
    SELECT ${CHATBOT_SESSION_COLUMNS}
    FROM chatbot_sessions
    WHERE user_id = ?
    ORDER BY started_at DESC
  `;
  return select(query, [userId]);
};

export const getChatbotSessionByToken = (sessionToken) => {
  const query = `
    SELECT ${CHATBOT_SESSION_COLUMNS}
    FROM chatbot_sessions
    WHERE session_token = ?
  `;
  return select(query, [sessionToken]).then(results => results[0] || null);
};

export const getChatbotSessionById = (sessionId) => {
  const query = `
    SELECT ${CHATBOT_SESSION_COLUMNS}
    FROM chatbot_sessions
    WHERE id = ?
  `;
  return select(query, [sessionId]).then(results => results[0] || null);
};

export const endChatbotSession = (sessionId) => {
  const query = `
    UPDATE chatbot_sessions 
    SET status = 'ended', ended_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `;
  return insert(query, [sessionId]);
};

// Chatbot message CRUD functions
export const saveChatbotMessage = async (sessionId, messageType, messageContent, metadata = null) => {
  const query = `
    INSERT INTO chatbot_messages (session_id, message_type, message_content, metadata)
    VALUES (?, ?, ?, ?)
  `;
  const insertResult = await insert(query, [sessionId, messageType, messageContent, metadata]);
  return getChatbotMessageById(insertResult.lastID);
};

export const getChatbotMessages = (sessionId) => {
  const query = `
    SELECT ${CHATBOT_MESSAGE_COLUMNS}
    FROM chatbot_messages
    WHERE session_id = ?
    ORDER BY timestamp ASC
  `;
  return select(query, [sessionId]);
};

export const getChatbotMessageById = (messageId) => {
  const query = `
    SELECT ${CHATBOT_MESSAGE_COLUMNS}
    FROM chatbot_messages
    WHERE id = ?
  `;
  return select(query, [messageId]).then((rows) => rows[0] || null);
};