// TÊN FILE: server.js
// PHIÊN BẢN ĐÃ NÂNG CẤP (Hỗ trợ Luyện Nói Tiếng Anh)

const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require("socket.io");
const session = require('express-session');
const bcrypt = require('bcrypt');

const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

const { tests, maths } = require('./question-data.js'); 
const { boardData } = require('./monopoly-data.js');
const monopolyLogic = require('./monopoly-logic.js'); 

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

const sessionMiddleware = session({
    secret: 'hanh-tinh-mo-uoc-bi-mat-sieu-cap-vjp-pro',
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false }
});
app.use(sessionMiddleware);
io.engine.use(sessionMiddleware);

app.use(express.json());
app.use(express.static(__dirname));

const saltRounds = 10;
const waitingPlayers = { chess: null, caro: null };
const mathWaitingPlayers = {};
const monopolyLobbies = {};
const gameRooms = {};

let db;
// Biến toàn cục cho chế độ bảo trì
let maintenanceMode = false;

// Tệp: server.js
// (Đây là 100 nhiệm vụ mới bạn đã thêm)
const MASTER_QUEST_LIST = [
    // --- BÀI KIỂM TRA (submit_test) ---
    { id: 'H_TEST_001', description: 'Hoàn thành 1 bài kiểm tra (bất kỳ)', type: 'submit_test', target: 1, reward: 10, penalty: 0, durationHours: 0.5 },
    { id: 'H_TEST_002', description: 'Hoàn thành 2 bài kiểm tra (bất kỳ)', type: 'submit_test', target: 2, reward: 20, penalty: 0, durationHours: 1 },
    { id: 'H_TEST_003', description: 'Hoàn thành 3 bài kiểm tra (bất kỳ)', type: 'submit_test', target: 3, reward: 35, penalty: 5, durationHours: 2 },
    { id: 'H_TEST_004', description: 'Hoàn thành 1 bài kiểm tra Toán', type: 'submit_test', target: 1, reward: 15, penalty: 0, durationHours: 0.5 }, // Giả định bạn sẽ thêm logic phân loại
    { id: 'H_TEST_005', description: 'Hoàn thành 1 bài kiểm tra Tiếng Việt', type: 'submit_test', target: 1, reward: 15, penalty: 0, durationHours: 0.5 }, // Giả định bạn sẽ thêm logic phân loại
    { id: 'H_TEST_006', description: 'Hoàn thành 2 bài kiểm tra Toán', type: 'submit_test', target: 2, reward: 30, penalty: 0, durationHours: 1.5 },
    { id: 'H_TEST_007', description: 'Hoàn thành 2 bài kiểm tra Tiếng Việt', type: 'submit_test', target: 2, reward: 30, penalty: 0, durationHours: 1.5 },
    { id: 'H_TEST_008', description: 'Hoàn thành 1 bài kiểm tra (Khó)', type: 'submit_test', target: 1, reward: 25, penalty: 0, durationHours: 1 },
    { id: 'H_TEST_009', description: 'Hoàn thành 1 bài kiểm tra (Trung bình)', type: 'submit_test', target: 1, reward: 20, penalty: 0, durationHours: 0.75 },
    { id: 'H_TEST_010', description: 'Hoàn thành 5 bài kiểm tra (bất kỳ)', type: 'submit_test', target: 5, reward: 75, penalty: 10, durationHours: 2 },

    // --- CỜ VUA (chess_win) ---
    { id: 'H_CHESS_001', description: 'Thắng 1 ván Cờ Vua (với AI)', type: 'chess_win', target: 1, reward: 15, penalty: 0, durationHours: 0.75 },
    { id: 'H_CHESS_002', description: 'Thắng 2 ván Cờ Vua (với AI)', type: 'chess_win', target: 2, reward: 30, penalty: 5, durationHours: 1.5 },
    { id: 'H_CHESS_003', description: 'Thắng 3 ván Cờ Vua (với AI)', type: 'chess_win', target: 3, reward: 50, penalty: 10, durationHours: 2 },
    { id: 'H_CHESS_004', description: 'Thắng 1 ván Cờ Vua (Online)', type: 'chess_win', target: 1, reward: 30, penalty: 0, durationHours: 1 },
    { id: 'H_CHESS_005', description: 'Thắng 1 ván Cờ Vua (AI Cấp 1-5)', type: 'chess_win', target: 1, reward: 20, penalty: 0, durationHours: 0.5 },
    { id: 'H_CHESS_006', description: 'Thắng 1 ván Cờ Vua (AI Cấp 6-10)', type: 'chess_win', target: 1, reward: 25, penalty: 0, durationHours: 1 },
    { id: 'H_CHESS_007', description: 'Thắng 2 ván Cờ Vua (Online)', type: 'chess_win', target: 2, reward: 60, penalty: 10, durationHours: 2 },
    { id: 'H_CHESS_008', description: 'Thắng 1 ván Cờ Vua (bất kỳ)', type: 'chess_win', target: 1, reward: 10, penalty: 0, durationHours: 0.5 },
    { id: 'H_CHESS_009', description: 'Thắng 5 ván Cờ Vua (với AI)', type: 'chess_win', target: 5, reward: 80, penalty: 15, durationHours: 2 },
    { id: 'H_CHESS_010', description: 'Thắng 2 ván Cờ Vua (AI Cấp 1-5)', type: 'chess_win', target: 2, reward: 40, penalty: 5, durationHours: 1.5 },

    // --- CỜ CARO (caro_win) ---
    { id: 'H_CARO_001', description: 'Thắng 1 ván Cờ Caro (với AI)', type: 'caro_win', target: 1, reward: 10, penalty: 0, durationHours: 0.5 },
    { id: 'H_CARO_002', description: 'Thắng 2 ván Cờ Caro (với AI)', type: 'caro_win', target: 2, reward: 20, penalty: 0, durationHours: 1 },
    { id: 'H_CARO_003', description: 'Thắng 3 ván Cờ Caro (với AI)', type: 'caro_win', target: 3, reward: 30, penalty: 5, durationHours: 1.5 },
    { id: 'H_CARO_004', description: 'Thắng 5 ván Cờ Caro (với AI)', type: 'caro_win', target: 5, reward: 50, penalty: 10, durationHours: 2 },
    { id: 'H_CARO_005', description: 'Thắng 1 ván Cờ Caro (Online)', type: 'caro_win', target: 1, reward: 20, penalty: 0, durationHours: 0.75 },
    { id: 'H_CARO_006', description: 'Thắng 2 ván Cờ Caro (Online)', type: 'caro_win', target: 2, reward: 40, penalty: 5, durationHours: 1.5 },
    { id: 'H_CARO_007', description: 'Thắng 1 ván Cờ Caro (AI Cấp 1-5)', type: 'caro_win', target: 1, reward: 15, penalty: 0, durationHours: 0.5 },
    { id: 'H_CARO_008', description: 'Thắng 1 ván Cờ Caro (AI Cấp 6-10)', type: 'caro_win', target: 1, reward: 20, penalty: 0, durationHours: 1 },
    { id: 'H_CARO_009', description: 'Thắng 3 ván Cờ Caro (bất kỳ)', type: 'caro_win', target: 3, reward: 25, penalty: 0, durationHours: 1 },
    { id: 'H_CARO_010', description: 'Thắng 1 ván Cờ Caro (bất kỳ)', type: 'caro_win', target: 1, reward: 5, penalty: 0, durationHours: 0.5 },

    // --- TOÁN SIÊU TỐC (math_duel_win) ---
    { id: 'H_MATH_001', description: 'Thắng 1 trận Toán Siêu Tốc (Online)', type: 'math_duel_win', target: 1, reward: 15, penalty: 0, durationHours: 0.5 },
    { id: 'H_MATH_002', description: 'Thắng 2 trận Toán Siêu Tốc (Online)', type: 'math_duel_win', target: 2, reward: 30, penalty: 5, durationHours: 1 },
    { id: 'H_MATH_003', description: 'Thắng 3 trận Toán Siêu Tốc (Online)', type: 'math_duel_win', target: 3, reward: 50, penalty: 10, durationHours: 2 },
    { id: 'H_MATH_004', description: 'Thắng 1 trận Toán Siêu Tốc (Lớp 1-3)', type: 'math_duel_win', target: 1, reward: 15, penalty: 0, durationHours: 0.5 },
    { id: 'H_MATH_005', description: 'Thắng 1 trận Toán Siêu Tốc (Lớp 4-6)', type: 'math_duel_win', target: 1, reward: 20, penalty: 0, durationHours: 0.75 },
    { id: 'H_MATH_006', description: 'Thắng 1 trận Toán Siêu Tốc (Lớp 7-9)', type: 'math_duel_win', target: 1, reward: 25, penalty: 0, durationHours: 1 },
    { id: 'H_MATH_007', description: 'Thắng 2 trận Toán Siêu Tốc (Lớp 1-3)', type: 'math_duel_win', target: 2, reward: 30, penalty: 5, durationHours: 1 },
    { id: 'H_MATH_008', description: 'Thắng 2 trận Toán Siêu Tốc (Lớp 4-6)', type: 'math_duel_win', target: 2, reward: 40, penalty: 5, durationHours: 1.5 },
    { id: 'H_MATH_009', description: 'Thắng 2 trận Toán Siêu Tốc (Lớp 7-9)', type: 'math_duel_win', target: 2, reward: 50, penalty: 10, durationHours: 2 },
    { id: 'H_MATH_010', description: 'Thắng 5 trận Toán Siêu Tốc (bất kỳ)', type: 'math_duel_win', target: 5, reward: 80, penalty: 15, durationHours: 2 },

    // --- GHÉP HÌNH (memory_win) ---
    { id: 'H_MEM_001', description: 'Hoàn thành 1 màn Ghép Hình (bất kỳ)', type: 'memory_win', target: 1, reward: 10, penalty: 0, durationHours: 0.5 },
    { id: 'H_MEM_002', description: 'Hoàn thành 2 màn Ghép Hình (bất kỳ)', type: 'memory_win', target: 2, reward: 20, penalty: 0, durationHours: 0.75 },
    { id: 'H_MEM_003', description: 'Hoàn thành 3 màn Ghép Hình (bất kỳ)', type: 'memory_win', target: 3, reward: 30, penalty: 5, durationHours: 1 },
    { id: 'H_MEM_004', description: 'Hoàn thành 5 màn Ghép Hình (bất kỳ)', type: 'memory_win', target: 5, reward: 50, penalty: 10, durationHours: 1.5 },
    { id: 'H_MEM_005', description: 'Hoàn thành 1 màn Ghép Hình (Cấp 1-5)', type: 'memory_win', target: 1, reward: 15, penalty: 0, durationHours: 0.5 },
    { id: 'H_MEM_006', description: 'Hoàn thành 1 màn Ghép Hình (Cấp 6-10)', type: 'memory_win', target: 1, reward: 20, penalty: 0, durationHours: 0.75 },
    { id: 'H_MEM_007', description: 'Hoàn thành 1 màn Ghép Hình (Cấp 11-15)', type: 'memory_win', target: 1, reward: 25, penalty: 0, durationHours: 1 },
    { id: 'H_MEM_008', description: 'Hoàn thành 2 màn Ghép Hình (Cấp 1-5)', type: 'memory_win', target: 2, reward: 30, penalty: 5, durationHours: 1 },
    { id: 'H_MEM_009', description: 'Hoàn thành 2 màn Ghép Hình (Cấp 6-10)', type: 'memory_win', target: 2, reward: 40, penalty: 5, durationHours: 1.5 },
    { id: 'H_MEM_010', description: 'Hoàn thành 2 màn Ghép Hình (Cấp 11-15)', type: 'memory_win', target: 2, reward: 50, penalty: 10, durationHours: 2 },
    { id: 'H_MEM_011', description: 'Hoàn thành 10 màn Ghép Hình (bất kỳ)', type: 'memory_win', target: 10, reward: 100, penalty: 20, durationHours: 2 },
    { id: 'H_MEM_012', description: 'Hoàn thành 3 màn Ghép Hình (Cấp 1-5)', type: 'memory_win', target: 3, reward: 45, penalty: 5, durationHours: 1.5 },
    { id: 'H_MEM_013', description: 'Hoàn thành 3 màn Ghép Hình (Cấp 6-10)', type: 'memory_win', target: 3, reward: 60, penalty: 10, durationHours: 2 },
    { id: 'H_MEM_014', description: 'Hoàn thành 3 màn Ghép Hình (Cấp 11-15)', type: 'memory_win', target: 3, reward: 75, penalty: 15, durationHours: 2 },
    { id: 'H_MEM_015', description: 'Hoàn thành 1 màn Ghép Hình (Cấp 16+)', type: 'memory_win', target: 1, reward: 40, penalty: 0, durationHours: 1.5 },

    // --- Ô CHỮ (crossword_win) ---
    { id: 'H_CROSS_001', description: 'Hoàn thành 1 màn Ô Chữ (bất kỳ)', type: 'crossword_win', target: 1, reward: 10, penalty: 0, durationHours: 0.5 },
    { id: 'H_CROSS_002', description: 'Hoàn thành 2 màn Ô Chữ (bất kỳ)', type: 'crossword_win', target: 2, reward: 25, penalty: 0, durationHours: 1 },
    { id: 'H_CROSS_003', description: 'Hoàn thành 3 màn Ô Chữ (bất kỳ)', type: 'crossword_win', target: 3, reward: 40, penalty: 5, durationHours: 2 },
    { id: 'H_CROSS_004', description: 'Hoàn thành 1 màn Ô Chữ (Cấp 1-5)', type: 'crossword_win', target: 1, reward: 15, penalty: 0, durationHours: 0.75 },
    { id: 'H_CROSS_005', description: 'Hoàn thành 1 màn Ô Chữ (Cấp 6-10)', type: 'crossword_win', target: 1, reward: 20, penalty: 0, durationHours: 1 },
    { id: 'H_CROSS_006', description: 'Hoàn thành 1 màn Ô Chữ (Cấp 11+)', type: 'crossword_win', target: 1, reward: 30, penalty: 0, durationHours: 1.5 },
    { id: 'H_CROSS_007', description: 'Hoàn thành 2 màn Ô Chữ (Cấp 1-5)', type: 'crossword_win', target: 2, reward: 30, penalty: 5, durationHours: 1.5 },
    { id: 'H_CROSS_008', description: 'Hoàn thành 2 màn Ô Chữ (Cấp 6-10)', type: 'crossword_win', target: 2, reward: 40, penalty: 5, durationHours: 2 },
    { id: 'H_CROSS_009', description: 'Hoàn thành 1 màn Ô Chữ (không gợi ý)', type: 'crossword_win_no_hint', target: 1, reward: 50, penalty: 0, durationHours: 1 }, // Cần logic mới
    { id: 'H_CROSS_010', description: 'Hoàn thành 5 màn Ô Chữ (bất kỳ)', type: 'crossword_win', target: 5, reward: 70, penalty: 10, durationHours: 2 },

    // --- LUYỆN NÓI (speech_win) ---
    { id: 'H_SPEECH_001', description: 'Hoàn thành 1 bài Luyện Nói', type: 'speech_win', target: 1, reward: 15, penalty: 0, durationHours: 0.5 },
    { id: 'H_SPEECH_002', description: 'Hoàn thành 2 bài Luyện Nói', type: 'speech_win', target: 2, reward: 30, penalty: 0, durationHours: 0.75 },
    { id: 'H_SPEECH_003', description: 'Hoàn thành 3 bài Luyện Nói', type: 'speech_win', target: 3, reward: 45, penalty: 5, durationHours: 1 },
    { id: 'H_SPEECH_004', description: 'Hoàn thành 5 bài Luyện Nói', type: 'speech_win', target: 5, reward: 75, penalty: 10, durationHours: 2 },
    { id: 'H_SPEECH_005', description: 'Hoàn thành 1 bài Luyện Nói (Cấp 1-5)', type: 'speech_win', target: 1, reward: 20, penalty: 0, durationHours: 0.5 },
    { id: 'H_SPEECH_006', description: 'Hoàn thành 1 bài Luyện Nói (Cấp 6-10)', type: 'speech_win', target: 1, reward: 25, penalty: 0, durationHours: 1 },
    { id: 'H_SPEECH_007', description: 'Hoàn thành 1 bài Luyện Nói (Cấp 11+)', type: 'speech_win', target: 1, reward: 35, penalty: 0, durationHours: 1.5 },
    { id: 'H_SPEECH_008', description: 'Hoàn thành 2 bài Luyện Nói (Cấp 1-5)', type: 'speech_win', target: 2, reward: 40, penalty: 5, durationHours: 1 },
    { id: 'H_SPEECH_009', description: 'Hoàn thành 2 bài Luyện Nói (Cấp 6-10)', type: 'speech_win', target: 2, reward: 50, penalty: 10, durationHours: 1.5 },
    { id: 'H_SPEECH_010', description: 'Hoàn thành 2 bài Luyện Nói (Cấp 11+)', type: 'speech_win', target: 2, reward: 70, penalty: 15, durationHours: 2 },

    // --- TỔNG HỢP (Cần logic phức tạp hơn) ---
    // (Tôi sẽ dùng các type cũ cho đơn giản)
    { id: 'H_MIX_001', description: 'Thắng 1 ván Cờ Vua VÀ 1 ván Cờ Caro (AI)', type: 'chess_win', target: 1, reward: 25, penalty: 0, durationHours: 1.5 }, // Cần logic AND
    { id: 'H_MIX_002', description: 'Hoàn thành 1 bài Test VÀ 1 màn Ghép Hình', type: 'submit_test', target: 1, reward: 20, penalty: 0, durationHours: 1 }, // Cần logic AND
    { id: 'H_MIX_003', description: 'Thắng 3 loại game khác nhau', type: 'chess_win', target: 1, reward: 50, penalty: 0, durationHours: 2 }, // Cần logic OR
    { id: 'H_MIX_004', description: 'Hoàn thành 1 bài Test Toán VÀ thắng 1 trận Toán Siêu Tốc', type: 'submit_test', target: 1, reward: 40, penalty: 0, durationHours: 1.5 }, // Cần logic AND
    { id: 'H_MIX_005', description: 'Thắng 1 ván Cờ Vua, 1 ván Caro VÀ 1 trận Toán (Online)', type: 'chess_win', target: 1, reward: 75, penalty: 10, durationHours: 2 }, // Cần logic AND
    { id: 'H_MIX_006', description: 'Chơi 3 game bất kỳ (thắng/thua/hoàn thành)', type: 'submit_test', target: 3, reward: 15, penalty: 0, durationHours: 1 }, // Dùng 'submit_test' làm đại diện
    { id: 'H_MIX_007', description: 'Hoàn thành 1 bài Luyện Nói VÀ 1 màn Ô Chữ', type: 'speech_win', target: 1, reward: 30, penalty: 0, durationHours: 1 }, // Cần logic AND
    { id: 'H_MIX_008', description: 'Thắng 1 ván Cờ Vua (AI Cấp 10+)', type: 'chess_win', target: 1, reward: 40, penalty: 0, durationHours: 2 },
    { id: 'H_MIX_009', description: 'Thắng 1 ván Caro (AI Cấp 10+)', type: 'caro_win', target: 1, reward: 30, penalty: 0, durationHours: 1.5 },
    { id: 'H_MIX_010', description: 'Hoàn thành 1 bài Test (Khó) VÀ 1 màn Ghép Hình (Cấp 15+)', type: 'submit_test', target: 1, reward: 60, penalty: 0, durationHours: 2 }, // Cần logic AND
];

