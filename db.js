const fs = require("fs");
const path = require("path");

const DB_FILE = path.join(__dirname, "db.json");

// Helper to read database
function readDb() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      // Initialize db with empty structures
      const initialDb = { users: [], transactions: [] };
      fs.writeFileSync(DB_FILE, JSON.stringify(initialDb, null, 2), "utf8");
      return initialDb;
    }
    const data = fs.readFileSync(DB_FILE, "utf8");
    return JSON.parse(data || "{\"users\": [], \"transactions\": []}");
  } catch (err) {
    console.error("Error reading database file:", err);
    return { users: [], transactions: [] };
  }
}

// Helper to write database
function writeDb(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), "utf8");
  } catch (err) {
    console.error("Error writing to database file:", err);
  }
}

const db = {
  // Find user by email
  findUserByEmail(email) {
    const data = readDb();
    return data.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  },

  // Find user by ID
  findUserById(id) {
    const data = readDb();
    return data.users.find(u => u.id === id);
  },

  // Save new user
  createUser(email, passwordHash) {
    const data = readDb();
    const newUser = {
      id: "_" + Math.random().toString(36).substr(2, 9),
      email: email.toLowerCase(),
      passwordHash,
      balance: 10000.0, // Default $10,000 USD mock balance
      holdings: {
        BTC: 0,
        ETH: 0,
        SOL: 0,
        ADA: 0,
        DOGE: 0,
        DOT: 0,
      },
      createdAt: new Date().toISOString(),
    };
    data.users.push(newUser);
    writeDb(data);
    return newUser;
  },

  // Update user balances/holdings
  updateUser(id, updates) {
    const data = readDb();
    const userIndex = data.users.findIndex(u => u.id === id);
    if (userIndex === -1) throw new Error("User not found");

    data.users[userIndex] = {
      ...data.users[userIndex],
      ...updates,
    };
    writeDb(data);
    return data.users[userIndex];
  },

  // Add transaction log
  createTransaction(userId, type, details) {
    const data = readDb();
    const newTx = {
      id: "_" + Math.random().toString(36).substr(2, 9),
      userId,
      type, // 'buy', 'sell', 'deposit', 'reset'
      cryptoId: details.cryptoId || null,
      cryptoAmount: details.cryptoAmount || 0,
      usdAmount: details.usdAmount || 0,
      price: details.price || 0,
      timestamp: new Date().toISOString(),
    };
    data.transactions.unshift(newTx); // Newest first
    writeDb(data);
    return newTx;
  },

  // Get user's transactions
  getTransactionsByUserId(userId) {
    const data = readDb();
    return data.transactions.filter(t => t.userId === userId);
  },

  // Clear user's transactions (for reset)
  clearTransactionsByUserId(userId) {
    const data = readDb();
    data.transactions = data.transactions.filter(t => t.userId !== userId);
    writeDb(data);
  }
};

module.exports = db;
