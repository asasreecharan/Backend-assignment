const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');
const { computeDiff, reconstructState } = require('./auditLogic');
const { v4: uuidv4 } = require('uuid'); // Optional: using simple Math.random if uuid not installed, but let's assume simple strings for ID

const app = express();
app.use(bodyParser.json());

// --- DATABASE SETUP ---
// Using memory or file. File is better for persistence.
const db = new sqlite3.Database('./audit.db');

db.serialize(() => {
    // 1. Projects Table (Current State)
    db.run(`CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        data TEXT
    )`);

    // 2. Audit Log Table (History)
    db.run(`CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_id TEXT,
        entity_type TEXT,
        action TEXT,
        diff TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
});

// Helper for DB Queries to use Async/Await
const runQuery = (query, params = []) => new Promise((resolve, reject) => {
    db.run(query, params, function(err) {
        if (err) reject(err);
        else resolve(this);
    });
});

const getQuery = (query, params = []) => new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
    });
});

const allQuery = (query, params = []) => new Promise((resolve, reject) => {
    db.all(query, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
    });
});

// --- ROUTES ---

// 1. CREATE Project
app.post('/projects', async (req, res) => {
    const { id, data } = req.body;
    const timestamp = new Date().toISOString();
    
    // For CREATE, old state is empty
    const diff = computeDiff({}, data);

    try {
        await runQuery('BEGIN TRANSACTION');
        
        await runQuery('INSERT INTO projects (id, data) VALUES (?, ?)', [id, JSON.stringify(data)]);
        
        await runQuery(
            `INSERT INTO audit_log (entity_id, entity_type, action, diff, timestamp) VALUES (?, ?, ?, ?, ?)`,
            [id, 'project', 'CREATE', JSON.stringify(diff), timestamp]
        );

        await runQuery('COMMIT');
        res.status(201).json({ message: 'Project created', id });
    } catch (err) {
        await runQuery('ROLLBACK');
        res.status(500).json({ error: err.message });
    }
});

// 2. UPDATE Project
app.patch('/projects/:id', async (req, res) => {
    const { id } = req.params;
    const patchData = req.body;
    const timestamp = new Date().toISOString();

    try {
        const currentProject = await getQuery('SELECT * FROM projects WHERE id = ?', [id]);
        if (!currentProject) return res.status(404).json({ error: 'Project not found' });

        const currentData = JSON.parse(currentProject.data);
        
        // Merge patchData into currentData for the new state
        const newData = { ...currentData, ...patchData };

        // Compute Diff
        const diff = computeDiff(currentData, newData);

        if (Object.keys(diff).length === 0) {
            return res.json({ message: 'No changes detected' });
        }

        await runQuery('BEGIN TRANSACTION');
        
        await runQuery('UPDATE projects SET data = ? WHERE id = ?', [JSON.stringify(newData), id]);
        
        await runQuery(
            `INSERT INTO audit_log (entity_id, entity_type, action, diff, timestamp) VALUES (?, ?, ?, ?, ?)`,
            [id, 'project', 'UPDATE', JSON.stringify(diff), timestamp]
        );

        await runQuery('COMMIT');
        res.json({ message: 'Project updated', diff });
    } catch (err) {
        await runQuery('ROLLBACK');
        res.status(500).json({ error: err.message });
    }
});

// 3. DELETE Project
app.delete('/projects/:id', async (req, res) => {
    const { id } = req.params;
    const timestamp = new Date().toISOString();

    try {
        const currentProject = await getQuery('SELECT * FROM projects WHERE id = ?', [id]);
        if (!currentProject) return res.status(404).json({ error: 'Project not found' });

        const currentData = JSON.parse(currentProject.data);
        // For DELETE, diff shows all fields going to null/undefined or record removal
        // We compare Current -> Empty
        const diff = computeDiff(currentData, {});

        await runQuery('BEGIN TRANSACTION');
        
        await runQuery('DELETE FROM projects WHERE id = ?', [id]);
        
        await runQuery(
            `INSERT INTO audit_log (entity_id, entity_type, action, diff, timestamp) VALUES (?, ?, ?, ?, ?)`,
            [id, 'project', 'DELETE', JSON.stringify(diff), timestamp]
        );

        await runQuery('COMMIT');
        res.json({ message: 'Project deleted' });
    } catch (err) {
        await runQuery('ROLLBACK');
        res.status(500).json({ error: err.message });
    }
});

// 4. GET HISTORY (Query Requirement 1 & 2)
app.get('/projects/:id/history', async (req, res) => {
    const { id } = req.params;
    try {
        const history = await allQuery('SELECT * FROM audit_log WHERE entity_id = ? ORDER BY timestamp ASC', [id]);
        
        // Parse the diff strings back to JSON for the response
        const formattedHistory = history.map(h => ({
            ...h,
            diff: JSON.parse(h.diff)
        }));

        res.json(formattedHistory);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 5. RECONSTRUCT STATE (Query Requirement 3)
app.get('/projects/:id/state', async (req, res) => {
    const { id } = req.params;
    const { timestamp } = req.query; // ISO format expected

    if (!timestamp) return res.status(400).json({ error: 'Timestamp required' });

    try {
        const events = await allQuery(
            'SELECT * FROM audit_log WHERE entity_id = ? AND timestamp <= ? ORDER BY timestamp ASC',
            [id, timestamp]
        );

        const state = reconstructState(events);
        res.json({ entity_id: id, timestamp, state });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});