// (Tính năng cũ)
async function createAdminAccount() {
    try {
        const adminUsername = 'Admin';
        const adminPassword = 'Quoc2007@';
        const existingAdmin = await db.get('SELECT * FROM users WHERE username = ?', adminUsername);
        
        if (!existingAdmin) {
            console.log(`[Admin] Tài khoản ${adminUsername} không tồn tại. Đang tạo...`);
            const hashedPassword = await bcrypt.hash(adminPassword, saltRounds);
            await db.run(
                'INSERT INTO users (username, password, role) VALUES (?, ?, ?)',
                adminUsername, hashedPassword, 'admin'
            );
            console.log(`[Admin] Đã tạo tài khoản ${adminUsername} thành công.`);
        } else {
            console.log(`[Admin] Tài khoản ${adminUsername} đã tồn tại.`);
        }
    } catch (err) {
        console.error('[Admin] Lỗi khi tạo tài khoản Admin:', err.message);
    }
}

// (Tính năng cũ - đã nâng cấp với tất cả các bảng)
(async () => {
    try {
        db = await open({
            filename: './database.db',
            driver: sqlite3.Database
        });
        console.log('[Database] Đã kết nối thành công với SQLite.');
        
        // Bảng User (cũ)
        await db.exec(`
            CREATE TABLE IF NOT EXISTS users (
                username TEXT PRIMARY KEY,
                password TEXT NOT NULL,
                role TEXT NOT NULL,
                parentCode TEXT,
                parent TEXT,
                children TEXT,
                history TEXT,
                score INTEGER DEFAULT 0,
                chessLevel INTEGER DEFAULT 1,
                caroLevel INTEGER DEFAULT 1,
                memoryLevel INTEGER DEFAULT 1,
                crosswordLevel INTEGER DEFAULT 1,
                speechLevel INTEGER DEFAULT 1,
                englishSpeechLevel INTEGER DEFAULT 1, -- <<< ĐÃ THÊM
                playtimeLimitMinutes INTEGER DEFAULT 0, 
                playtimeUsedToday INTEGER DEFAULT 0,
                lastActiveDate TEXT,
                isSuspended INTEGER DEFAULT 0 -- 0 = false, 1 = true
            );
        `);
        
        // Bảng 1 - Định nghĩa Nhiệm Vụ (Mới)
        await db.exec(`
            CREATE TABLE IF NOT EXISTS quest_definitions (
                quest_id TEXT PRIMARY KEY,
                description TEXT,
                type TEXT, -- (vd: 'chess_win', 'submit_test')
                target_count INTEGER DEFAULT 1,
                reward_points INTEGER DEFAULT 0,
                penalty_points INTEGER DEFAULT 0,
                duration_hours INTEGER DEFAULT 24
            );
        `);
        
        // Bảng 2 - Nhiệm Vụ Của User (Mới)
        await db.exec(`
            CREATE TABLE IF NOT EXISTS user_quests (
                user_quest_id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                quest_id TEXT NOT NULL,
                assigned_at INTEGER,
                expires_at INTEGER, -- Thời điểm hết hạn (timestamp)
                status TEXT DEFAULT 'active', -- 'active', 'completed', 'failed'
                progress INTEGER DEFAULT 0,
                FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE,
                FOREIGN KEY (quest_id) REFERENCES quest_definitions(quest_id)
            );
        `);
        
        // Nạp các nhiệm vụ gốc vào DB (nếu chưa có)
        const questDefs = await db.all('SELECT quest_id FROM quest_definitions');
        if (questDefs.length === 0) {
            console.log('[Database] Đang nạp danh sách Nhiệm Vụ Gốc...');
            const stmt = await db.prepare('INSERT INTO quest_definitions (quest_id, description, type, target_count, reward_points, penalty_points, duration_hours) VALUES (?, ?, ?, ?, ?, ?, ?)');
            for (const quest of MASTER_QUEST_LIST) {
                await stmt.run(quest.id, quest.description, quest.type, quest.target, quest.reward, quest.penalty, quest.durationHours);
            }
            await stmt.finalize();
        }

        await createAdminAccount();

    } catch (err) {
        console.error('[Database] Lỗi khi kết nối SQLite:', err.message);
    }
})();


// =================================================================
// --- MIDDLEWARE (Bảo trì) ---
// =================================================================

// (Tính năng mới - check bảo trì toàn cục)
const maintenanceCheck = (req, res, next) => {
    if (!maintenanceMode) {
        return next(); // Không bảo trì, cho qua
    }

    const allowedPaths = [
        '/api/login',
        '/api/admin', // Bất kỳ đường dẫn nào bắt đầu bằng /api/admin
        '/admin-panel.html',
        '/api/maintenance-status' 
    ];

    if (req.session.user && req.session.user.role === 'admin') {
        return next(); // Admin được làm mọi thứ
    }

    for (const path of allowedPaths) {
        if (req.path.startsWith(path)) {
            return next(); // Cho phép truy cập (vd: trang login)
        }
    }

    // Nếu không, chặn tất cả
    res.status(503).json({ 
        message: 'Hệ thống đang bảo trì. Vui lòng quay lại sau.', 
        code: 'MAINTENANCE' 
    });
};

app.use(maintenanceCheck); // ÁP DỤNG CHO MỌI API

// =================================================================
// --- API ROUTES (Tất cả tính năng cũ + nâng cấp) ---
// =================================================================

