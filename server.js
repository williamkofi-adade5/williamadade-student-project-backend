const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const dotenv = require("dotenv");
const db = require("./db");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "williamadade_crypto_secret_key_12345";

// Enable CORS
app.use(cors());
app.use(express.json());

// Market rates cache & base prices
const BASE_PRICES = {
  BTC: { name: "Bitcoin", price: 67240.50, change24h: 2.45 },
  ETH: { name: "Ethereum", price: 3485.20, change24h: 1.15 },
  SOL: { name: "Solana", price: 168.45, change24h: 5.82 },
  ADA: { name: "Cardano", price: 0.46, change24h: -0.84 },
  DOGE: { name: "Dogecoin", price: 0.152, change24h: -1.34 },
  DOT: { name: "Polkadot", price: 6.84, change24h: 0.12 },
};

let cachedRates = { ...BASE_PRICES };
let lastRatesUpdate = 0;

// Generate simulated price movements
function getSimulatedRates() {
  const now = Date.now();
  // Update prices at most once every 10 seconds to keep simulation smooth
  if (now - lastRatesUpdate > 10000) {
    Object.keys(cachedRates).forEach((symbol) => {
      const base = cachedRates[symbol];
      // Fluctuate price by up to +/- 0.4% each interval
      const pct = (Math.random() - 0.5) * 0.008; 
      const newPrice = Math.max(0.01, base.price * (1 + pct));
      
      // Update price and adjust 24h change slightly
      cachedRates[symbol] = {
        name: base.name,
        price: Number(newPrice.toFixed(4)),
        change24h: Number((base.change24h + (Math.random() - 0.5) * 0.5).toFixed(2)),
      };
    });
    lastRatesUpdate = now;
  }
  return cachedRates;
}

// Middleware: Authenticate JWT Token
function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "Access denied. Token missing." });
  }

  jwt.verify(token, JWT_SECRET, (err, decodedUser) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token." });
    }
    req.user = decodedUser;
    next();
  });
}

// === AUTHENTICATION ENDPOINTS ===

// Register new user
app.post("/api/auth/register", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    // Check if user already exists
    const existingUser = db.findUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Save user
    const user = db.createUser(email, passwordHash);

    // Create JWT
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });

    // Remove password hash from response
    const { passwordHash: _, ...userResponse } = user;

    res.status(201).json({
      message: "Account registered successfully.",
      token,
      user: userResponse,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server registration failed." });
  }
});

// Login user
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const user = db.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    // Check password
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    // Create JWT
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });

    // Remove password hash
    const { passwordHash: _, ...userResponse } = user;

    res.status(200).json({
      message: "Signed in successfully.",
      token,
      user: userResponse,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server sign in failed." });
  }
});


// === USER PROFILE & FUNDS ENDPOINTS ===

// Get user profile
app.get("/api/user/profile", authenticateToken, (req, res) => {
  try {
    const user = db.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User profile not found." });
    }
    const { passwordHash: _, ...userResponse } = user;
    res.json({ user: userResponse });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch profile." });
  }
});

