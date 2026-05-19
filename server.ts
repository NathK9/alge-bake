import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  // API Route to generate a math problem
  app.post("/api/generate-problem", async (req, res) => {
    try {
      const { difficulty } = req.body;
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Generate a HIGHLY ACCURATE Year 7 algebra math problem for a baking game.
        Difficulty level: ${difficulty} (1 to 5).
        1: Single operator substitution (f + 10).
        2: Two operator substitution (2f + 5).
        3: Simple equations (x + 5 = 12).
        4: Two-step equations (2x + 10 = 30).
        5: Simplification with multiple terms (3f + 2s + f).
        
        The theme must be baking ingredients: flour (f), sugar (s), butter (b), eggs (e), milk (m).
        Include a 'customerRequest' field which is a natural language sentence from the customer asking for the item using the algebra logic (e.g. "I'd like a cake that needs 2f + 10 grams of flour!").
        Ensure the math is 100% correct.
        Provide 4 options, one of which MUST be the exact correct answer.
        Return purely JSON following the schema.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              type: { type: Type.STRING, enum: ['substitution', 'equation', 'simplification'] },
              expression: { type: Type.STRING },
              question: { type: Type.STRING },
              customerRequest: { type: Type.STRING },
              answer: { type: Type.STRING }, // Answer as string to handle '5e' type answers
              options: { 
                type: Type.ARRAY, 
                items: { type: Type.STRING } 
              },
              displayVariables: {
                type: Type.OBJECT,
                properties: {
                  f: { type: Type.NUMBER },
                  s: { type: Type.NUMBER },
                  b: { type: Type.NUMBER },
                  e: { type: Type.NUMBER },
                  m: { type: Type.NUMBER },
                }
              },
              orderItem: { type: Type.STRING }
            },
            required: ['type', 'expression', 'question', 'customerRequest', 'answer', 'options', 'orderItem']
          }
        }
      });

      const problem = JSON.parse(response.text);
      // Convert numeric looking answers back to numbers if needed
      if (!isNaN(Number(problem.answer))) {
        problem.answer = Number(problem.answer);
      }
      problem.options = problem.options.map((opt: string) => isNaN(Number(opt)) ? opt : Number(opt));
      
      res.json(problem);
    } catch (error) {
      console.error("Error generating problem:", error);
      res.status(500).json({ error: "Failed to generate problem" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