// (Tính năng cũ - đã nâng cấp với check khóa/thời gian)
const requireLogin = async (req, res, next) => {
    if (!req.session.user) {
        return res.status(401).json({ message: 'Yêu cầu đăng nhập.' });
    }

    if (req.session.user.role === 'child' || req.session.user.role === 'parent') {
        try {
            const user = await db.get('SELECT playtimeLimitMinutes, playtimeUsedToday, lastActiveDate, isSuspended FROM users WHERE username = ?', req.session.user.username);
            if (!user) {
                return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
            }

            // 1. Kiểm tra Khóa
            if (user.isSuspended === 1) {
                return res.status(403).json({ message: 'Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ Admin.', code: 'ACCOUNT_SUSPENDED' });
            }

            // 2. Kiểm tra Thời gian (chỉ cho child)
            if (req.session.user.role === 'child') {
                const todayString = new Date().toDateString();
                if (user.lastActiveDate !== todayString) {
                    await db.run('UPDATE users SET playtimeUsedToday = 0, lastActiveDate = ? WHERE username = ?', todayString, req.session.user.username);
                    user.playtimeUsedToday = 0; // Reset
                }
                if (user.playtimeLimitMinutes > 0 && user.playtimeUsedToday >= user.playtimeLimitMinutes) {
                    console.warn(`[Playtime] ${req.session.user.username} đã hết thời gian chơi.`);
                    return res.status(403).json({ 
                        message: 'Bạn đã hết thời gian chơi hôm nay. Hãy quay lại vào ngày mai nhé!',
                        code: 'PLAYTIME_LIMIT_EXCEEDED'
                    });
                }
            }
            
            next();
        } catch (err) {
            console.error('[Middleware] Lỗi kiểm tra:', err);
            res.status(500).json({ message: 'Lỗi server khi kiểm tra tài khoản.' });
        }
    } else {
        next(); // Admin được bỏ qua
    }
};

// (Tính năng cũ)
const requireAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.role === 'admin') {
        next();
    } else {
        res.status(403).json({ message: 'Truy cập bị cấm. Yêu cầu quyền Admin.' });
    }
};

// (Tính năng cũ - Đăng ký Phụ huynh)
app.post('/api/register/parent', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password || username.length < 3 || password.length < 3) {
        return res.status(400).json({ message: 'Tên và mật khẩu phải có ít nhất 3 ký tự.' });
    }
    try {
        const existing = await db.get('SELECT * FROM users WHERE username = ?', username);
        if (existing) {
            return res.status(400).json({ message: 'Tên đăng nhập đã tồn tại.' });
        }
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        const parentCode = `PH${Date.now()}`;
        await db.run(
            'INSERT INTO users (username, password, role, parentCode, children) VALUES (?, ?, ?, ?, ?)',
            username, hashedPassword, 'parent', parentCode, JSON.stringify([])
        );
        console.log('[Auth] Phụ huynh mới:', username);
        res.status(201).json({ message: `Đăng ký thành công! Mã kết nối của bạn là: <strong>${parentCode}</strong>. Hãy đưa mã này cho con bạn.` });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server khi đăng ký.' });
    }
});

// (Tính năng cũ - Đăng ký Trẻ em, đã nâng cấp)
app.post('/api/register/child', async (req, res) => {
    const { username, password, parentCode } = req.body;
    if (!username || !password || !parentCode || username.length < 3 || password.length < 3) {
        return res.status(400).json({ message: 'Vui lòng nhập đầy đủ thông tin (tối thiểu 3 ký tự mỗi trường).' });
    }
    try {
        const parent = await db.get('SELECT * FROM users WHERE role = ? AND parentCode = ?', 'parent', parentCode);
        if (!parent) return res.status(400).json({ message: 'Mã kết nối của phụ huynh không hợp lệ.' });
        const existing = await db.get('SELECT * FROM users WHERE username = ?', username);
        if (existing) return res.status(400).json({ message: 'Tên đăng nhập đã tồn tại.' });
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        
        // Cần thêm englishSpeechLevel vào đây
        await db.run(
            'INSERT INTO users (username, password, role, parent, history, score, chessLevel, caroLevel, memoryLevel, crosswordLevel, speechLevel, englishSpeechLevel, playtimeLimitMinutes, playtimeUsedToday, lastActiveDate, isSuspended) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            username, hashedPassword, 'child', parent.username, JSON.stringify([]), 0, 1, 1, 1, 1, 1, 1, 0, 0, new Date().toDateString(), 0
        );
        
        let children = JSON.parse(parent.children || '[]');
        children.push(username);
        await db.run('UPDATE users SET children = ? WHERE username = ?', JSON.stringify(children), parent.username);
        console.log(`[Auth] Bé mới: ${username} -> ${parent.username}`);
        res.status(201).json({ message: 'Tài khoản của bé đã được tạo thành công!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Lỗi server khi đăng ký.' });
    }
});

// (Tính năng cũ - Đăng nhập, đã nâng cấp)
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const user = await db.get('SELECT * FROM users WHERE username = ?', username);
        if (!user || !await bcrypt.compare(password, user.password)) {
            return res.status(401).json({ message: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
        }
        
        // Check bảo trì
        if (maintenanceMode && user.role !== 'admin') {
            return res.status(503).json({ message: 'Hệ thống đang bảo trì. Chỉ Admin có thể đăng nhập.' });
        }

        // Check khóa
        if (user.isSuspended === 1 && user.role !== 'admin') {
             return res.status(403).json({ message: 'Tài khoản này đã bị tạm khóa. Vui lòng liên hệ Admin.' });
        }

        // Check reset playtime
        if (user.role === 'child') {
            const todayString = new Date().toDateString();
            if (user.lastActiveDate !== todayString) {
                await db.run('UPDATE users SET playtimeUsedToday = 0, lastActiveDate = ? WHERE username = ?', todayString, user.username);
                console.log(`[Playtime] Reset thời gian chơi cho ${user.username}.`);
            }
        }
        
        req.session.user = { username: user.username, role: user.role };
        console.log('[Auth] Đăng nhập:', username);
        res.json({ message: 'Đăng nhập thành công!', user: { username: user.username, role: user.role } });
    } catch (err) {
         res.status(500).json({ message: 'Lỗi server khi đăng nhập.' });
    }
});

// (Tính năng cũ)
app.get('/api/me', (req, res) => {
    if (req.session.user) {
        res.json(req.session.user);
    } else {
        res.status(401).json({ message: 'Chưa đăng nhập.' });
    }
});
// (Tính năng cũ)
app.post('/api/logout', (req, res) => {
    const username = req.session.user?.username;
    req.session.destroy(err => {
        if (err) { return res.status(500).json({ message: 'Không thể đăng xuất.' }); }
        console.log('[Auth] Đăng xuất:', username);
        res.clearCookie('connect.sid');
        res.json({ message: "Đăng xuất thành công" });
    });
});

// (Tính năng cũ - Heartbeat)
app.post('/api/user/heartbeat', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'child') {
        return res.json({ status: 'ignored' }); 
    }

    try {
        const username = req.session.user.username;
        const user = await db.get('SELECT playtimeLimitMinutes, playtimeUsedToday, lastActiveDate FROM users WHERE username = ?', username);
        if (!user) return res.status(404).json({ message: 'Không tìm thấy user.' });

        const todayString = new Date().toDateString();
        let currentPlaytime = user.playtimeUsedToday;

        if (user.lastActiveDate !== todayString) {
            currentPlaytime = 0; 
        }
        
        currentPlaytime += 1; 

        await db.run(
            'UPDATE users SET playtimeUsedToday = ?, lastActiveDate = ? WHERE username = ?',
            currentPlaytime, todayString, username
        );

        if (user.playtimeLimitMinutes > 0 && currentPlaytime >= user.playtimeLimitMinutes) {
            console.warn(`[Playtime] ${username} VỪA HẾT thời gian chơi.`);
            return res.json({ 
                status: 'limit_exceeded',
                message: 'Bạn đã hết thời gian chơi hôm nay. Hãy quay lại vào ngày mai nhé!'
            });
        }
        
        res.json({ status: 'ok', timeUsed: currentPlaytime });
    } catch (err) {
        console.error('[Heartbeat] Lỗi:', err.message);
        res.status(500).json({ message: 'Lỗi server heartbeat.' });
    }
});

// (Tính năng cũ - Dashboard Phụ huynh)
app.get('/api/parent/dashboard', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'parent') {
        return res.status(403).json({ message: 'Không có quyền truy cập.' });
    }
    try {
        const parent = await db.get('SELECT * FROM users WHERE username = ?', req.session.user.username);
        if (!parent) return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
        const childrenUsernames = JSON.parse(parent.children || '[]');
        if (childrenUsernames.length === 0) {
            return res.json({ parentCode: parent.parentCode, children: [] });
        }
        const placeholders = childrenUsernames.map(() => '?').join(',');
        
        const childrenData = await db.all(
            `SELECT username, history, score, playtimeLimitMinutes, playtimeUsedToday 
             FROM users WHERE username IN (${placeholders})`,
            ...childrenUsernames
        );

        const childrenWithParsedHistory = childrenData.map(child => ({
            username: child.username,
            score: child.score,
            history: JSON.parse(child.history || '[]'),
            playtimeLimitMinutes: child.playtimeLimitMinutes,
            playtimeUsedToday: child.playtimeUsedToday
        }));
        res.json({ parentCode: parent.parentCode, children: childrenWithParsedHistory });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server khi lấy dashboard.' });
    }
});

// (Tính năng cũ - ĐÃ ĐƯỢC SỬA)
app.get('/api/user/progress', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        if (req.session.user.role === 'admin') {
            return res.json({ score: 0, chessLevel: 99, caroLevel: 99, memoryLevel: 99, crosswordLevel: 99, speechLevel: 99, englishSpeechLevel: 99 });
        }
        return res.status(403).json({ message: 'Chỉ tài khoản của bé mới có cấp độ.' });
    }
    try {
        const user = await db.get(
            // <<< ĐÃ SỬA DÒNG NÀY
            'SELECT score, chessLevel, caroLevel, memoryLevel, crosswordLevel, speechLevel, englishSpeechLevel FROM users WHERE username = ?',
            req.session.user.username
        );
        if (!user) {
            return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
        }
        res.json({
            score: user.score,
            chessLevel: user.chessLevel,
            caroLevel: user.caroLevel,
            memoryLevel: user.memoryLevel,
            crosswordLevel: user.crosswordLevel,
            speechLevel: user.speechLevel,
            englishSpeechLevel: user.englishSpeechLevel // <<< ĐÃ THÊM DÒNG NÀY
        });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server khi lấy tiến độ.' });
    }
});

// (Tính năng mới - Helper cho Nhiệm vụ)
async function updateQuestProgress(username, actionType, amount = 1) {
    if (!db) return;
    try {
        const now = Date.now();
        // 1. Tìm nhiệm vụ active, chưa hết hạn, khớp với hành động
        const quests = await db.all(
            `SELECT uq.*, qd.target_count, qd.reward_points, qd.description
             FROM user_quests uq
             JOIN quest_definitions qd ON uq.quest_id = qd.quest_id
             WHERE uq.username = ? AND qd.type = ? AND uq.status = 'active' AND uq.expires_at > ?`,
            username, actionType, now
        );

        if (quests.length === 0) {
            return; // Không có nhiệm vụ này
        }

        for (const quest of quests) {
            // (Đã check, không cần check lại)
            // if (quest.status !== 'active' || quest.expires_at < now) continue;

            const newProgress = quest.progress + amount;
            
            if (newProgress >= quest.target_count) {
                // Hoàn thành!
                await db.run(
                    'UPDATE user_quests SET status = ?, progress = ? WHERE user_quest_id = ?',
                    'completed', newProgress, quest.user_quest_id
                );
                // Cộng điểm thưởng
                await addScoreToUser(username, quest.reward_points, `Hoàn thành NV: ${quest.description}`);
                
            } else {
                // Chỉ cập nhật tiến độ
                await db.run(
                    'UPDATE user_quests SET progress = ? WHERE user_quest_id = ?',
                    newProgress, quest.user_quest_id
                );
            }
        }
    } catch (err) {
        console.error(`[Quest] Lỗi khi cập nhật tiến độ cho ${username}:`, err.message);
    }
}

// (Tính năng cũ - API Bài kiểm tra)
app.get('/api/test', requireLogin, (req, res) => {
    const { subject, grade, difficulty } = req.query;
    if (!subject || !grade || !difficulty) {
        return res.status(400).json({ message: 'Vui lòng chọn đủ môn, lớp và độ khó.' });
    }
    const allQuestions = tests[subject]?.[`grade${grade}`]?.[difficulty];
    if (!allQuestions || allQuestions.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy bộ đề cho lựa chọn này.' });
    }
    const formattedQuestions = allQuestions.map(item => ({ id: item.id, question: item.q, options: item.a }));
    const shuffled = [...formattedQuestions].sort(() => 0.5 - Math.random());
    const selectedQuestions = shuffled.slice(0, 10);
    req.session.currentTestAnswers = {};
    req.session.currentTestDifficulty = difficulty; 
    allQuestions.forEach(q => {
        if (selectedQuestions.find(sq => sq.id === q.id)) {
            req.session.currentTestAnswers[q.id] = q.correct;
        }
    });
    res.json(selectedQuestions);
});