// Add mock USD funds (Demo cash)
app.post("/api/user/add-funds", authenticateToken, (req, res) => {
  try {
    const { amount } = req.body;
    const depositAmount = parseFloat(amount) || 10000.0;

    const user = db.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    const updatedUser = db.updateUser(user.id, {
      balance: Number((user.balance + depositAmount).toFixed(2)),
    });

    // Record transaction
    db.createTransaction(user.id, "deposit", {
      usdAmount: depositAmount,
      price: 1,
    });

    const { passwordHash: _, ...userResponse } = updatedUser;
    res.json({
      message: `Successfully deposited $${depositAmount.toLocaleString()} mock USD.`,
      user: userResponse,
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to deposit funds." });
  }
});

// Reset balance & holdings
app.post("/api/user/reset", authenticateToken, (req, res) => {
  try {
    const user = db.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    const updatedUser = db.updateUser(user.id, {
      balance: 10000.0, // Back to default
      holdings: {
        BTC: 0,
        ETH: 0,
        SOL: 0,
        ADA: 0,
        DOGE: 0,
        DOT: 0,
      },
    });

    // Clear user transactions
    db.clearTransactionsByUserId(user.id);

    const { passwordHash: _, ...userResponse } = updatedUser;
    res.json({
      message: "Simulated portfolio reset complete.",
      user: userResponse,
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to reset portfolio." });
  }
});


// === CRYPTO RATES ENDPOINTS ===

// Get live rates
app.get("/api/crypto/rates", (req, res) => {
  const currentRates = getSimulatedRates();
  res.json({ rates: currentRates });
});


// === TRANSACTION ENDPOINTS ===

// Get transaction history
app.get("/api/transactions", authenticateToken, (req, res) => {
  try {
    const list = db.getTransactionsByUserId(req.user.id);
    res.json({ transactions: list });
  } catch (err) {
    res.status(500).json({ error: "Failed to query ledger." });
  }
});

// Execute simulated trade: Buy or Sell
app.post("/api/transactions/trade", authenticateToken, (req, res) => {
  try {
    const { action, cryptoId, amount, mode } = req.body;
    // action: 'buy' | 'sell'
    // cryptoId: e.g. 'BTC'
    // amount: number of units or dollar value
    // mode: 'cash' | 'crypto'

    if (!["buy", "sell"].includes(action)) {
      return res.status(400).json({ error: "Trade action must be 'buy' or 'sell'." });
    }

    const currentRates = getSimulatedRates();
    const rateData = currentRates[cryptoId];
    if (!rateData) {
      return res.status(400).json({ error: "Unsupported cryptocurrency asset." });
    }

    const user = db.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    const price = rateData.price;
    let cryptoQuantity = 0;
    let usdCost = 0;

    if (mode === "cash") {
      // Amount is in USD
      usdCost = parseFloat(amount);
      cryptoQuantity = usdCost / price;
    } else {
      // Amount is in Crypto quantity
      cryptoQuantity = parseFloat(amount);
      usdCost = cryptoQuantity * price;
    }

    if (isNaN(usdCost) || usdCost <= 0) {
      return res.status(400).json({ error: "Invalid trade amount entered." });
    }

    const currentHoldings = user.holdings || {};
    const assetHoldings = currentHoldings[cryptoId] || 0;

    if (action === "buy") {
      // Check if user has sufficient USD cash balance
      if (user.balance < usdCost) {
        return res.status(400).json({
          error: `Insufficient cash balance. Required: $${usdCost.toFixed(2)}, Available: $${user.balance.toFixed(2)}`,
        });
      }

      // Execute buy
      const updatedBalance = Number((user.balance - usdCost).toFixed(2));
      const updatedHoldings = {
        ...currentHoldings,
        [cryptoId]: Number((assetHoldings + cryptoQuantity).toFixed(8)),
      };

      const updatedUser = db.updateUser(user.id, {
        balance: updatedBalance,
        holdings: updatedHoldings,
      });

      // Record transaction
      db.createTransaction(user.id, "buy", {
        cryptoId,
        cryptoAmount: cryptoQuantity,
        usdAmount: usdCost,
        price,
      });

      const { passwordHash: _, ...userResponse } = updatedUser;
      return res.json({
        message: `Successfully purchased ${cryptoQuantity.toFixed(6)} ${cryptoId} for $${usdCost.toFixed(2)} USD.`,
        user: userResponse,
      });

    } else if (action === "sell") {
      // Check if user has sufficient crypto quantity to sell
      if (assetHoldings < cryptoQuantity) {
        return res.status(400).json({
          error: `Insufficient holding. You tried to sell ${cryptoQuantity.toFixed(6)} ${cryptoId}, but only own ${assetHoldings.toFixed(6)} ${cryptoId}.`,
        });
      }

      // Execute sell
      const updatedBalance = Number((user.balance + usdCost).toFixed(2));
      const updatedHoldings = {
        ...currentHoldings,
        [cryptoId]: Number((assetHoldings - cryptoQuantity).toFixed(8)),
      };

      const updatedUser = db.updateUser(user.id, {
        balance: updatedBalance,
        holdings: updatedHoldings,
      });

      // Record transaction
      db.createTransaction(user.id, "sell", {
        cryptoId,
        cryptoAmount: cryptoQuantity,
        usdAmount: usdCost,
        price,
      });

      const { passwordHash: _, ...userResponse } = updatedUser;
      return res.json({
        message: `Successfully sold ${cryptoQuantity.toFixed(6)} ${cryptoId} for $${usdCost.toFixed(2)} USD.`,
        user: userResponse,
      });
    }

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to complete trading transaction." });
  }
});

// App Health Check
app.get("/health", (req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString() });
});

// Start Server
app.listen(PORT, () => {
  console.log(`Express simulation server running on port ${PORT}`);
});
