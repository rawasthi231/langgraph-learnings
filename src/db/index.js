import sqlite3 from 'sqlite3';
import console from "console";
import path from "path";
import { fileURLToPath } from 'url';

sqlite3.verbose();

// Get the current file's directory and navigate to project root
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.join(__dirname, '..', '..');
const dbPath = path.join(projectRoot, 'database.db');

console.log('Database path:', dbPath);


const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Failed to connect to database:', err.message);
    } else {
        console.log('Connected to the SQLite database.');
    }
});

export default db;