// (Tính năng cũ - Nộp bài, ĐÃ CÂN BẰNG LẠI)
app.post('/api/submit-test', requireLogin, async (req, res) => {
    const { answers: userAnswers, activity, timeTaken } = req.body;
    const correctAnswers = req.session.currentTestAnswers;
    const difficulty = req.session.currentTestDifficulty || 'easy';
    const MAX_TIME = 600; 
    
    if (!correctAnswers) {
        return res.status(400).json({ message: 'Không có bài kiểm tra nào đang diễn ra.' });
    }

    // --- LOGIC CÂN BẰNG ĐIỂM MỚI ---

    let score = 0; // Số câu đúng (vd: 8)
    Object.keys(userAnswers).forEach(id => { if (userAnswers[id] === correctAnswers[id]) score++; });

    let totalPoints = 0;
    let pointsMessage = ""; // Dùng cho lịch sử hoạt động
    let resultMessage = ""; // Dùng cho thông báo kết quả

    if (score >= 6) {
        // --- ĐẠT YÊU CẦU (>= 6/10) ---

        // 1. Tính điểm cơ bản (Đã giảm)
        let pointsMultiplier = 5; // Gốc: 10
        if (difficulty === 'medium') pointsMultiplier = 8; // Gốc: 15
        if (difficulty === 'hard') pointsMultiplier = 12; // Gốc: 20
        const points = score * pointsMultiplier;
        
        // 2. Tính điểm thưởng thời gian (Đã giảm mạnh)
        let bonusPoints = 0;
        if (timeTaken >= 0 && timeTaken < MAX_TIME) {
            // Gốc: (MAX_TIME - timeTaken)
            // Mới: Chia cho 10 để giảm mạnh điểm thưởng
            bonusPoints = Math.max(0, Math.floor((MAX_TIME - timeTaken) / 10)); 
        }
        
        totalPoints = points + bonusPoints;
        pointsMessage = `(Đúng ${score}/10, +${points} điểm, +${bonusPoints} điểm thời gian)`;
        resultMessage = `Bạn đã trả lời đúng ${score}/10 câu! Bạn nhận được ${points} điểm và ${bonusPoints} điểm thưởng thời gian. Tổng cộng: ${totalPoints} điểm.`;

    } else {
        // --- KHÔNG ĐẠT YÊU CẦU (< 6/10) ---
        
        // 1. Tính điểm phạt
        let penaltyPoints = -10; // Phạt
        if (difficulty === 'medium') penaltyPoints = -20;
        if (difficulty === 'hard') penaltyPoints = -30;
        
        totalPoints = penaltyPoints;
        pointsMessage = `(Đúng ${score}/10, ${penaltyPoints} điểm phạt)`;
        resultMessage = `Bạn chỉ đúng ${score}/10 câu. Cố gắng chưa đủ! Bạn bị trừ ${Math.abs(totalPoints)} điểm.`;
    }

    // --- Cập nhật điểm và gửi kết quả ---

    if (req.session.user.role === 'child' && totalPoints !== 0) { // totalPoints có thể âm
        try {
            const activityString = `${activity} ${pointsMessage}`; 
            
            await addScoreToUser(
                req.session.user.username, 
                totalPoints, 
                activityString 
            );
            
            // Chỉ cập nhật tiến độ nhiệm vụ nếu làm tốt (điểm > 0)
            if (totalPoints > 0) {
                // (Bạn có thể thêm logic cho nv 'submit_test_perfect' (10/10) ở đây)
                await updateQuestProgress(req.session.user.username, 'submit_test', 1);
            }
            
        } catch (err) {
            return res.status(500).json({ message: 'Lỗi khi cập nhật điểm.' });
        }
    } else if (req.session.user.role !== 'child') {
        resultMessage = `Bạn đã trả lời đúng ${score}/10 câu. (Tài khoản Admin/PH không tính điểm).`;
    }
    
    delete req.session.currentTestAnswers;
    delete req.session.currentTestDifficulty;
    
    // Gửi thông báo đã tùy chỉnh (resultMessage)
    res.json({ score, pointsAwarded: totalPoints, message: resultMessage });
});


// (Tính năng cũ - Thắng Caro, đã nâng cấp)
app.post('/api/game/caro-win', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        return res.status(403).json({ message: 'Tài khoản không hợp lệ.' });
    }
    const { type, level } = req.body;
    const username = req.session.user.username;
    let points = 0;
    let activity = '';
    let shouldLevelUp = false;
    if (type === 'online') {
        points = 25;
        activity = 'Thắng Cờ Caro online';
    } else if (type === 'ai' && level > 0 && level <= 60) {
        points = level * 10;
        activity = `Thắng Cờ Caro máy cấp ${level}`;
        shouldLevelUp = true;
    } else if (type === 'opponentLeft') {
        points = 15;
        activity = 'Thắng Cờ Caro (đối thủ thoát)';
    }
    if (points > 0) {
        try {
            let pointsAwarded = 0;
            if (shouldLevelUp) {
                const user = await db.get('SELECT caroLevel FROM users WHERE username = ?', username);
                if (user && user.caroLevel == level && user.caroLevel < 60) {
                    const newLevel = user.caroLevel + 1;
                    await db.run('UPDATE users SET caroLevel = ? WHERE username = ?', newLevel, username);
                    console.log(`[LevelUp] ${username} đã lên cấp Caro ${newLevel}!`);
                }
            }
            
            const questActivityType = 'caro_win';
            await addScoreToUser(username, points, activity);
            pointsAwarded = points;
            await updateQuestProgress(username, questActivityType, 1);
            
            res.json({ success: true, pointsAdded: pointsAwarded });
        } catch (err) {
            res.status(500).json({ message: 'Lỗi khi cập nhật điểm/cấp độ.' });
        }
    } else {
        res.status(400).json({ message: 'Loại chiến thắng không hợp lệ.' });
    }
});

// (Tính năng cũ - Thắng Cờ Vua, đã nâng cấp)
app.post('/api/game/chess-win', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        return res.status(403).json({ message: 'Tài khoản không hợp lệ.' });
    }
    const { type, level } = req.body;
    const username = req.session.user.username;
    let points = 0;
    let activity = '';
    let shouldLevelUp = false;
    if (type === 'online') {
        points = 50;
        activity = 'Thắng Cờ Vua online';
    } else if (type === 'ai' && level > 0 && level <= 60) {
        points = level * 10; 
        activity = `Thắng Cờ Vua máy cấp ${level}`;
        shouldLevelUp = true;
    } else if (type === 'opponentLeft') {
        points = 25;
        activity = 'Thắng Cờ Vua (đối thủ thoát)';
    }
    if (points > 0) {
        try {
            let pointsAwarded = 0;
            if (shouldLevelUp) {
                const user = await db.get('SELECT chessLevel FROM users WHERE username = ?', username);
                if (user && user.chessLevel == level && user.chessLevel < 60) {
                    const newLevel = user.chessLevel + 1;
                    await db.run('UPDATE users SET chessLevel = ? WHERE username = ?', newLevel, username);
                    console.log(`[LevelUp] ${username} đã lên cấp Cờ Vua ${newLevel}!`);
                }
            }
            
            const questActivityType = 'chess_win';
            await addScoreToUser(username, points, activity);
            pointsAwarded = points;
            await updateQuestProgress(username, questActivityType, 1);
            
            res.json({ success: true, pointsAdded: pointsAwarded });
        } catch (err) {
            res.status(500).json({ message: 'Lỗi khi cập nhật điểm/cấp độ.' });
        }
    } else {
        res.status(400).json({ message: 'Loại chiến thắng không hợp lệ.' });
    }
});

// (Tính năng cũ - Thắng Ghép Hình, đã nâng cấp)
app.post('/api/game/memory-win', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        return res.status(403).json({ message: 'Tài khoản không hợp lệ.' });
    }
    const { level, time } = req.body;
    const username = req.session.user.username;
    if (!level || level < 1 || level > 60 || time === undefined) {
         return res.status(400).json({ message: 'Dữ liệu thắng không hợp lệ.' });
    }
    const points = (level * 5) + Math.max(0, time);
    const activity = `Hoàn thành Ghép Hình cấp ${level}`;
    try {
        let pointsAwarded = 0;
        const user = await db.get('SELECT memoryLevel FROM users WHERE username = ?', username);
        if (user && user.memoryLevel == level && user.memoryLevel < 60) {
            const newLevel = user.memoryLevel + 1;
            await db.run('UPDATE users SET memoryLevel = ? WHERE username = ?', newLevel, username);
            console.log(`[LevelUp] ${username} đã lên cấp Ghép Hình ${newLevel}!`);
        }
        
        const questActivityType = 'memory_win';
        await addScoreToUser(username, points, activity);
        pointsAwarded = points;
        await updateQuestProgress(username, questActivityType, 1);
        
        res.json({ success: true, pointsAdded: pointsAwarded });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi khi cập nhật điểm/cấp độ.' });
    }
});

// (Tính năng cũ - Thắng Luyện Nói)
app.post('/api/game/speech-win', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        return res.status(403).json({ message: 'Tài khoản không hợp lệ.' });
    }
    const { level, score } = req.body;
    const username = req.session.user.username;
    if (!level || level < 1 || level > 30 || !score || score <= 9.2) {
         return res.status(400).json({ message: 'Dữ liệu thắng không hợp lệ (điểm < 9.2).' });
    }
    const points = (level <= 10) ? (level * 20) : (level * 50);
    const activity = `Hoàn thành Luyện Nói cấp ${level} (Điểm: ${score})`;
    try {
        let pointsAwarded = 0;
        const user = await db.get('SELECT speechLevel FROM users WHERE username = ?', username);
        if (user && user.speechLevel == level && user.speechLevel < 30) {
            const newLevel = user.speechLevel + 1;
            await db.run('UPDATE users SET speechLevel = ? WHERE username = ?', newLevel, username);
            console.log(`[LevelUp] ${username} đã lên cấp Luyện Nói ${newLevel}!`);
            await addScoreToUser(username, points, activity);
            pointsAwarded = points;
            // Cập nhật nhiệm vụ
            await updateQuestProgress(username, 'speech_win', 1);
        }
        res.json({ success: true, pointsAdded: pointsAwarded });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi khi cập nhật điểm/cấp độ.' });
    }
});

// <<< BẮT ĐẦU API MỚI ĐƯỢC THÊM >>>
app.post('/api/game/english-speech-win', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        return res.status(403).json({ message: 'Tài khoản không hợp lệ.' });
    }
    const { level, score } = req.body;
    const username = req.session.user.username;
    
    // ĐỔI TỔNG CẤP ĐỘ TỪ 30 THÀNH 100 (5 lớp * 20 cấp)
    if (!level || level < 1 || level > 100 || !score || score <= 9.2) { 
         return res.status(400).json({ message: 'Dữ liệu thắng không hợp lệ (điểm < 9.2).' });
    }
    
    // TÍNH ĐIỂM
    const points = (level <= 20) ? (level * 10) : (level * 20); // Điểm tăng theo độ khó
    const activity = `Hoàn thành Luyện Nói Tiếng Anh cấp ${level} (Điểm: ${score})`;
    
    try {
        let pointsAwarded = 0;
        // THAY ĐỔI BIẾN CHÍNH
        const user = await db.get('SELECT englishSpeechLevel FROM users WHERE username = ?', username);
        
        // ĐỔI TỔNG CẤP ĐỘ TỪ 30 THÀNH 100
        if (user && user.englishSpeechLevel == level && user.englishSpeechLevel < 100) { 
            const newLevel = user.englishSpeechLevel + 1;
            // THAY ĐỔI CỘT TRONG DATABASE
            await db.run('UPDATE users SET englishSpeechLevel = ? WHERE username = ?', newLevel, username);
            console.log(`[LevelUp] ${username} đã lên cấp Luyện Nói TIẾNG ANH ${newLevel}!`);
            await addScoreToUser(username, points, activity);
            pointsAwarded = points;
            
            // (Tùy chọn) Cập nhật nhiệm vụ Tiếng Anh (nếu sau này bạn thêm)
            // await updateQuestProgress(username, 'english_speech_win', 1); 
        }
        res.json({ success: true, pointsAdded: pointsAwarded });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi khi cập nhật điểm/cấp độ.' });
    }
});
// <<< KẾT THÚC API MỚI ĐƯỢC THÊM >>>


