import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // --- API ROUTES ---

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", message: "FairLens Backend is active" });
  });

  // Audit Endpoint
  app.post("/api/audit", (req, res) => {
    // In a real app, we would process uploaded data here.
    // For the prototype, we simulate a deep statistical audit.
    // This allows the UI to stay fast while the logic stays on the server.
    
    // Simulating heavy math processing
    const auditData = {
      timestamp: new Date().toISOString(),
      nodes: [
        { id: 'n1', label: 'Hiring Parity', status: 'critical', x: 20, y: 80, val: 0.65, description: 'Disparate impact detected in technical recruitment.' },
        { id: 'n2', label: 'Salary Equity', status: 'warning', x: 50, y: 40, val: 0.82, description: 'Narrowing gap in mid-level engineering roles.' },
        { id: 'n3', label: 'Promotion Rate', status: 'safe', x: 80, y: 20, val: 0.95, description: 'Equitable promotion cycles across demographics.' },
        { id: 'n4', label: 'Geo-Proxy', status: 'critical', x: 30, y: 70, val: 0.42, description: 'Zip code acting as a strong proxy for protected classes.' },
        { id: 'n5', label: 'Education Bias', status: 'warning', x: 60, y: 55, val: 0.78, description: 'Preference for "Target" schools creating barriers.' },
      ]
    };

    res.json(auditData);
  });

  // --- VITE MIDDLEWARE ---

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