// (Tính năng cũ - Thắng Ô Chữ)
app.post('/api/game/crossword-win', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        return res.status(403).json({ message: 'Tài khoản không hợp lệ.' });
    }
    const { level, hintsUsed } = req.body;
    const username = req.session.user.username;
    if (!level || level < 1 || level > 20 || hintsUsed === undefined || hintsUsed < 0) {
         return res.status(400).json({ message: 'Dữ liệu thắng không hợp lệ.' });
    }
    const basePoints = level * 15;
    const penalty = hintsUsed * 5;
    const points = Math.max(0, basePoints - penalty); 
    const activity = `Giải Ô Chữ cấp ${level} (dùng ${hintsUsed} gợi ý)`;
    try {
        let pointsAwarded = 0;
        const user = await db.get('SELECT crosswordLevel FROM users WHERE username = ?', username);
        if (user && user.crosswordLevel == level && user.crosswordLevel < 20) {
            const newLevel = user.crosswordLevel + 1;
            await db.run('UPDATE users SET crosswordLevel = ? WHERE username = ?', newLevel, username);
            console.log(`[LevelUp] ${username} đã lên cấp Ô Chữ ${newLevel}!`);
            if (points > 0) {
                await addScoreToUser(username, points, activity);
                pointsAwarded = points;
            }
        }
        
        // Cập nhật nhiệm vụ (bất kể có lên cấp hay không)
        await updateQuestProgress(username, 'crossword_win', 1);
        if (hintsUsed === 0) {
            await updateQuestProgress(username, 'crossword_win_no_hint', 1);
        }

        res.json({ success: true, pointsAdded: pointsAwarded });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi khi cập nhật điểm/cấp độ.' });
    }
});

// (Tính năng cũ - Bảng xếp hạng)
app.get('/api/leaderboard', async (req, res) => {
    try {
        const leaderboard = await db.all(
            "SELECT username, score FROM users WHERE role = 'child' ORDER BY score DESC LIMIT 10"
        );
        res.json(leaderboard);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi khi lấy bảng xếp hạng.' });
    }
});

// =================================================================
// --- BẮT ĐẦU PHẦN THAY THẾ: LOGIC GIAO NHIỆM VỤ MỚI ---
// =================================================================

// (Tính năng MỚI - Lấy Nhiệm Vụ - Logic "Theo Yêu Cầu")
app.get('/api/quests/my-quests', requireLogin, async (req, res) => {
    if (req.session.user.role !== 'child') {
        return res.json({ quests: [] });
    }
    
    const username = req.session.user.username;
    const now = Date.now();
    const NUM_QUESTS_TO_ASSIGN = 3; // Giao 3 nhiệm vụ mỗi lần
    
    try {
        // 1. KIỂM TRA NHIỆM VỤ HẾT HẠN (ĐỂ TRỪ ĐIỂM)
        const expiredQuests = await db.all(
            `SELECT uq.user_quest_id, qd.penalty_points, qd.description
             FROM user_quests uq
             JOIN quest_definitions qd ON uq.quest_id = qd.quest_id
             WHERE uq.username = ? AND uq.status = 'active' AND uq.expires_at < ?`,
            username, now
        );

        for (const quest of expiredQuests) {
            // Chỉ trừ điểm nếu > 0
            if (quest.penalty_points > 0) {
                 await addScoreToUser(username, -quest.penalty_points, `Thất bại NV: ${quest.description}`);
            }
            // Đánh dấu là thất bại
            await db.run('UPDATE user_quests SET status = ? WHERE user_quest_id = ?', 'failed', quest.user_quest_id);
            console.log(`[Quest] ${username} thất bại nhiệm vụ (ID: ${quest.user_quest_id}) do hết hạn.`);
        }

        // 2. KIỂM TRA XEM CÓ CẦN GIAO NHIỆM VỤ MỚI KHÔNG?
        // (Đây là logic MỚI: "Nếu không còn nhiệm vụ active nào, giao ngay cái mới")
        const activeQuests = await db.all(
            "SELECT * FROM user_quests WHERE username = ? AND status = 'active'",
             username
        );
        
        if (activeQuests.length === 0) {
            console.log(`[Quest] ${username} không còn NV. Giao ${NUM_QUESTS_TO_ASSIGN} nhiệm vụ mới.`);
            
            // Lấy TẤT CẢ định nghĩa nhiệm vụ (vì chúng ta sẽ lọc)
            const allQuestDefs = await db.all('SELECT * FROM quest_definitions');
            
            // Lấy ID các nhiệm vụ đã hoàn thành hoặc thất bại gần đây để tránh lặp lại
            const recentQuests = await db.all(
                "SELECT quest_id FROM user_quests WHERE username = ? AND (status = 'completed' OR status = 'failed') ORDER BY assigned_at DESC LIMIT 20",
                username
            );
            const recentQuestIds = recentQuests.map(q => q.quest_id);

            // Lọc ra các nhiệm vụ chưa làm gần đây
            const eligibleQuests = allQuestDefs.filter(q => !recentQuestIds.includes(q.quest_id));
            
            let finalQuestsToAssign;
            if (eligibleQuests.length >= NUM_QUESTS_TO_ASSIGN) {
                // Nếu có đủ, xáo trộn và lấy
                finalQuestsToAssign = [...eligibleQuests].sort(() => 0.5 - Math.random()).slice(0, NUM_QUESTS_TO_ASSIGN);
            } else {
                // Nếu không đủ (vd: user đã làm hết 100 NV), xáo trộn TẤT CẢ và lấy
                finalQuestsToAssign = [...allQuestDefs].sort(() => 0.5 - Math.random()).slice(0, NUM_QUESTS_TO_ASSIGN);
            }

            for (const questDef of finalQuestsToAssign) {
                await db.run(
                    'INSERT INTO user_quests (username, quest_id, assigned_at, expires_at, status, progress) VALUES (?, ?, ?, ?, ?, ?)',
                    username, questDef.quest_id, now, now + (questDef.duration_hours * 60 * 60 * 1000), 'active', 0
                );
            }
        }
        
        // 3. LẤY TẤT CẢ NHIỆM VỤ ACTIVE HIỆN TẠI (SAU KHI ĐÃ TẠO MỚI)
        const currentQuests = await db.all(
            `SELECT qd.description, qd.reward_points, qd.penalty_points, qd.target_count, uq.progress, uq.expires_at
             FROM user_quests uq
             JOIN quest_definitions qd ON uq.quest_id = qd.quest_id
             WHERE uq.username = ? AND uq.status = 'active'
             ORDER BY uq.expires_at ASC`,
            username
        );
        
        res.json({ quests: currentQuests });
        
    } catch (err) {
        console.error(`[Quest] Lỗi khi lấy nhiệm vụ cho ${username}:`, err.message);
        res.status(500).json({ message: 'Lỗi server khi tải nhiệm vụ.' });
    }
});

// =================================================================
// --- KẾT THÚC PHẦN THAY THẾ ---
// =================================================================


// =================================================================
// --- API CHO ADMIN (Tất cả tính năng cũ + mới) ---
// =================================================================

// (Tính năng cũ)
app.get('/admin-panel.html', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'admin-panel.html'));
});

// (Tính năng cũ - Lấy all users, đã nâng cấp)
app.get('/api/admin/all-users', requireAdmin, async (req, res) => {
    try {
        // Thêm cột isSuspended + englishSpeechLevel
        const users = await db.all("SELECT username, role, score, chessLevel, caroLevel, memoryLevel, crosswordLevel, speechLevel, englishSpeechLevel, playtimeLimitMinutes, playtimeUsedToday, parent, children, isSuspended FROM users WHERE role != 'admin' OR username = 'Admin'");
        res.json(users);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server khi lấy danh sách người dùng.' });
    }
});

// (Tính năng cũ - Cập nhật user, đã nâng cấp)
app.post('/api/admin/update-user', requireAdmin, async (req, res) => {
    const { 
        username, score, 
        chessLevel, caroLevel, memoryLevel, 
        crosswordLevel, speechLevel,
        englishSpeechLevel, // Thêm
        playtimeLimitMinutes 
    } = req.body;

    if (!username) {
        return res.status(400).json({ message: 'Thiếu username.' });
    }
    
    if (username === 'Admin' && playtimeLimitMinutes > 0) {
        return res.status(400).json({ message: 'Không thể đặt thời gian chơi cho Admin.' });
    }

    try {
        await db.run(
            `UPDATE users SET 
                score = ?, 
                chessLevel = ?, 
                caroLevel = ?, 
                memoryLevel = ?, 
                crosswordLevel = ?, 
                speechLevel = ?,
                englishSpeechLevel = ?, 
                playtimeLimitMinutes = ?
            WHERE username = ? AND (role = 'child' OR role = 'admin')`,
            [score, chessLevel, caroLevel, memoryLevel, crosswordLevel, speechLevel, englishSpeechLevel, playtimeLimitMinutes, username]
        );
        console.log(`[Admin] Tài khoản ${req.session.user.username} đã cập nhật ${username}.`);
        res.json({ message: 'Cập nhật thành công!' });
    } catch (err) {
        console.error("[Admin] Lỗi cập nhật:", err.message);
        res.status(500).json({ message: 'Lỗi server khi cập nhật.' });
    }
});

// (Tính năng cũ - Xóa user)
app.post('/api/admin/delete-user', requireAdmin, async (req, res) => {
    const { username, role } = req.body;
    if (!username || !role) {
        return res.status(400).json({ message: 'Thiếu thông tin user.' });
    }
    if (username === 'Admin') {
        return res.status(403).json({ message: 'Không thể xóa tài khoản Admin gốc.' });
    }

    try {
        if (role === 'child') {
            const child = await db.get('SELECT parent FROM users WHERE username = ?', username);
            if (child && child.parent) {
                const parent = await db.get('SELECT children FROM users WHERE username = ?', child.parent);
                if (parent) {
                    let childrenList = JSON.parse(parent.children || '[]');
                    childrenList = childrenList.filter(childName => childName !== username);
                    await db.run('UPDATE users SET children = ? WHERE username = ?', JSON.stringify(childrenList), child.parent);
                }
            }
            await db.run('DELETE FROM users WHERE username = ?', username);
            
        } else if (role === 'parent') {
            const parent = await db.get('SELECT children FROM users WHERE username = ?', username);
            if (parent) {
                const childrenList = JSON.parse(parent.children || '[]');
                if (childrenList.length > 0) {
                    const placeholders = childrenList.map(() => '?').join(',');
                    await db.run(`DELETE FROM users WHERE username IN (${placeholders})`, ...childrenList);
                }
            }
            await db.run('DELETE FROM users WHERE username = ?', username);
        }
        
        console.log(`[Admin] ${req.session.user.username} đã XÓA tài khoản ${username} (và các tài khoản con nếu có).`);
        res.json({ message: `Đã xóa thành công ${username}.` });
    } catch (err) {
        console.error("[Admin] Lỗi khi xóa:", err.message);
        res.status(500).json({ message: 'Lỗi server khi xóa.' });
    }
});

// (Tính năng cũ - Tạo user đơn)
app.post('/api/admin/create-user', requireAdmin, async (req, res) => {
    const { username, password, role, parentCode } = req.body;
    
    if (!username || !password || !role || username.length < 3 || password.length < 3) {
        return res.status(400).json({ message: 'Tên, mật khẩu (ít nhất 3 ký tự) và vai trò là bắt buộc.' });
    }
    
    try {
        const existing = await db.get('SELECT * FROM users WHERE username = ?', username);
        if (existing) {
            return res.status(400).json({ message: 'Tên đăng nhập đã tồn tại.' });
        }
        
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        
        if (role === 'parent') {
            const newParentCode = `PH${Date.now()}`;
            await db.run(
                'INSERT INTO users (username, password, role, parentCode, children, isSuspended) VALUES (?, ?, ?, ?, ?, ?)',
                username, hashedPassword, 'parent', newParentCode, JSON.stringify([]), 0
            );
            console.log(`[Admin] Đã tạo Phụ huynh mới: ${username}`);
            res.status(201).json({ message: 'Tạo tài khoản Phụ huynh thành công!' });
            
        } else if (role === 'child') {
            if (!parentCode) {
                return res.status(400).json({ message: 'Tạo tài khoản trẻ em cần có "Mã Phụ Huynh".' });
            }
            const parent = await db.get('SELECT * FROM users WHERE role = ? AND parentCode = ?', 'parent', parentCode);
            if (!parent) {
                return res.status(400).json({ message: 'Mã kết nối của phụ huynh không hợp lệ.' });
            }
            
            // Cần thêm englishSpeechLevel
            await db.run(
                'INSERT INTO users (username, password, role, parent, history, score, chessLevel, caroLevel, memoryLevel, crosswordLevel, speechLevel, englishSpeechLevel, playtimeLimitMinutes, playtimeUsedToday, lastActiveDate, isSuspended) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                username, hashedPassword, 'child', parent.username, JSON.stringify([]), 0, 1, 1, 1, 1, 1, 1, 0, 0, new Date().toDateString(), 0
            );
            
            let children = JSON.parse(parent.children || '[]');
            children.push(username);
            await db.run('UPDATE users SET children = ? WHERE username = ?', JSON.stringify(children), parent.username);
            console.log(`[Admin] Đã tạo Bé mới: ${username} -> ${parent.username}`);
            res.status(201).json({ message: 'Tài khoản của bé đã được tạo thành công!' });
            
        } else {
            return res.status(400).json({ message: 'Vai trò không hợp lệ.' });
        }
    } catch (err) {
        console.error("[Admin] Lỗi tạo user:", err);
        res.status(500).json({ message: 'Lỗi server khi tạo user.' });
    }
});

// (Tính năng cũ - Gửi thông báo riêng)
app.post('/api/admin/send-notification', requireAdmin, async (req, res) => {
    const { username, message } = req.body;
    if (!username || !message) {
        return res.status(400).json({ message: 'Thiếu username hoặc nội dung tin nhắn.' });
    }
    try {
        io.to(username).emit('adminNotification', {
            title: 'Thông báo từ Admin',
            message: message
        });
        console.log(`[Admin] ${req.session.user.username} đã gửi thông báo cho ${username}`);
        res.json({ message: 'Gửi thông báo thành công!' });
    } catch (err) {
        console.error("[Admin] Lỗi gửi thông báo:", err.message);
        res.status(500).json({ message: 'Lỗi server khi gửi thông báo.' });
    }
});

// (Tính năng cũ - Tạo hàng loạt cho 1 PH)
app.post('/api/admin/create-batch-users', requireAdmin, async (req, res) => {
    const { prefix, count, parentCode, startPassword } = req.body;
    const numCount = parseInt(count, 10);

    if (!prefix || !numCount || !parentCode || !startPassword) {
        return res.status(400).json({ message: 'Vui lòng nhập Tiền tố, Số lượng, Mã Phụ Huynh và Mật khẩu bắt đầu.' });
    }
    if (numCount > 1000) {
        return res.status(400).json({ message: 'Không thể tạo quá 1000 tài khoản một lúc.' });
    }

    try {
        const parent = await db.get('SELECT * FROM users WHERE role = ? AND parentCode = ?', 'parent', parentCode);
        if (!parent) {
            return res.status(404).json({ message: 'Mã Phụ Huynh không tồn tại.' });
        }

        let createdUsernames = [];
        let failedUsernames = [];

        for (let i = 1; i <= numCount; i++) {
            const username = `${prefix}${i}`;
            const password = `${startPassword}`; 

            const existing = await db.get('SELECT * FROM users WHERE username = ?', username);
            if (existing) {
                failedUsernames.push(username);
                continue; 
            }

            const hashedPassword = await bcrypt.hash(password, saltRounds);
            
            // Cần thêm englishSpeechLevel
            await db.run(
                'INSERT INTO users (username, password, role, parent, history, score, chessLevel, caroLevel, memoryLevel, crosswordLevel, speechLevel, englishSpeechLevel, playtimeLimitMinutes, playtimeUsedToday, lastActiveDate, isSuspended) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                username, hashedPassword, 'child', parent.username, JSON.stringify([]), 0, 1, 1, 1, 1, 1, 1, 0, 0, new Date().toDateString(), 0
            );
            
            createdUsernames.push(username);
        }

        if (createdUsernames.length > 0) {
            let currentChildren = JSON.parse(parent.children || '[]');
            const allChildren = currentChildren.concat(createdUsernames);
            await db.run('UPDATE users SET children = ? WHERE username = ?', JSON.stringify(allChildren), parent.username);
        }

        console.log(`[Admin] ${req.session.user.username} đã tạo ${createdUsernames.length} tài khoản bot.`);
        res.json({ 
            message: `Hoàn tất! Tạo thành công ${createdUsernames.length} tài khoản. Thất bại (đã tồn tại): ${failedUsernames.length} tài khoản.`
        });

    } catch (err) {
        console.error("[Admin] Lỗi tạo hàng loạt:", err.message);
        res.status(500).json({ message: 'Lỗi server khi tạo hàng loạt.' });
    }
});


// (Tính năng cũ - Tạo cặp PH/Trẻ em ngẫu nhiên)
app.post('/api/admin/create-random-batch', requireAdmin, async (req, res) => {
    let { count } = req.body;
    count = parseInt(count, 10);

    if (!count || count <= 0) {
        return res.status(400).json({ message: 'Số lượng phải là số dương.' });
    }
    if (count > 100) {
        return res.status(400).json({ message: 'Không thể tạo quá 100 cặp tài khoản một lúc. Vui lòng chạy nhiều lần.' });
    }

    try {
        const password = 'BotPassword123'; 
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        let createdPairs = 0;
        const baseTimestamp = Date.now();

        for (let i = 0; i < count; i++) {
            const timestamp = baseTimestamp + i; 
            const parentUsername = `BotParent_${timestamp}`;
            const parentCode = `PH_BOT_${timestamp}`;
            const childUsername = `BotChild_${timestamp}`;

            // 1. Tạo Parent
            await db.run(
                'INSERT INTO users (username, password, role, parentCode, children, isSuspended) VALUES (?, ?, ?, ?, ?, ?)',
                parentUsername, hashedPassword, 'parent', parentCode, JSON.stringify([childUsername]), 0
            );

            // 2. Tạo Child (Cần thêm englishSpeechLevel)
            await db.run(
                'INSERT INTO users (username, password, role, parent, history, score, chessLevel, caroLevel, memoryLevel, crosswordLevel, speechLevel, englishSpeechLevel, playtimeLimitMinutes, playtimeUsedToday, lastActiveDate, isSuspended) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                childUsername, hashedPassword, 'child', parentUsername, JSON.stringify([]), 0, 1, 1, 1, 1, 1, 1, 0, 0, new Date().toDateString(), 0
            );
            
            createdPairs++;
        }

        console.log(`[Admin] ${req.session.user.username} đã tạo ${createdPairs} cặp Bot (Parent+Child).`);
        res.json({ message: `Đã tạo thành công ${createdPairs} cặp tài khoản Bot (Parent + Child) với mật khẩu: ${password}` });

    } catch (err) {
        console.error("[Admin] Lỗi tạo bot ngẫu nhiên:", err.message);
        res.status(500).json({ message: 'Lỗi server khi tạo bot ngẫu nhiên.' });
    }
});


// (Tính năng cũ - Gửi Thông Báo Toàn Server)
app.post('/api/admin/broadcast', requireAdmin, async (req, res) => {
    const { message } = req.body;
    if (!message) {
        return res.status(400).json({ message: 'Tin nhắn không được rỗng.' });
    }
    try {
        io.emit('adminNotification', {
            title: 'Thông Báo Chung Từ Admin',
            message: message
        });
        console.log(`[Admin] ${req.session.user.username} đã gửi broadcast: ${message}`);
        res.json({ message: 'Đã gửi thông báo toàn server!' });
    } catch (err) {
        console.error("[Admin] Lỗi broadcast:", err.message);
        res.status(500).json({ message: 'Lỗi server khi gửi broadcast.' });
    }
});

// (Tính năng cũ - Khóa / Mở Khóa Tài Khoản)
app.post('/api/admin/toggle-suspend', requireAdmin, async (req, res) => {
    const { username } = req.body;
    if (!username) {
        return res.status(400).json({ message: 'Thiếu username.' });
    }
    if (username === 'Admin') {
        return res.status(400).json({ message: 'Không thể tự khóa tài khoản Admin.' });
    }

    try {
        const user = await db.get('SELECT isSuspended FROM users WHERE username = ?', username);
        if (!user) {
            return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
        }
        
        const newState = user.isSuspended === 1 ? 0 : 1;
        await db.run('UPDATE users SET isSuspended = ? WHERE username = ?', newState, username);
        
        const action = newState === 1 ? 'khóa' : 'mở khóa';
        console.log(`[Admin] ${req.session.user.username} đã ${action} tài khoản ${username}.`);
        
        if (newState === 1) {
            const socketsToKick = await io.in(username).fetchSockets();
            for (const socket of socketsToKick) {
                socket.emit('accountSuspended', { message: 'Tài khoản của bạn vừa bị Admin tạm khóa.' });
                socket.disconnect(true);
            }
        }
        
        res.json({ message: `Đã ${action} thành công tài khoản ${username}.`, isSuspended: newState });
    } catch (err) {
        console.error("[Admin] Lỗi khóa tài khoản:", err.message);
        res.status(500).json({ message: 'Lỗi server khi khóa tài khoản.' });
    }
});

// (Tính năng cũ - Reset Mật Khẩu)
app.post('/api/admin/reset-password', requireAdmin, async (req, res) => {
    const { username } = req.body;
    const newPassword = '123456'; 
    
    if (!username) {
        return res.status(400).json({ message: 'Thiếu username.' });
    }
    if (username === 'Admin') {
        return res.status(400).json({ message: 'Không thể reset mật khẩu của Admin từ đây.' });
    }

    try {
        const user = await db.get('SELECT username FROM users WHERE username = ?', username);
        if (!user) {
            return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
        }

        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
        await db.run('UPDATE users SET password = ? WHERE username = ?', hashedPassword, username);

        console.log(`[Admin] ${req.session.user.username} đã reset mật khẩu cho ${username}.`);
        res.json({ message: `Đã reset mật khẩu của ${username} thành công. Mật khẩu mới là: "${newPassword}"` });
    } catch (err) {
        console.error("[Admin] Lỗi reset mật khẩu:", err.message);
        res.status(500).json({ message: 'Lỗi server khi reset mật khẩu.' });
    }
});

// (Tính năng cũ - Lấy Trạng Thái Bảo Trì)
app.get('/api/admin/maintenance-status', requireAdmin, (req, res) => {
    res.json({ maintenanceMode });
});

// (Tính năng cũ - Bật/Tắt Bảo Trì)
app.post('/api/admin/maintenance-toggle', requireAdmin, (req, res) => {
    maintenanceMode = !maintenanceMode; // Đảo trạng thái

    if (maintenanceMode) {
        // Bật bảo trì
        io.emit('maintenanceModeOn', { message: 'Hệ thống bắt đầu bảo trì. Bạn sẽ bị đăng xuất.' });
        
        (async () => {
            try {
                const sockets = await io.fetchSockets();
                for (const socket of sockets) {
                    const session = socket.request.session;
                    if (session.user && session.user.role !== 'admin') {
                        socket.disconnect(true); // Đá user
                    }
                }
            } catch (e) {
                console.error("Lỗi khi đá user lúc bảo trì:", e);
            }
        })();
        
    } else {
        // Tắt bảo trì
        io.emit('maintenanceModeOff', { message: 'Hệ thống đã bảo trì xong! Vui lòng tải lại trang.' });
    }
    
    console.log(`[Admin] ${req.session.user.username} đã ${maintenanceMode ? 'BẬT' : 'TẮT'} chế độ bảo trì.`);
    res.json({ maintenanceMode });
});

// (Tính năng cũ - Chuyển Đổi Phụ Huynh)
app.post('/api/admin/transfer-child', requireAdmin, async (req, res) => {
    const { childUsername, newParentCode } = req.body;
    if (!childUsername || !newParentCode) {
        return res.status(400).json({ message: 'Thiếu tên Trẻ em hoặc Mã Phụ Huynh mới.' });
    }

    try {
        // 1. Tìm Phụ Huynh mới
        const newParent = await db.get('SELECT * FROM users WHERE parentCode = ? AND role = ?', newParentCode, 'parent');
        if (!newParent) {
            return res.status(404).json({ message: `Không tìm thấy Phụ Huynh với mã: ${newParentCode}` });
        }
        
        // 2. Tìm Trẻ và Phụ Huynh cũ
        const child = await db.get('SELECT * FROM users WHERE username = ? AND role = ?', childUsername, 'child');
        if (!child) {
            return res.status(404).json({ message: `Không tìm thấy tài khoản Trẻ em: ${childUsername}` });
        }
        
        const oldParentUsername = child.parent;
        if (oldParentUsername === newParent.username) {
            return res.status(400).json({ message: 'Trẻ em này đã thuộc về Phụ Huynh đó.' });
        }

        // 3. Xóa Trẻ khỏi Phụ Huynh cũ
        if (oldParentUsername) {
            const oldParent = await db.get('SELECT * FROM users WHERE username = ?', oldParentUsername);
            if (oldParent) {
                let oldChildrenList = JSON.parse(oldParent.children || '[]');
                oldChildrenList = oldChildrenList.filter(name => name !== childUsername);
                await db.run('UPDATE users SET children = ? WHERE username = ?', JSON.stringify(oldChildrenList), oldParentUsername);
            }
        }

        // 4. Thêm Trẻ vào Phụ Huynh mới
        let newChildrenList = JSON.parse(newParent.children || '[]');
        if (!newChildrenList.includes(childUsername)) {
            newChildrenList.push(childUsername);
        }
        await db.run('UPDATE users SET children = ? WHERE username = ?', JSON.stringify(newChildrenList), newParent.username);

        // 5. Cập nhật Trẻ
        await db.run('UPDATE users SET parent = ? WHERE username = ?', newParent.username, childUsername);

        console.log(`[Admin] ${req.session.user.username} đã chuyển ${childUsername} từ ${oldParentUsername} sang ${newParent.username}.`);
        res.json({ message: `Đã chuyển thành công ${childUsername} cho phụ huynh ${newParent.username}!` });

    } catch (err) {
        console.error("[Admin] Lỗi chuyển Phụ Huynh:", err.message);
        res.status(500).json({ message: 'Lỗi server khi chuyển đổi.' });
    }
});


// =================================================================
// --- LOGIC GAME REAL-TIME (SOCKET.IO) (Tất cả tính năng cũ + mới) ---
// =================================================================
io.on('connection', (socket) => {
    const session = socket.request.session;
    const username = session.user?.username || `Khách#${socket.id.slice(0, 4)}`;

    // Check bảo trì NGAY LẬP TỨC
    if (maintenanceMode && session.user?.role !== 'admin') {
        console.log(`[Socket] Đã chặn ${username} do chế độ bảo trì.`);
        socket.emit('maintenanceModeOn', { message: 'Hệ thống đang bảo trì.' });
        socket.disconnect(true);
        return; // Dừng xử lý kết nối này
    }
    
    console.log(`[+] Người chơi kết nối: ${username}`);
    
    if (session.user && session.user.username) {
        socket.join(session.user.username);
    }

    if (session.user && (session.user.role === 'child' || session.user.role === 'parent')) {
        (async () => {
            try {
                const user = await db.get('SELECT playtimeLimitMinutes, playtimeUsedToday, lastActiveDate, isSuspended FROM users WHERE username = ?', session.user.username);
                if (!user) {
                    socket.disconnect(true);
                    return;
                }
                // Check Khóa
                if (user.isSuspended === 1) {
                    socket.emit('accountSuspended', { message: 'Tài khoản của bạn đã bị tạm khóa.' });
                    socket.disconnect(true);
                    return;
                }
                // Check Thời gian (chỉ cho child)
                if (session.user.role === 'child') {
                    const todayString = new Date().toDateString();
                    let usedToday = user.playtimeUsedToday;
                    if (user.lastActiveDate !== todayString) {
                        usedToday = 0; 
                    }
                    if (user.playtimeLimitMinutes > 0 && usedToday >= user.playtimeLimitMinutes) {
                        console.warn(`[Playtime] ${username} kết nối socket nhưng đã hết giờ.`);
                        socket.emit('playtimeLimitExceeded');
                        socket.disconnect(true);
                    }
                }
            } catch (err) {
                console.error('[Socket Check] Lỗi:', err);
            }
        })();
    }
    
    // (Tính năng cũ - Tất cả logic game: 'findMatch', 'move', 'findMathMatch', 'submitAnswer', 'joinMonopolyLobby', 'startMonopolyGame', 'rollDice', 'buyProperty', 'payRent', 'buildHouse', 'jailAction', 'endTurn', 'sellHouse', 'mortgageProperty', 'unmortgageProperty', 'disconnecting')
    
    socket.on('findMatch', (gameType) => {
        if (isUserTimeLimited(socket)) return;
        if (!['chess', 'caro'].includes(gameType)) return;
        socket.data.gameType = gameType;
        if (waitingPlayers[gameType]) {
            const opponentSocket = waitingPlayers[gameType];
            waitingPlayers[gameType] = null;
            if (opponentSocket.id === socket.id) { waitingPlayers[gameType] = socket; return; }
            const roomName = `${gameType}_${socket.id.slice(0, 5)}`;
            socket.join(roomName);
            opponentSocket.join(roomName);
            gameRooms[roomName] = { type: gameType, players: [socket.id, opponentSocket.id] };
            io.to(socket.id).emit('matchFound', { room: roomName, role: 'w' });
            io.to(opponentSocket.id).emit('matchFound', { room: roomName, role: 'b' });
        } else {
            waitingPlayers[gameType] = socket;
            socket.emit('waitingForOpponent');
        }
    });

    socket.on('move', (data) => {
        if (isUserTimeLimited(socket)) return;
        if (data.room && gameRooms[data.room]) {
            socket.to(data.room).emit('opponentMove', data.move);
        }
    });

    socket.on('findMathMatch', ({ grade }) => {
        if (isUserTimeLimited(socket)) return;
        socket.data.grade = grade;
        if (mathWaitingPlayers[grade]) {
            const opponentSocket = mathWaitingPlayers[grade];
            delete mathWaitingPlayers[grade];
            if (opponentSocket.id === socket.id) { mathWaitingPlayers[grade] = socket; return; }
            const roomName = `math_${grade}_${socket.id.slice(0, 4)}`;
            socket.join(roomName);
            opponentSocket.join(roomName);
            const playersState = {
                [socket.id]: { score: 0, name: username },
                [opponentSocket.id]: { score: 0, name: opponentSocket.request.session.user?.username || `Khách#${opponentSocket.id.slice(0,4)}` }
            };
            gameRooms[roomName] = { type: 'math', grade, players: playersState, round: 0 };
            io.to(roomName).emit('matchFound', { room: roomName, players: playersState });
            startMathRound(roomName);
        } else {
            mathWaitingPlayers[grade] = socket;
            socket.emit('statusUpdate', { message: `Đang chờ đối thủ lớp ${grade}...` });
        }
    });
    
    socket.on('submitAnswer', ({ room, answer }) => {
        if (isUserTimeLimited(socket)) return;
        const roomState = gameRooms[room];
        if (!roomState || !roomState.players[socket.id] || roomState.players[socket.id].answered) return;
        roomState.players[socket.id].answered = true;
        
        let isCorrect = (answer == roomState.correctAnswer);
        if (isCorrect) {
            if (roomState.firstCorrect === null) { 
                roomState.firstCorrect = socket.id; 
                roomState.players[socket.id].score += 10; 
            }
        }
        socket.emit('answerResult', { isCorrect, correctAnswer: roomState.correctAnswer });
        const allAnswered = Object.values(roomState.players).every(p => p.answered);
        if (allAnswered) {
            io.to(room).emit('roundResult', { players: roomState.players });
            setTimeout(() => startMathRound(room), 2500);
        }
    });

    socket.on('joinMonopolyLobby', () => {
        if (isUserTimeLimited(socket)) return;
        let lobbyId = Object.keys(monopolyLobbies).find(id => monopolyLobbies[id].players.length < 8 && !monopolyLobbies[id].isStarted);
        if (!lobbyId) {
            lobbyId = `monopoly_${socket.id.slice(0, 5)}`;
            monopolyLobbies[lobbyId] = { players: [], hostId: socket.id, isStarted: false };
        }
        socket.join(lobbyId);
        socket.data.lobbyId = lobbyId;
        const lobby = monopolyLobbies[lobbyId];
        lobby.players.push({ id: socket.id, name: username });
        io.to(lobbyId).emit('lobbyUpdate', { players: lobby.players, hostId: lobby.hostId });
    });

    socket.on('startMonopolyGame', () => {
        if (isUserTimeLimited(socket)) return;
        const lobbyId = socket.data.lobbyId;
        const lobby = monopolyLobbies[lobbyId];
        if (lobby && lobby.hostId === socket.id && lobby.players.length >= 2) {
            lobby.isStarted = true;
            const initialState = monopolyLogic.createInitialState(lobby.players, lobbyId);
            gameRooms[lobbyId] = initialState;
            monopolyLogic.addEventLog(initialState, `Trò chơi bắt đầu với ${lobby.players.length} người chơi!`);
            io.to(lobbyId).emit('gameStart', initialState);
        }
    });
    
    socket.on('rollDice', ({ room }) => {
        if (isUserTimeLimited(socket)) return;
        const state = gameRooms[room];
        if (!state) return;
        const player = state.players[state.currentPlayerIndex];
        if (player.socketId !== socket.id || !player.active) return;
        const dice1 = Math.floor(Math.random() * 6) + 1;
        const dice2 = Math.floor(Math.random() * 6) + 1;
        const total = dice1 + dice2;
        const isDoubles = dice1 === dice2;
        if (player.inJail > 0) {
            monopolyLogic.addEventLog(state, `${player.name} đổ xúc xắc trong tù: ${dice1} và ${dice2}.`);
            if (isDoubles) {
                player.inJail = 0;
                monopolyLogic.addEventLog(state, `${player.name} ra tù nhờ đổ được mặt đôi!`);
                io.to(room).emit('diceRolled', { dice: [dice1, dice2], playerIndex: state.currentPlayerIndex, outOfJail: true });
                io.to(room).emit('stateUpdate', state);
            } else {
                player.inJail++;
                if (player.inJail > 3) {
                    monopolyLogic.addEventLog(state, `${player.name} ở tù quá 3 lượt, phải trả $50 để ra tù.`);
                    player.money -= 50;
                    player.inJail = 0;
                    if (monopolyLogic.checkBankruptcy(player, state)) { io.to(room).emit('stateUpdate', state); }
                } else {
                    monopolyLogic.addEventLog(state, `${player.name} chưa đổ được mặt đôi, vẫn ở trong tù.`);
                }
                const winnerCheck = monopolyLogic.endTurn(state);
                if (winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
                else { io.to(room).emit('stateUpdate', state); }
            }
            return;
        }
        if (isDoubles) {
            player.doublesCount++;
            if (player.doublesCount === 3) {
                monopolyLogic.addEventLog(state, `${player.name} đã đổ đôi 3 lần liên tiếp. Vào tù!`);
                monopolyLogic.goToJail(player, state);
                const winnerCheck = monopolyLogic.endTurn(state);
                if (winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
                else { io.to(room).emit('stateUpdate', state); }
                return;
            }
        } else {
            player.doublesCount = 0;
        }
        monopolyLogic.addEventLog(state, `${player.name} đổ được ${dice1} và ${dice2}, di chuyển ${total} bước.`);
        const oldPos = player.position;
        player.position = (player.position + total) % boardData.length;
        if (player.position < oldPos) {
            player.money += 200;
            monopolyLogic.addEventLog(state, `${player.name} đi qua ô Bắt Đầu và nhận $200.`);
        }
        io.to(room).emit('diceRolled', { dice: [dice1, dice2] });
        io.to(room).emit('stateUpdate', state);
        setTimeout(() => {
            const landedOn = boardData[player.position];
            const propertyState = state.board[player.position];
            let shouldEndTurn = true; 
            if (landedOn.type === 'go-to-jail') {
                monopolyLogic.goToJail(player, state);
            } else if (landedOn.type === 'chance' || landedOn.type === 'community') {
                const card = monopolyLogic.drawCard(landedOn.type, state);
                io.to(room).emit('showCard', { title: landedOn.type === 'chance' ? 'Cơ Hội' : 'Khí Vận', text: card.text });
                 if (player.inJail > 0) { shouldEndTurn = false; }
            } else if (landedOn.price && propertyState.owner === undefined) {
                io.to(socket.id).emit('offerBuyProperty', { position: player.position });
                shouldEndTurn = false; 
            } else if (landedOn.price && propertyState.owner !== state.currentPlayerIndex) {
                 const owner = state.players[propertyState.owner];
                 if (owner.active) {
                    const rent = monopolyLogic.calculateRent(player.position, state, total);
                    if (rent > 0) {
                        io.to(socket.id).emit('requireRentPayment', { ownerName: owner.name, amount: rent });
                        shouldEndTurn = false;
                    }
                 }
            } else if (landedOn.type === 'tax') {
                 io.to(socket.id).emit('requireTaxPayment', { amount: landedOn.amount });
                 shouldEndTurn = false; 
            }
            if (isDoubles) {
                monopolyLogic.addEventLog(state, `${player.name} đổ được mặt đôi, được đi thêm lượt!`);
                io.to(room).emit('stateUpdate', state);
            } else if (shouldEndTurn) {
                const winnerCheck = monopolyLogic.endTurn(state);
                if (winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
                else { io.to(room).emit('stateUpdate', state); }
            } else {
                 io.to(room).emit('stateUpdate', state);
            }
        }, 700); 
    });
    
    socket.on('buyProperty', ({ room }) => {
        if (isUserTimeLimited(socket)) return;
         const state = gameRooms[room];
        const player = state.players[state.currentPlayerIndex];
        const property = boardData[player.position];
        const propertyState = state.board[player.position];
        if (state && player.socketId === socket.id && property.price && propertyState.owner === undefined && player.money >= property.price) {
            player.money -= property.price;
            propertyState.owner = state.currentPlayerIndex;
            monopolyLogic.addEventLog(state, `${player.name} đã mua ${property.name} với giá $${property.price}.`);
            if (player.doublesCount === 0) {
                const winnerCheck = monopolyLogic.endTurn(state);
                if(winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
                else { io.to(room).emit('stateUpdate', state); }
            } else {
                io.to(room).emit('stateUpdate', state);
            }
        }
    });

    socket.on('payRent', ({ room, amount, isTax }) => {
        if (isUserTimeLimited(socket)) return;
        const state = gameRooms[room];
        const player = state.players[state.currentPlayerIndex];
        if (!state || player.socketId !== socket.id) return;
        player.money -= amount;
        let bankrupt = monopolyLogic.checkBankruptcy(player, state);
        if(!isTax) {
            const ownerIndex = state.board[player.position].owner;
            if (ownerIndex !== undefined && state.players[ownerIndex].active) {
                 state.players[ownerIndex].money += amount;
                 monopolyLogic.addEventLog(state, `${player.name} đã trả $${amount} tiền thuê cho ${state.players[ownerIndex].name}.`);
            }
        } else {
             monopolyLogic.addEventLog(state, `${player.name} đã nộp thuế $${amount}.`);
        }
        io.to(room).emit('stateUpdate', state); 
        if(!bankrupt) {
            if (player.doublesCount === 0) {
                 const winnerCheck = monopolyLogic.endTurn(state);
                 if (winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
            }
        } else {
            const winnerCheck = monopolyLogic.endTurn(state);
            if (winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
        }
    });
    
    socket.on('buildHouse', ({ room, propertyIndex }) => {
        if (isUserTimeLimited(socket)) return;
        const state = gameRooms[room];
        const player = state.players[state.currentPlayerIndex];
        const property = state.board[propertyIndex];
        const landData = boardData[propertyIndex];
        const propertiesInGroup = boardData.map((p, i) => ({...p, index: i})).filter(p => p.color === landData.color);
        const ownsAll = propertiesInGroup.every(p => state.board[p.index].owner === state.currentPlayerIndex);
        if (state && player.socketId === socket.id && ownsAll && player.money >= landData.houseCost && property.houses < 5) {
            player.money -= landData.houseCost;
            property.houses++;
            monopolyLogic.addEventLog(state, `${player.name} đã xây ${property.houses === 5 ? 'khách sạn' : `nhà thứ ${property.houses}`} tại ${landData.name}.`);
            io.to(room).emit('stateUpdate', state);
        }
    });

    socket.on('jailAction', ({room, action}) => {
        if (isUserTimeLimited(socket)) return;
        const state = gameRooms[room];
        const player = state.players[state.currentPlayerIndex];
        if (!state || player.socketId !== socket.id || player.inJail === 0) return;
        let released = false;
        if (action === 'pay' && player.money >= 50) {
            player.money -= 50;
            released = true;
            monopolyLogic.addEventLog(state, `${player.name} đã trả $50 để ra tù.`);
            if(monopolyLogic.checkBankruptcy(player, state)) { io.to(room).emit('stateUpdate', state); }
        } else if (action === 'card' && player.getOutOfJailFreeCards > 0) {
            player.getOutOfJailFreeCards--;
            released = true;
            monopolyLogic.addEventLog(state, `${player.name} đã dùng thẻ ra tù miễn phí.`);
        }
        if (released) {
            player.inJail = 0;
             io.to(room).emit('stateUpdate', state);
             io.to(socket.id).emit('releasedFromJail');
        } else if (action === 'wait') {
             const winnerCheck = monopolyLogic.endTurn(state);
             if (winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
             else { io.to(room).emit('stateUpdate', state); }
        }
    });

    socket.on('endTurn', ({ room }) => {
        if (isUserTimeLimited(socket)) return;
        if(gameRooms[room]) {
            const state = gameRooms[room];
            if (state.players[state.currentPlayerIndex].socketId === socket.id && state.players[state.currentPlayerIndex].inJail === 0) {
                 const winnerCheck = monopolyLogic.endTurn(state);
                 if (winnerCheck) { io.to(room).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
                 else { io.to(room).emit('stateUpdate', state); }
            }
        }
    });

    socket.on('sellHouse', ({ room, propertyIndex }) => {
        if (isUserTimeLimited(socket)) return;
        const state = gameRooms[room];
        const player = state.players[state.currentPlayerIndex];
        const property = state.board[propertyIndex];
        const landData = boardData[propertyIndex];
        if (state && player.socketId === socket.id && property.owner === state.currentPlayerIndex && property.houses > 0) {
            property.houses--;
            const moneyBack = landData.houseCost / 2;
            player.money += moneyBack;
            monopolyLogic.addEventLog(state, `${player.name} đã bán 1 ${property.houses === 4 ? 'khách sạn' : 'nhà'} tại ${landData.name} và nhận lại $${moneyBack}.`);
            io.to(room).emit('stateUpdate', state);
        }
    });

    socket.on('mortgageProperty', ({ room, propertyIndex }) => {
        if (isUserTimeLimited(socket)) return;
        const state = gameRooms[room];
        const player = state.players[state.currentPlayerIndex];
        const property = state.board[propertyIndex];
        const landData = boardData[propertyIndex];
        if (state && player.socketId === socket.id && property.owner === state.currentPlayerIndex && !property.mortgaged && property.houses === 0) {
            property.mortgaged = true;
            const moneyBack = landData.price / 2;
            player.money += moneyBack;
            monopolyLogic.addEventLog(state, `${player.name} đã cầm cố ${landData.name} và nhận $${moneyBack}.`);
            io.to(room).emit('stateUpdate', state);
        }
    });

    socket.on('unmortgageProperty', ({ room, propertyIndex }) => {
        if (isUserTimeLimited(socket)) return;
        const state = gameRooms[room];
        const player = state.players[state.currentPlayerIndex];
        const property = state.board[propertyIndex];
        const landData = boardData[propertyIndex];
        const costToUnmortgage = Math.floor((landData.price / 2) * 1.1);
        if (state && player.socketId === socket.id && property.owner === state.currentPlayerIndex && property.mortgaged && player.money >= costToUnmortgage) {
            player.money -= costToUnmortgage;
            property.mortgaged = false;
            monopolyLogic.addEventLog(state, `${player.name} đã chuộc lại ${landData.name} với giá $${costToUnmortgage}.`);
            io.to(room).emit('stateUpdate', state);
        }
    });


    socket.on('disconnecting', () => {
        console.log(`[x] Người chơi ${username} sắp ngắt kết nối...`);
        if (socket.data.gameType && waitingPlayers[socket.data.gameType]?.id === socket.id) {
            waitingPlayers[socket.data.gameType] = null;
        }
        if (socket.data.grade && mathWaitingPlayers[socket.data.grade]?.id === socket.id) {
            delete mathWaitingPlayers[socket.data.grade];
        }
        const lobbyId = socket.data.lobbyId;
        if (lobbyId && monopolyLobbies[lobbyId]) {
            const lobby = monopolyLobbies[lobbyId];
            lobby.players = lobby.players.filter(p => p.id !== socket.id);
            if (socket.id === lobby.hostId && lobby.players.length > 0) {
                lobby.hostId = lobby.players[0].id;
            }
            if (lobby.players.length === 0) {
                delete monopolyLobbies[lobbyId];
            } else {
                io.to(lobbyId).emit('lobbyUpdate', { players: lobby.players, hostId: lobby.hostId });
            }
        }
        if (lobbyId && gameRooms[lobbyId] && gameRooms[lobbyId].type === 'monopoly') {
             const playerIndex = gameRooms[lobbyId].players.findIndex(p => p.socketId === socket.id);
             if (playerIndex !== -1) {
                 gameRooms[lobbyId].players[playerIndex].active = false;
                 monopolyLogic.addEventLog(gameRooms[lobbyId], `${username} đã mất kết nối và bị loại.`);
                 if(gameRooms[lobbyId].currentPlayerIndex === playerIndex) {
                     const winnerCheck = monopolyLogic.endTurn(gameRooms[lobbyId]);
                     if (winnerCheck) { io.to(lobbyId).emit('gameOver', winnerCheck.winner); delete gameRooms[room]; }
                 }
                 io.to(lobbyId).emit('stateUpdate', gameRooms[lobbyId]);
             }
        }
        for (const room of socket.rooms) {
            if (room !== socket.id && gameRooms[room] && gameRooms[room].type !== 'monopoly') {
                socket.to(room).emit('opponentLeft');
                delete gameRooms[room]; 
            }
        }
    });
});

// --- HELPER FUNCTIONS (Tất cả tính năng cũ + mới) ---

function isUserTimeLimited(socket) {
    // Hàm này đã được tích hợp vào các logic check chính, để false là an toàn
    return false;
}

// (Hàm cũ - đã nâng cấp với check nhiệm vụ)
async function startMathRound(roomName) {
    const roomState = gameRooms[roomName];
    if (!roomState) return;
    if (roomState.round >= 10) {
        const players = Object.values(roomState.players);
        let winner = null;
        if (players[0].score > players[1].score) winner = players[0];
        else if (players[1].score > players[0].score) winner = players[1];
        
        if (winner) {
            const activity = `Thắng Toán Siêu Tốc lớp ${roomState.grade}`;
            const questActivityType = 'math_duel_win';
            // Chỉ cộng điểm nếu winner không phải Khách
            if (winner.name && !winner.name.startsWith('Khách#')) {
                await addScoreToUser(winner.name, 20, activity);
                await updateQuestProgress(winner.name, questActivityType, 1);
            }
        }
        io.to(roomName).emit('gameOver', { players: roomState.players });
        delete gameRooms[roomName];
        return;
    }
    roomState.round++;
    Object.values(roomState.players).forEach(p => p.answered = false);
    
    roomState.firstCorrect = null; 
    
    const questionsForGrade = maths[`grade${roomState.grade}`];
    if (!questionsForGrade || questionsForGrade.length === 0) {
        console.error(`Không tìm thấy câu hỏi toán cho lớp ${roomState.grade}`);
        return;
    }
    const questionData = questionsForGrade[Math.floor(Math.random() * questionsForGrade.length)];
    roomState.correctAnswer = questionData.correct;
    const options = [...questionData.a].sort(() => Math.random() - 0.5);
    io.to(roomName).emit('newQuestion', {
        question: questionData.q,
        options: options,
        round: roomState.round,
        room: roomName
    });
}

// (Hàm cũ - đã nâng cấp với điểm âm)
async function addScoreToUser(username, points, activity) {
    if (!db) {
        console.error('[Database] DB chưa sẵn sàng, không thể cộng điểm.');
        return;
    }
    try {
        const user = await db.get('SELECT * FROM users WHERE username = ? AND role = ?', username, 'child');
        if (user) {
            const newScore = (user.score || 0) + points;
            let history = JSON.parse(user.history || '[]' || 'null'); 
            if (!Array.isArray(history)) history = []; 
            
            const logActivity = points > 0 ? `${activity} (+${points} điểm)` : `${activity} (${points} điểm)`;
            history.unshift({ activity: logActivity, timestamp: Date.now() });
            
            if (history.length > 10) history.pop();
            await db.run(
                'UPDATE users SET score = ?, history = ? WHERE username = ?',
                newScore, JSON.stringify(history), username
            );
            console.log(`[Score] ${points > 0 ? 'Cộng' : 'Trừ'} ${Math.abs(points)} điểm cho ${username}. Lý do: ${activity}. Tổng điểm: ${newScore}`);
            return newScore;
        } else {
             if (username && !username.startsWith('Khách#')) {
                console.warn(`[Score] Không tìm thấy user ${username} để cộng điểm.`);
             }
        }
    } catch (err) {
        console.error(`[Score] Lỗi khi cộng điểm cho ${username}:`, err.message);
    }
}

app.use((req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

server.listen(PORT, () => {
    console.log(`🚀 Động cơ "Hành Tinh Mơ Ước" đã khởi động tại http://localhost:${PORT}`);
});